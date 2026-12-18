package com.homeservice.payment;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.audit.repository.AdminAuditLogRepository;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.repository.EmailIdentityRepository;
import com.homeservice.booking.dto.request.AcceptBookingRequest;
import com.homeservice.booking.dto.request.AdminCancelBookingRequest;
import com.homeservice.booking.dto.request.CancelBookingRequest;
import com.homeservice.booking.dto.request.CompleteServiceRequest;
import com.homeservice.booking.dto.request.CreateBookingRequest;
import com.homeservice.booking.dto.request.ProviderCancelBookingRequest;
import com.homeservice.booking.dto.request.RejectBookingRequest;
import com.homeservice.booking.dto.request.StartServiceRequest;
import com.homeservice.booking.dto.response.AdminBookingDetailResponse;
import com.homeservice.booking.dto.response.BookingDetailResponse;
import com.homeservice.booking.dto.response.BookingExpirationResult;
import com.homeservice.booking.dto.response.BookingPaymentSummaryResponse;
import com.homeservice.booking.dto.response.BookingViewDetailResponse;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.entity.BookingStatusHistory;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.enums.TerminationReason;
import com.homeservice.booking.exception.BookingExpiredException;
import com.homeservice.booking.mapper.AdminBookingMapper;
import com.homeservice.booking.mapper.BookingMapper;
import com.homeservice.booking.mapper.BookingViewMapper;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.booking.repository.BookingStatusHistoryRepository;
import com.homeservice.booking.service.AdminBookingService;
import com.homeservice.booking.service.BookingExpirationService;
import com.homeservice.booking.service.BookingService;
import com.homeservice.booking.service.BookingViewService;
import com.homeservice.booking.service.DepositConfirmationResult;
import com.homeservice.catalog.entity.Category;
import com.homeservice.catalog.entity.ServiceOffering;
import com.homeservice.catalog.enums.ServiceStatus;
import com.homeservice.catalog.repository.CategoryRepository;
import com.homeservice.catalog.repository.ServiceOfferingRepository;
import com.homeservice.common.dto.ApiError;
import com.homeservice.common.enums.ActorType;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.DataConflictException;
import com.homeservice.common.exception.GlobalExceptionHandler;
import com.homeservice.payment.dto.response.PaymentApiError;
import com.homeservice.payment.dto.response.PaymentDetailResponse;
import com.homeservice.payment.dto.response.PaymentResponse;
import com.homeservice.payment.dto.response.VnpayIpnResponse;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundReason;
import com.homeservice.payment.exception.PaymentException;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.util.MoneyMath;
import com.homeservice.provider.entity.ProviderApplication;
import com.homeservice.provider.entity.ProviderAvailability;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.AvailabilityState;
import com.homeservice.provider.enums.ProviderApplicationStatus;
import com.homeservice.provider.repository.ProviderApplicationRepository;
import com.homeservice.provider.repository.ProviderAvailabilityRepository;
import com.homeservice.provider.repository.ProviderProfileRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

/**
 * PAY-01 verification suite:
 * - Valid booking lifecycle fixture creation (PENDING_DEPOSIT, COMPLETED) and overdue-balance unblock
 * - Internal deposit confirmation contract (Propagation.MANDATORY, exact deadline boundaries via Clock)
 * - Real per-booking REQUIRES_NEW isolation in BookingExpirationService & no self-deadlock on lazy expiration
 * - Concurrency & deadlock-freedom across deposit confirmation, customer cancel, expiration job, and provider accept
 * - Refund obligation calculations strictly on SUCCEEDED + APPLIED transactions (never mutating RETURN_REQUIRED)
 * - Accurate refund/status mapping across BookingMapper, AdminBookingMapper, and BookingViewMapper
 * - Exact integer VND math (MoneyMath) and Payment API DTO/Exception JSON contracts
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:nestify-pay01-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=15000"
})
@ActiveProfiles("test")
class BookingPaymentIntegrationContractTests {

    @Autowired BookingService bookingService;
    @Autowired BookingExpirationService bookingExpirationService;
    @Autowired AdminBookingService adminBookingService;
    @Autowired BookingViewService bookingViewService;
    @Autowired BookingMapper bookingMapper;
    @Autowired AdminBookingMapper adminBookingMapper;
    @Autowired BookingViewMapper bookingViewMapper;
    @Autowired GlobalExceptionHandler globalExceptionHandler;
    @Autowired ObjectMapper objectMapper;

    @Autowired BookingRepository bookingRepository;
    @Autowired BookingStatusHistoryRepository historyRepository;
    @Autowired PaymentTransactionRepository paymentRepository;
    @Autowired AdminAuditLogRepository adminAuditLogRepository;
    @Autowired ProviderAvailabilityRepository availabilityRepository;
    @Autowired ServiceOfferingRepository serviceRepository;
    @Autowired CategoryRepository categoryRepository;
    @Autowired ProviderProfileRepository providerProfileRepository;
    @Autowired ProviderApplicationRepository providerApplicationRepository;
    @Autowired AccountRepository accountRepository;
    @Autowired EmailIdentityRepository emailIdentityRepository;
    @Autowired PlatformTransactionManager transactionManager;
    @Autowired JdbcTemplate jdbc;

    @MockitoBean Clock clock;
    @MockitoBean JavaMailSender mailSender;

    private TransactionTemplate tx;
    private Instant now;
    private Account customer;
    private Account customer2;
    private Account admin;
    private ProviderProfile provider;
    private ServiceOffering standardService; // 1,000,000 VND (deposit 300,000 / balance 700,000)
    private ServiceOffering oddPriceService; // 333,335 VND (deposit 100,001 / balance 233,334)

    @BeforeEach
    void setUp() {
        tx = new TransactionTemplate(transactionManager);
        now = Instant.parse("2026-11-20T08:00:00Z");
        when(clock.instant()).thenAnswer(inv -> now);
        when(clock.getZone()).thenReturn(ZoneOffset.UTC);

        adminAuditLogRepository.deleteAllInBatch();
        paymentRepository.deleteAllInBatch();
        historyRepository.deleteAllInBatch();
        bookingRepository.deleteAllInBatch();
        availabilityRepository.deleteAllInBatch();
        serviceRepository.deleteAllInBatch();
        categoryRepository.deleteAllInBatch();
        providerProfileRepository.deleteAllInBatch();
        providerApplicationRepository.deleteAllInBatch();
        accountRepository.deleteAllInBatch();
        emailIdentityRepository.deleteAllInBatch();

        customer = createActiveAccount("customer1@nestify.test", AccountType.CUSTOMER, "Khach Hang 1");
        customer2 = createActiveAccount("customer2@nestify.test", AccountType.CUSTOMER, "Khach Hang 2");
        admin = createActiveAccount("admin1@nestify.test", AccountType.ADMIN, "Quan Tri Vien");
        Account providerAccount = createActiveAccount("provider1@nestify.test", AccountType.PROVIDER, "Tho Dien Lanh");

        ProviderApplication application = new ProviderApplication();
        application.setEmail(providerAccount.getEmail());
        application.setApplicantName("Nguyen Van Tho");
        application.setPhone("0901000001");
        application.setBusinessName("Dien Lanh Bach Khoa");
        application.setCity("Ha Noi");
        application.setDescription("Sua chua dien lanh chuyen nghiep");
        application.setDocumentUrl("https://docs.nestify.test/provider-1.pdf");
        application.setStatus(ProviderApplicationStatus.APPROVED);
        application.setEmailVerifiedAt(now.minusSeconds(3600));
        application.setDecidedByAdmin(admin);
        application.setDecidedAt(now.minusSeconds(1800));
        application = providerApplicationRepository.saveAndFlush(application);

        ProviderProfile profile = new ProviderProfile();
        profile.setAccount(providerAccount);
        profile.setApplication(application);
        profile.setBusinessName("Dien Lanh Bach Khoa");
        profile.setCity("Ha Noi");
        profile.setAddress("So 1 Dai Co Viet");
        profile.setIsVisible(true);
        provider = providerProfileRepository.saveAndFlush(profile);

        Category category = new Category();
        category.setName("Dien lanh");
        category.setSlug("dien-lanh");
        category.setIsActive(true);
        category = categoryRepository.saveAndFlush(category);

        standardService = createPublishedService(category, "Ve sinh dieu hoa", 1_000_000L, 60);
        oddPriceService = createPublishedService(category, "Bao duong may giat", 333_335L, 60);

        ProviderAvailability availability = new ProviderAvailability();
        availability.setProvider(provider);
        availability.setStartsAt(now.plus(Duration.ofHours(1)));
        availability.setEndsAt(now.plus(Duration.ofDays(5)));
        availability.setState(AvailabilityState.AVAILABLE);
        availabilityRepository.saveAndFlush(availability);
    }

    // =========================================================================
    // 1. Valid lifecycle fixture creation & overdue balance blocking / unblocking
    // =========================================================================

    @Test
    void validLifecycleReachesPendingDepositAndCompletedAndUnblocksOverdueBalanceOnlyWhenApplied() {
        Instant slot1Start = now.plus(Duration.ofHours(4));
        BookingDetailResponse created = createBooking(customer.getId(), standardService.getId(), slot1Start);
        assertThat(created.getStatus()).isEqualTo(BookingStatus.PENDING_PROVIDER);
        assertThat(created.getDepositAmountVnd()).isEqualTo(300_000L);
        assertThat(created.getBalanceAmountVnd()).isEqualTo(700_000L);

        // Provider accepts -> PENDING_DEPOSIT
        now = now.plus(Duration.ofMinutes(5));
        BookingDetailResponse accepted = bookingService.acceptBookingByProvider(
                provider.getAccountId(), created.getId(), AcceptBookingRequest.builder().version(created.getVersion()).build()
        );
        assertThat(accepted.getStatus()).isEqualTo(BookingStatus.PENDING_DEPOSIT);
        assertThat(accepted.getDepositDueAt()).isEqualTo(now.plus(Duration.ofMinutes(15)));

        // Deposit confirmed inside active transaction with booking lock -> CONFIRMED
        now = now.plus(Duration.ofMinutes(2));
        DepositConfirmationResult confirmResult = confirmDepositInTx(accepted.getId(), now, "VNPay deposit verified");
        assertThat(confirmResult.outcome()).isEqualTo(DepositConfirmationResult.Outcome.CONFIRMED);
        assertThat(confirmResult.bookingStatus()).isEqualTo(BookingStatus.CONFIRMED);
        savePayment(accepted.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 300_000L, 0L, null);

        // Start service at startsAt -> IN_PROGRESS
        now = slot1Start;
        BookingDetailResponse started = bookingService.startServiceByProvider(
                provider.getAccountId(), accepted.getId(), StartServiceRequest.builder().build()
        );
        assertThat(started.getStatus()).isEqualTo(BookingStatus.IN_PROGRESS);

        // Complete service -> COMPLETED with balanceDueAt = completedAt + 24h
        now = slot1Start.plus(Duration.ofHours(1));
        BookingDetailResponse completed = bookingService.completeServiceByProvider(
                provider.getAccountId(), accepted.getId(), CompleteServiceRequest.builder().build()
        );
        assertThat(completed.getStatus()).isEqualTo(BookingStatus.COMPLETED);
        assertThat(completed.getBalanceDueAt()).isEqualTo(now.plus(Duration.ofHours(24)));

        // Advance past balanceDueAt -> customer blocked from creating new booking (MD09)
        now = completed.getBalanceDueAt().plusSeconds(1);
        Instant slot2Start = now.plus(Duration.ofHours(3));
        assertThat(bookingRepository.hasOverdueBalance(customer.getId(), now)).isTrue();
        assertThatThrownBy(() -> createBooking(customer.getId(), standardService.getId(), slot2Start))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("70%");

        // A RETURN_REQUIRED balance payment (wrong amount / non-applied) MUST NOT lift the block
        savePayment(completed.getId(), PaymentKind.BALANCE, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.RETURN_REQUIRED, 700_000L, 650_000L, 650_000L, RefundReason.AMOUNT_MISMATCH);
        assertThat(bookingRepository.hasOverdueBalance(customer.getId(), now)).isTrue();

        // A verified BALANCE + SUCCEEDED + APPLIED payment lifts the block immediately
        savePayment(completed.getId(), PaymentKind.BALANCE, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 700_000L, 700_000L, 0L, null);
        assertThat(bookingRepository.hasOverdueBalance(customer.getId(), now)).isFalse();

        BookingDetailResponse secondBooking = createBooking(customer.getId(), oddPriceService.getId(), slot2Start);
        assertThat(secondBooking.getDepositAmountVnd()).isEqualTo(100_001L);
        assertThat(secondBooking.getBalanceAmountVnd()).isEqualTo(233_334L);
    }

    // =========================================================================
    // 2. Deposit confirmation contract & exact deadline boundaries using Clock
    // =========================================================================

    @Test
    void confirmDepositRequiresMandatoryTransaction() {
        BookingDetailResponse pendingDeposit = createPendingDepositBooking(customer.getId(), now.plus(Duration.ofHours(3)));
        Booking detached = bookingRepository.findById(pendingDeposit.getId()).orElseThrow();

        assertThatThrownBy(() -> bookingService.confirmDepositForPayment(detached, now, "No tx"))
                .isInstanceOf(IllegalTransactionStateException.class);
    }

    @Test
    void confirmDepositBeforeExactAndAfterDeadlineFollowsStrictLessThanRule() {
        // Case A: 1 second BEFORE depositDueAt -> CONFIRMED
        BookingDetailResponse bBefore = createPendingDepositBooking(customer.getId(), now.plus(Duration.ofHours(3)));
        Instant oneSecondBefore = bBefore.getDepositDueAt().minusSeconds(1);
        DepositConfirmationResult beforeRes = confirmDepositInTx(bBefore.getId(), oneSecondBefore, "Before deadline");
        assertThat(beforeRes.outcome()).isEqualTo(DepositConfirmationResult.Outcome.CONFIRMED);
        assertThat(bookingRepository.findById(bBefore.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.CONFIRMED);
        List<BookingStatusHistory> beforeHistory = historyRepository.findByBookingIdOrderByCreatedAtAsc(bBefore.getId());
        BookingStatusHistory lastBefore = beforeHistory.get(beforeHistory.size() - 1);
        assertThat(lastBefore.getToStatus()).isEqualTo(BookingStatus.CONFIRMED);
        assertThat(lastBefore.getActorType()).isEqualTo(ActorType.SYSTEM);
        assertThat(lastBefore.getReasonCode()).isEqualTo(BookingService.REASON_DEPOSIT_CONFIRMED);
        assertThat(lastBefore.getCreatedAt()).isEqualTo(oneSecondBefore);

        // Case B: EXACT depositDueAt -> EXPIRED_ON_CHECK, persisted as EXPIRED, never revived
        BookingDetailResponse bExact = createPendingDepositBooking(customer.getId(), now.plus(Duration.ofHours(6)));
        Instant exactDeadline = bExact.getDepositDueAt();
        DepositConfirmationResult exactRes = confirmDepositInTx(bExact.getId(), exactDeadline, "Exact deadline");
        assertThat(exactRes.outcome()).isEqualTo(DepositConfirmationResult.Outcome.EXPIRED_ON_CHECK);
        assertThat(exactRes.bookingStatus()).isEqualTo(BookingStatus.EXPIRED);
        assertThat(exactRes.refundPercent()).isEqualTo(100);
        Booking persistedExact = bookingRepository.findById(bExact.getId()).orElseThrow();
        assertThat(persistedExact.getStatus()).isEqualTo(BookingStatus.EXPIRED);
        assertThat(persistedExact.getTerminationReasonCode()).isEqualTo(TerminationReason.DEPOSIT_TIMEOUT);
        assertThat(persistedExact.getTerminatedAt()).isEqualTo(exactDeadline);

        // Case C: 1 second AFTER depositDueAt -> EXPIRED_ON_CHECK
        BookingDetailResponse bAfter = createPendingDepositBooking(customer.getId(), now.plus(Duration.ofHours(9)));
        Instant oneSecondAfter = bAfter.getDepositDueAt().plusSeconds(1);
        DepositConfirmationResult afterRes = confirmDepositInTx(bAfter.getId(), oneSecondAfter, "After deadline");
        assertThat(afterRes.outcome()).isEqualTo(DepositConfirmationResult.Outcome.EXPIRED_ON_CHECK);
        assertThat(bookingRepository.findById(bAfter.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.EXPIRED);

        // Case D: Idempotent / terminal / invalid phases do not mutate booking or append history
        int historyCountConfirmed = historyRepository.findByBookingIdOrderByCreatedAtAsc(bBefore.getId()).size();
        assertThat(confirmDepositInTx(bBefore.getId(), oneSecondBefore.plusSeconds(1), "Repeat").outcome())
                .isEqualTo(DepositConfirmationResult.Outcome.ALREADY_CONFIRMED);
        assertThat(historyRepository.findByBookingIdOrderByCreatedAtAsc(bBefore.getId())).hasSize(historyCountConfirmed);

        assertThat(confirmDepositInTx(bExact.getId(), exactDeadline.plusSeconds(5), "Already expired").outcome())
                .isEqualTo(DepositConfirmationResult.Outcome.EXPIRED);

        BookingDetailResponse bPendingProvider = createBooking(customer.getId(), standardService.getId(), now.plus(Duration.ofHours(12)));
        assertThat(confirmDepositInTx(bPendingProvider.getId(), now, "Too early").outcome())
                .isEqualTo(DepositConfirmationResult.Outcome.INVALID_PHASE);

        bookingService.rejectBookingByProvider(provider.getAccountId(), bPendingProvider.getId(),
                RejectBookingRequest.builder().reason("Nha cung cap ban dot xuat").version(bPendingProvider.getVersion()).build());
        assertThat(confirmDepositInTx(bPendingProvider.getId(), now, "Rejected").outcome())
                .isEqualTo(DepositConfirmationResult.Outcome.REJECTED);

        BookingDetailResponse bCancel = createPendingDepositBooking(customer.getId(), now.plus(Duration.ofHours(15)));
        bookingService.cancelBookingByCustomer(customer.getId(), bCancel.getId(),
                CancelBookingRequest.builder().version(bCancel.getVersion()).reason("Doi lich").build());
        DepositConfirmationResult cancelledRes = confirmDepositInTx(bCancel.getId(), now, "Late after cancel");
        assertThat(cancelledRes.outcome()).isEqualTo(DepositConfirmationResult.Outcome.CANCELLED);
        assertThat(cancelledRes.refundPercent()).isEqualTo(100);
        assertThat(bookingRepository.findById(bCancel.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.CANCELLED);
    }

    @Test
    void customerCancellationAppliesThreeTierRefundPolicy24h4hAndUnder4h() {
        // 1. Hủy trước giờ hẹn đúng 24 giờ -> hoàn 100% cọc
        Instant start24h = now.plus(Duration.ofHours(30));
        BookingDetailResponse b24h = createPendingDepositBooking(customer.getId(), start24h);
        confirmDepositInTx(b24h.getId(), now, "Deposit 24h tier");
        now = start24h.minus(Duration.ofHours(24));
        BookingDetailResponse cancelled24h = bookingService.cancelBookingByCustomer(
                customer.getId(), b24h.getId(),
                CancelBookingRequest.builder().reason("Hủy trước 24h").build());
        assertThat(cancelled24h.getRefundPercent()).isEqualTo(100);
        assertThat(cancelled24h.getFullRefundCutoffMinutes()).isEqualTo(1440);
        assertThat(cancelled24h.getCancelCutoffMinutes()).isEqualTo(240);

        // 2. Hủy trước giờ hẹn 23h59p (>= 4h và < 24h) -> hoàn 50% cọc
        Instant startMid = now.plus(Duration.ofHours(36));
        BookingDetailResponse bMid = createPendingDepositBooking(customer.getId(), startMid);
        confirmDepositInTx(bMid.getId(), now, "Deposit mid tier");
        now = startMid.minus(Duration.ofHours(24)).plus(Duration.ofMinutes(1));
        BookingDetailResponse cancelledMid = bookingService.cancelBookingByCustomer(
                customer.getId(), bMid.getId(),
                CancelBookingRequest.builder().reason("Hủy trong khoảng 4h-24h").build());
        assertThat(cancelledMid.getRefundPercent()).isEqualTo(50);

        // 3. Hủy đúng mốc 4 giờ trước giờ hẹn -> hoàn 50% cọc
        Instant start4h = now.plus(Duration.ofHours(42));
        BookingDetailResponse b4h = createPendingDepositBooking(customer.getId(), start4h);
        confirmDepositInTx(b4h.getId(), now, "Deposit 4h boundary");
        now = start4h.minus(Duration.ofHours(4));
        BookingDetailResponse cancelled4h = bookingService.cancelBookingByCustomer(
                customer.getId(), b4h.getId(),
                CancelBookingRequest.builder().reason("Hủy đúng mốc 4h").build());
        assertThat(cancelled4h.getRefundPercent()).isEqualTo(50);

        // 4. Hủy khi còn dưới 4 giờ (3h59p) -> không hoàn cọc (0%)
        Instant startLate = now.plus(Duration.ofHours(48));
        BookingDetailResponse bLate = createPendingDepositBooking(customer.getId(), startLate);
        confirmDepositInTx(bLate.getId(), now, "Deposit late tier");
        now = startLate.minus(Duration.ofHours(4)).plus(Duration.ofMinutes(1));
        BookingDetailResponse cancelledLate = bookingService.cancelBookingByCustomer(
                customer.getId(), bLate.getId(),
                CancelBookingRequest.builder().reason("Hủy sát giờ <4h").build());
        assertThat(cancelledLate.getRefundPercent()).isEqualTo(0);
    }

    // =========================================================================
    // 3. Batch expiration exact boundary, real REQUIRES_NEW isolation & lazy expire
    // =========================================================================

    @Test
    void expireOverdueBookingsHonorsExactDeadlineAndIsolatesFailuresViaRealRequiresNew() {
        BookingDetailResponse pendingProvider = createBooking(customer.getId(), standardService.getId(), now.plus(Duration.ofHours(4)));
        BookingDetailResponse depositFailTarget = createPendingDepositBooking(customer.getId(), now.plus(Duration.ofHours(7)));
        BookingDetailResponse depositOkTarget = createPendingDepositBooking(customer2.getId(), now.plus(Duration.ofHours(10)));

        // Advance to exact requestExpiresAt (which is > depositDueAt for both PENDING_DEPOSIT bookings)
        Instant batchTime = pendingProvider.getRequestExpiresAt();
        assertThat(batchTime).isAfterOrEqualTo(depositFailTarget.getDepositDueAt());

        // Inject a temporary DB constraint that forces ONLY depositFailTarget to fail when transitioning to EXPIRED
        String constraintName = "ck_test_fail_expire_" + depositFailTarget.getId();
        jdbc.execute("ALTER TABLE bookings ADD CONSTRAINT " + constraintName
                + " CHECK (NOT (id = " + depositFailTarget.getId() + " AND status = 'EXPIRED'))");
        try {
            BookingExpirationResult result = bookingExpirationService.expireOverdueBookings(batchTime);
            assertThat(result.providerExpiredCount()).isEqualTo(1);
            assertThat(result.depositExpiredCount()).isEqualTo(1);
            assertThat(result.totalErrors()).isEqualTo(1);

            // Real REQUIRES_NEW isolation proved: failing one booking did NOT roll back the other two
            assertThat(bookingRepository.findById(pendingProvider.getId()).orElseThrow().getStatus())
                    .isEqualTo(BookingStatus.EXPIRED);
            assertThat(bookingRepository.findById(depositOkTarget.getId()).orElseThrow().getStatus())
                    .isEqualTo(BookingStatus.EXPIRED);
            assertThat(bookingRepository.findById(depositFailTarget.getId()).orElseThrow().getStatus())
                    .isEqualTo(BookingStatus.PENDING_DEPOSIT);
        } finally {
            jdbc.execute("ALTER TABLE bookings DROP CONSTRAINT " + constraintName);
        }
    }

    @Test
    void lazyExpirationUnderLockCommitsExpiredWithoutSelfDeadlockAcrossEndpoints() {
        // Customer cancel at exact depositDueAt
        BookingDetailResponse b1 = createPendingDepositBooking(customer.getId(), now.plus(Duration.ofHours(4)));
        now = b1.getDepositDueAt();
        assertThatThrownBy(() -> bookingService.cancelBookingByCustomer(
                customer.getId(), b1.getId(), CancelBookingRequest.builder().version(b1.getVersion()).reason("Huy muon").build()))
                .isInstanceOf(BookingExpiredException.class);
        assertThat(bookingRepository.findById(b1.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.EXPIRED);

        // Provider accept at exact requestExpiresAt
        BookingDetailResponse b2 = createBooking(customer.getId(), standardService.getId(), now.plus(Duration.ofHours(6)));
        now = b2.getRequestExpiresAt();
        assertThatThrownBy(() -> bookingService.acceptBookingByProvider(
                provider.getAccountId(), b2.getId(), AcceptBookingRequest.builder().version(b2.getVersion()).build()))
                .isInstanceOf(BookingExpiredException.class);
        assertThat(bookingRepository.findById(b2.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.EXPIRED);

        // Provider reject at exact requestExpiresAt
        BookingDetailResponse b3 = createBooking(customer.getId(), standardService.getId(), now.plus(Duration.ofHours(9)));
        now = b3.getRequestExpiresAt();
        assertThatThrownBy(() -> bookingService.rejectBookingByProvider(
                provider.getAccountId(), b3.getId(), RejectBookingRequest.builder().reason("Het gio").version(b3.getVersion()).build()))
                .isInstanceOf(BookingExpiredException.class);
        assertThat(bookingRepository.findById(b3.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.EXPIRED);

        // Admin cancel at exact depositDueAt
        BookingDetailResponse b4 = createPendingDepositBooking(customer.getId(), now.plus(Duration.ofHours(12)));
        now = b4.getDepositDueAt();
        assertThatThrownBy(() -> adminBookingService.cancelBookingByAdmin(
                admin.getId(), b4.getId(),
                AdminCancelBookingRequest.builder()
                        .reasonCode(TerminationReason.SYSTEM_CANCEL)
                        .reason("Kiem tra lazy expire cua admin")
                        .version(b4.getVersion())
                        .build()))
                .isInstanceOf(BookingExpiredException.class);
        assertThat(bookingRepository.findById(b4.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.EXPIRED);
    }

    // =========================================================================
    // 4. Concurrency & deadlock-freedom verification
    // =========================================================================

    @Test
    void concurrentDepositConfirmationAndCustomerCancelNeverDeadlockAndKeepConsistentState() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int round = 0; round < 8; round++) {
                Instant slotStart = now.plus(Duration.ofHours(5 + round * 3L));
                BookingDetailResponse pending = createPendingDepositBooking(customer.getId(), slotStart);
                Instant actionTime = now.plusSeconds(30);
                now = actionTime;

                CountDownLatch ready = new CountDownLatch(2);
                CountDownLatch go = new CountDownLatch(1);

                final int roundIndex = round;
                Future<DepositConfirmationResult> depositFuture = pool.submit(() -> {
                    ready.countDown();
                    go.await(5, TimeUnit.SECONDS);
                    return confirmDepositInTx(pending.getId(), actionTime, "Callback round " + roundIndex);
                });

                Future<String> cancelFuture = pool.submit(() -> {
                    ready.countDown();
                    go.await(5, TimeUnit.SECONDS);
                    try {
                        bookingService.cancelBookingByCustomer(
                                customer.getId(),
                                pending.getId(),
                                CancelBookingRequest.builder().version(null).reason("Khach huy dong thoi").build()
                        );
                        return "CANCELLED_OK";
                    } catch (BusinessException | DataConflictException ex) {
                        return ex.getClass().getSimpleName();
                    }
                });

                assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
                go.countDown();

                DepositConfirmationResult depositResult = depositFuture.get(15, TimeUnit.SECONDS);
                String cancelOutcome = cancelFuture.get(15, TimeUnit.SECONDS);

                Booking finalBooking = bookingRepository.findById(pending.getId()).orElseThrow();
                List<BookingStatusHistory> histories = historyRepository.findByBookingIdOrderByCreatedAtAsc(pending.getId());

                // Both operations are mutually serialized by row lock: cancel always succeeds on either PENDING_DEPOSIT or CONFIRMED
                assertThat(cancelOutcome).isEqualTo("CANCELLED_OK");
                assertThat(finalBooking.getStatus()).isEqualTo(BookingStatus.CANCELLED);

                if (depositResult.outcome() == DepositConfirmationResult.Outcome.CONFIRMED) {
                    // Deposit won first, then cancel cancelled CONFIRMED booking (>= 24h -> 100%, 4h..24h -> 50%)
                    int expectedRefund = !actionTime.isAfter(slotStart.minus(Duration.ofHours(24))) ? 100 : 50;
                    assertThat(finalBooking.getRefundPercent()).isEqualTo(expectedRefund);
                    assertThat(histories).extracting(BookingStatusHistory::getToStatus)
                            .containsExactly(BookingStatus.PENDING_PROVIDER, BookingStatus.PENDING_DEPOSIT,
                                    BookingStatus.CONFIRMED, BookingStatus.CANCELLED);
                } else {
                    // Cancel won first on PENDING_DEPOSIT -> callback saw CANCELLED and did NOT revive booking
                    assertThat(depositResult.outcome()).isEqualTo(DepositConfirmationResult.Outcome.CANCELLED);
                    assertThat(depositResult.refundPercent()).isEqualTo(100);
                    assertThat(histories).extracting(BookingStatusHistory::getToStatus)
                            .containsExactly(BookingStatus.PENDING_PROVIDER, BookingStatus.PENDING_DEPOSIT,
                                    BookingStatus.CANCELLED);
                }
            }
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void concurrentDepositConfirmationAndExpirationJobNeverDeadlockOrDuplicateHistory() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int round = 0; round < 6; round++) {
                BookingDetailResponse pending = createPendingDepositBooking(customer.getId(), now.plus(Duration.ofHours(5 + round * 3L)));
                Instant atDeadline = pending.getDepositDueAt();

                CountDownLatch ready = new CountDownLatch(2);
                CountDownLatch go = new CountDownLatch(1);

                Future<DepositConfirmationResult> depositFuture = pool.submit(() -> {
                    ready.countDown();
                    go.await(5, TimeUnit.SECONDS);
                    return confirmDepositInTx(pending.getId(), atDeadline, "Callback at deadline");
                });

                Future<Boolean> expireFuture = pool.submit(() -> {
                    ready.countDown();
                    go.await(5, TimeUnit.SECONDS);
                    return bookingExpirationService.expireSingleBookingInNewTransaction(
                            pending.getId(),
                            TerminationReason.DEPOSIT_TIMEOUT,
                            BookingExpirationService.DEPOSIT_TIMEOUT_NOTE,
                            atDeadline
                    );
                });

                assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
                go.countDown();

                DepositConfirmationResult depositRes = depositFuture.get(15, TimeUnit.SECONDS);
                boolean jobExpired = expireFuture.get(15, TimeUnit.SECONDS);

                Booking finalBooking = bookingRepository.findById(pending.getId()).orElseThrow();
                assertThat(finalBooking.getStatus()).isEqualTo(BookingStatus.EXPIRED);

                // Exactly one thread performed the PENDING_DEPOSIT -> EXPIRED transition
                boolean callbackExpired = depositRes.outcome() == DepositConfirmationResult.Outcome.EXPIRED_ON_CHECK;
                assertThat(callbackExpired ^ jobExpired).isTrue();
                if (!callbackExpired) {
                    assertThat(depositRes.outcome()).isEqualTo(DepositConfirmationResult.Outcome.EXPIRED);
                }

                long expiredHistoryCount = historyRepository.findByBookingIdOrderByCreatedAtAsc(pending.getId()).stream()
                        .filter(h -> h.getToStatus() == BookingStatus.EXPIRED)
                        .count();
                assertThat(expiredHistoryCount).isEqualTo(1);
            }
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void concurrentOverlappingAcceptAndDepositConfirmPreventDoubleBookingWithoutDeadlock() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            // Scenario A: Booking A is valid PENDING_DEPOSIT, Booking B overlaps A -> A confirms, B rejected with conflict
            Instant overlapSlot = now.plus(Duration.ofHours(6));
            BookingDetailResponse bookingA = createBooking(customer.getId(), standardService.getId(), overlapSlot);
            BookingDetailResponse bookingB = createBooking(customer2.getId(), standardService.getId(), overlapSlot);

            bookingA = bookingService.acceptBookingByProvider(
                    provider.getAccountId(), bookingA.getId(), AcceptBookingRequest.builder().version(bookingA.getVersion()).build());

            Instant confirmTime = now.plus(Duration.ofMinutes(2));
            now = confirmTime;
            final Long bookingAId = bookingA.getId();
            final Long bookingBId = bookingB.getId();
            final Long bookingBVersion = bookingB.getVersion();

            CountDownLatch ready1 = new CountDownLatch(2);
            CountDownLatch go1 = new CountDownLatch(1);

            Future<DepositConfirmationResult> confirmAFuture = pool.submit(() -> {
                ready1.countDown();
                go1.await(5, TimeUnit.SECONDS);
                return confirmDepositInTx(bookingAId, confirmTime, "Confirm A");
            });

            Future<Throwable> acceptBFuture = pool.submit(() -> {
                ready1.countDown();
                go1.await(5, TimeUnit.SECONDS);
                try {
                    bookingService.acceptBookingByProvider(
                            provider.getAccountId(), bookingBId, AcceptBookingRequest.builder().version(bookingBVersion).build());
                    return null;
                } catch (Throwable t) {
                    return t;
                }
            });

            assertThat(ready1.await(5, TimeUnit.SECONDS)).isTrue();
            go1.countDown();

            assertThat(confirmAFuture.get(15, TimeUnit.SECONDS).outcome()).isEqualTo(DepositConfirmationResult.Outcome.CONFIRMED);
            assertThat(acceptBFuture.get(15, TimeUnit.SECONDS)).isInstanceOf(DataConflictException.class);
            assertThat(bookingRepository.findById(bookingAId).orElseThrow().getStatus()).isEqualTo(BookingStatus.CONFIRMED);
            assertThat(bookingRepository.findById(bookingBId).orElseThrow().getStatus()).isEqualTo(BookingStatus.PENDING_PROVIDER);

            // Scenario B: Overdue PENDING_DEPOSIT C racing accept of overlapping D -> C expires, D succeeds, zero deadlock
            Instant overlapSlot2 = now.plus(Duration.ofHours(10));
            BookingDetailResponse bookingC = createBooking(customer.getId(), standardService.getId(), overlapSlot2);
            BookingDetailResponse bookingD = createBooking(customer2.getId(), standardService.getId(), overlapSlot2);
            bookingC = bookingService.acceptBookingByProvider(
                    provider.getAccountId(), bookingC.getId(), AcceptBookingRequest.builder().version(bookingC.getVersion()).build());

            Instant pastCDeadline = bookingC.getDepositDueAt().plusSeconds(1);
            now = pastCDeadline;
            final Long bookingCId = bookingC.getId();
            final Long bookingDId = bookingD.getId();
            final Long bookingDVersion = bookingD.getVersion();

            CountDownLatch ready2 = new CountDownLatch(2);
            CountDownLatch go2 = new CountDownLatch(1);

            Future<DepositConfirmationResult> lateCFuture = pool.submit(() -> {
                ready2.countDown();
                go2.await(5, TimeUnit.SECONDS);
                return confirmDepositInTx(bookingCId, pastCDeadline, "Late callback C");
            });

            Future<BookingDetailResponse> acceptDFuture = pool.submit(() -> {
                ready2.countDown();
                go2.await(5, TimeUnit.SECONDS);
                return bookingService.acceptBookingByProvider(
                        provider.getAccountId(), bookingDId, AcceptBookingRequest.builder().version(bookingDVersion).build());
            });

            assertThat(ready2.await(5, TimeUnit.SECONDS)).isTrue();
            go2.countDown();

            DepositConfirmationResult lateCRes = lateCFuture.get(15, TimeUnit.SECONDS);
            BookingDetailResponse acceptedD = acceptDFuture.get(15, TimeUnit.SECONDS);
            assertThat(lateCRes.outcome()).isIn(
                    DepositConfirmationResult.Outcome.EXPIRED_ON_CHECK,
                    DepositConfirmationResult.Outcome.EXPIRED
            );
            assertThat(acceptedD.getStatus()).isEqualTo(BookingStatus.PENDING_DEPOSIT);
            assertThat(bookingRepository.findById(bookingCId).orElseThrow().getStatus()).isEqualTo(BookingStatus.EXPIRED);

            // Scenario C: Two competing provider accepts on overlapping PENDING_PROVIDER bookings -> strictly 1 wins
            Instant overlapSlot3 = now.plus(Duration.ofHours(15));
            BookingDetailResponse bookingE = createBooking(customer.getId(), standardService.getId(), overlapSlot3);
            BookingDetailResponse bookingF = createBooking(customer2.getId(), standardService.getId(), overlapSlot3);

            CountDownLatch ready3 = new CountDownLatch(2);
            CountDownLatch go3 = new CountDownLatch(1);
            AtomicInteger acceptedCount = new AtomicInteger();
            AtomicInteger conflictCount = new AtomicInteger();

            List<Future<?>> acceptFutures = new ArrayList<>();
            for (BookingDetailResponse b : List.of(bookingE, bookingF)) {
                acceptFutures.add(pool.submit(() -> {
                    ready3.countDown();
                    try {
                        go3.await(5, TimeUnit.SECONDS);
                        bookingService.acceptBookingByProvider(
                                provider.getAccountId(), b.getId(), AcceptBookingRequest.builder().version(b.getVersion()).build());
                        acceptedCount.incrementAndGet();
                    } catch (DataConflictException ex) {
                        conflictCount.incrementAndGet();
                    } catch (InterruptedException ex) {
                        Thread.currentThread().interrupt();
                        throw new RuntimeException(ex);
                    }
                }));
            }

            assertThat(ready3.await(5, TimeUnit.SECONDS)).isTrue();
            go3.countDown();
            for (Future<?> f : acceptFutures) {
                f.get(15, TimeUnit.SECONDS);
            }
            assertThat(acceptedCount.get()).isEqualTo(1);
            assertThat(conflictCount.get()).isEqualTo(1);
        } finally {
            pool.shutdownNow();
        }
    }

    // =========================================================================
    // 5. Refund obligation (APPLIED only) & mapper accuracy across all mappers
    // =========================================================================

    @Test
    void cancellationRefundObligationUpdatesOnlyAppliedDepositAndLeavesDuplicatesUntouched() {
        // 5a: Early customer cancel (50% of 300,000 = 150,000) + duplicate RETURN_REQUIRED (300,000) -> total 450,000
        BookingDetailResponse confirmedEarly = createConfirmedBooking(customer.getId(), standardService.getId(), now.plus(Duration.ofHours(4)));
        PaymentTransaction appliedEarly = savePayment(confirmedEarly.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 300_000L, 0L, null);
        PaymentTransaction duplicateEarly = savePayment(confirmedEarly.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.RETURN_REQUIRED, 300_000L, 300_000L, 300_000L, RefundReason.DUPLICATE);

        BookingDetailResponse cancelledEarly = bookingService.cancelBookingByCustomer(
                customer.getId(), confirmedEarly.getId(),
                CancelBookingRequest.builder().version(confirmedEarly.getVersion()).reason("Huy som").build()
        );
        PaymentTransaction reloadedAppliedEarly = paymentRepository.findById(appliedEarly.getId()).orElseThrow();
        PaymentTransaction reloadedDuplicateEarly = paymentRepository.findById(duplicateEarly.getId()).orElseThrow();

        assertThat(reloadedAppliedEarly.getRefundDueVnd()).isEqualTo(150_000L);
        assertThat(reloadedAppliedEarly.getRefundReason()).isEqualTo(RefundReason.CANCEL_POLICY);
        assertThat(reloadedDuplicateEarly.getRefundDueVnd()).isEqualTo(300_000L);
        assertThat(reloadedDuplicateEarly.getRefundReason()).isEqualTo(RefundReason.DUPLICATE);
        assertThat(cancelledEarly.getEstimatedRefundAmountVnd()).isEqualTo(450_000L);
        assertThat(cancelledEarly.getRefundedAmountVnd()).isNull();

        BookingViewDetailResponse viewEarly = bookingViewService.getForCustomer(customer.getId(), confirmedEarly.getId());
        assertThat(viewEarly.getPaymentSummary().getPaidAmountVnd()).isEqualTo(600_000L);
        assertThat(viewEarly.getPaymentSummary().getRefundDueVnd()).isEqualTo(450_000L);
        assertThat(viewEarly.getPaymentSummary().getDepositPaid()).isTrue();
        assertThat(viewEarly.getEstimatedRefundAmountVnd()).isEqualTo(450_000L);

        AdminBookingDetailResponse adminEarly = adminBookingService.getBookingDetail(confirmedEarly.getId());
        assertThat(adminEarly.getTermination().getEstimatedRefundAmountVnd()).isEqualTo(450_000L);
        assertThat(adminEarly.getTermination().getRefundedAmountVnd()).isNull();

        // 5b: Late customer cancel (0% of APPLIED -> refundReason=null) leaves duplicate RETURN_REQUIRED at 300,000
        Instant lateSlot = now.plus(Duration.ofHours(6));
        BookingDetailResponse confirmedLate = createConfirmedBooking(customer.getId(), standardService.getId(), lateSlot);
        PaymentTransaction appliedLate = savePayment(confirmedLate.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 300_000L, 0L, null);
        PaymentTransaction duplicateLate = savePayment(confirmedLate.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.RETURN_REQUIRED, 300_000L, 300_000L, 300_000L, RefundReason.DUPLICATE);

        now = lateSlot.minus(Duration.ofMinutes(15)); // within 30m cutoff -> late cancel (0%)
        BookingDetailResponse cancelledLate = bookingService.cancelBookingByCustomer(
                customer.getId(), confirmedLate.getId(),
                CancelBookingRequest.builder().version(confirmedLate.getVersion()).reason("Huy sat gio").build()
        );
        PaymentTransaction reloadedAppliedLate = paymentRepository.findById(appliedLate.getId()).orElseThrow();
        PaymentTransaction reloadedDuplicateLate = paymentRepository.findById(duplicateLate.getId()).orElseThrow();
        assertThat(reloadedAppliedLate.getRefundDueVnd()).isEqualTo(0L);
        assertThat(reloadedAppliedLate.getRefundReason()).isNull();
        assertThat(reloadedDuplicateLate.getRefundDueVnd()).isEqualTo(300_000L);
        assertThat(reloadedDuplicateLate.getRefundReason()).isEqualTo(RefundReason.DUPLICATE);
        assertThat(cancelledLate.getEstimatedRefundAmountVnd()).isEqualTo(300_000L);

        // 5c: Provider cancel on odd-priced CONFIRMED booking (100% of 100,001) + duplicate
        BookingDetailResponse confirmedOdd = createConfirmedBooking(customer2.getId(), oddPriceService.getId(), now.plus(Duration.ofHours(8)));
        PaymentTransaction appliedOdd = savePayment(confirmedOdd.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 100_001L, 100_001L, 0L, null);
        PaymentTransaction duplicateOdd = savePayment(confirmedOdd.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.RETURN_REQUIRED, 100_001L, 100_001L, 100_001L, RefundReason.DUPLICATE);

        BookingDetailResponse providerCancelled = bookingService.cancelBookingByProvider(
                provider.getAccountId(), confirmedOdd.getId(),
                ProviderCancelBookingRequest.builder().version(confirmedOdd.getVersion()).reason("NCC gap su co phuong tien").build()
        );
        assertThat(paymentRepository.findById(appliedOdd.getId()).orElseThrow().getRefundDueVnd()).isEqualTo(100_001L);
        assertThat(paymentRepository.findById(appliedOdd.getId()).orElseThrow().getRefundReason()).isEqualTo(RefundReason.CANCEL_POLICY);
        assertThat(paymentRepository.findById(duplicateOdd.getId()).orElseThrow().getRefundDueVnd()).isEqualTo(100_001L);
        assertThat(paymentRepository.findById(duplicateOdd.getId()).orElseThrow().getRefundReason()).isEqualTo(RefundReason.DUPLICATE);
        assertThat(providerCancelled.getEstimatedRefundAmountVnd()).isEqualTo(200_002L);

        // 5d: Admin cancel IN_PROGRESS (PROVIDER_UNABLE_TO_CONTINUE -> 100% of APPLIED) leaves duplicate untouched
        Instant adminSlot = now.plus(Duration.ofHours(10));
        BookingDetailResponse confirmedAdmin = createConfirmedBooking(customer.getId(), oddPriceService.getId(), adminSlot);
        PaymentTransaction appliedAdmin = savePayment(confirmedAdmin.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 100_001L, 100_001L, 0L, null);
        PaymentTransaction duplicateAdmin = savePayment(confirmedAdmin.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.RETURN_REQUIRED, 100_001L, 100_001L, 100_001L, RefundReason.DUPLICATE);

        now = adminSlot;
        BookingDetailResponse inProgress = bookingService.startServiceByProvider(
                provider.getAccountId(), confirmedAdmin.getId(), StartServiceRequest.builder().build()
        );
        AdminBookingDetailResponse adminCancelled = adminBookingService.cancelBookingByAdmin(
                admin.getId(), inProgress.getId(),
                AdminCancelBookingRequest.builder()
                        .reasonCode(TerminationReason.PROVIDER_UNABLE_TO_CONTINUE)
                        .reason("NCC gap su co ky thuat khong the tiep tuc")
                        .version(inProgress.getVersion())
                        .build()
        );
        assertThat(paymentRepository.findById(appliedAdmin.getId()).orElseThrow().getRefundDueVnd()).isEqualTo(100_001L);
        assertThat(paymentRepository.findById(appliedAdmin.getId()).orElseThrow().getRefundReason()).isEqualTo(RefundReason.CANCEL_POLICY);
        assertThat(paymentRepository.findById(duplicateAdmin.getId()).orElseThrow().getRefundDueVnd()).isEqualTo(100_001L);
        assertThat(paymentRepository.findById(duplicateAdmin.getId()).orElseThrow().getRefundReason()).isEqualTo(RefundReason.DUPLICATE);
        assertThat(adminCancelled.getTermination().getEstimatedRefundAmountVnd()).isEqualTo(200_002L);
        assertThat(adminCancelled.getTermination().getRefundedAmountVnd()).isNull();
    }

    @Test
    void mappersNeverFabricateRefundsFromStatusAndPreserveNullForUnresolvedOrLateAfterExpiry() {
        // Cancel before deposit -> 0L verified refundDueVnd (NOT fabricated depositAmountVnd), refundedAmountVnd = null
        BookingDetailResponse pendingCancel = createBooking(customer.getId(), standardService.getId(), now.plus(Duration.ofHours(4)));
        BookingDetailResponse cancelledNoPay = bookingService.cancelBookingByCustomer(
                customer.getId(), pendingCancel.getId(),
                CancelBookingRequest.builder().version(pendingCancel.getVersion()).reason("Khong dat nua").build()
        );
        assertThat(cancelledNoPay.getEstimatedRefundAmountVnd()).isEqualTo(0L);
        assertThat(cancelledNoPay.getRefundedAmountVnd()).isNull();

        // 1-arg BookingMapper without payments returns null (never guesses from CANCELLED status)
        Booking cancelledEntity = bookingRepository.findByIdWithDetails(pendingCancel.getId()).orElseThrow();
        assertThat(bookingMapper.toDetailResponse(cancelledEntity).getEstimatedRefundAmountVnd()).isNull();
        assertThat(bookingMapper.toDetailResponse(cancelledEntity).getRefundedAmountVnd()).isNull();

        // Unresolved CREATED / PENDING / UNKNOWN / SUCCEEDED-with-null-refundDue -> all mappers return null
        for (PaymentStatus unresolvedStatus : List.of(PaymentStatus.CREATED, PaymentStatus.PENDING, PaymentStatus.UNKNOWN)) {
            PaymentTransaction unresolvedTx = new PaymentTransaction();
            unresolvedTx.setStatus(unresolvedStatus);
            unresolvedTx.setKind(PaymentKind.DEPOSIT);
            unresolvedTx.setExpectedAmountVnd(300_000L);

            assertThat(BookingMapper.resolveRefundDueVnd(cancelledEntity, List.of(unresolvedTx))).isNull();
            BookingPaymentSummaryResponse summary = bookingViewMapper.toPaymentSummary(List.of(unresolvedTx));
            assertThat(summary.getRefundDueVnd()).isNull();
        }

        PaymentTransaction succeededNullRefund = new PaymentTransaction();
        succeededNullRefund.setStatus(PaymentStatus.SUCCEEDED);
        succeededNullRefund.setKind(PaymentKind.DEPOSIT);
        succeededNullRefund.setExpectedAmountVnd(300_000L);
        succeededNullRefund.setReceivedAmountVnd(300_000L);
        succeededNullRefund.setAllocationStatus(PaymentAllocationStatus.UNRESOLVED);
        succeededNullRefund.setRefundDueVnd(null);
        assertThat(BookingMapper.resolveRefundDueVnd(cancelledEntity, List.of(succeededNullRefund))).isNull();
        assertThat(bookingViewMapper.toPaymentSummary(List.of(succeededNullRefund)).getRefundDueVnd()).isNull();

        // EXPIRED booking with late SUCCEEDED + RETURN_REQUIRED (LATE_AFTER_EXPIRY) -> AdminBookingMapper MUST show real refundDueVnd
        BookingDetailResponse expiredPending = createPendingDepositBooking(customer.getId(), now.plus(Duration.ofHours(8)));
        confirmDepositInTx(expiredPending.getId(), expiredPending.getDepositDueAt().plusSeconds(5), "Expired");
        savePayment(expiredPending.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.RETURN_REQUIRED, 300_000L, 300_000L, 300_000L, RefundReason.LATE_AFTER_EXPIRY);

        AdminBookingDetailResponse adminExpired = adminBookingService.getBookingDetail(expiredPending.getId());
        assertThat(adminExpired.getStatus()).isEqualTo(BookingStatus.EXPIRED);
        assertThat(adminExpired.getTermination().getEstimatedRefundAmountVnd()).isEqualTo(300_000L);
        assertThat(adminExpired.getTermination().getRefundedAmountVnd()).isNull();

        BookingViewDetailResponse viewExpired = bookingViewService.getForCustomer(customer.getId(), expiredPending.getId());
        assertThat(viewExpired.getPaymentSummary().getPaidAmountVnd()).isEqualTo(300_000L);
        assertThat(viewExpired.getPaymentSummary().getRefundDueVnd()).isEqualTo(300_000L);
        assertThat(viewExpired.getPaymentSummary().getDepositPaid()).isFalse();
        assertThat(viewExpired.getEstimatedRefundAmountVnd()).isEqualTo(300_000L);
    }

    // =========================================================================
    // 6. Exact VND math & Payment API DTO / Exception serialization contract
    // =========================================================================

    @Test
    void moneyMathAndPaymentApiContractSerializeExactlyAsSpecified() throws Exception {
        assertThat(MoneyMath.percentageHalfUp(1_000_000L, 30)).isEqualTo(300_000L);
        assertThat(MoneyMath.percentageHalfUp(333_335L, 30)).isEqualTo(100_001L);
        assertThat(MoneyMath.percentageHalfUp(333_331L, 30)).isEqualTo(99_999L);
        assertThat(MoneyMath.percentageHalfUp(1L, 50)).isEqualTo(1L);
        assertThat(MoneyMath.percentageHalfUp(100_001L, 50)).isEqualTo(50_001L);
        assertThat(MoneyMath.percentageHalfUp(100_001L, 0)).isEqualTo(0L);
        assertThat(MoneyMath.percentageHalfUp(100_001L, 100)).isEqualTo(100_001L);
        assertThatThrownBy(() -> MoneyMath.percentageHalfUp(-1L, 30)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> MoneyMath.percentageHalfUp(100L, 101)).isInstanceOf(IllegalArgumentException.class);

        // VNPay IPN raw JSON keys must be PascalCase RspCode and Message
        JsonNode ipnJson = objectMapper.readTree(objectMapper.writeValueAsString(VnpayIpnResponse.confirmSuccess()));
        assertThat(ipnJson.get("RspCode").asText()).isEqualTo("00");
        assertThat(ipnJson.get("Message").asText()).isEqualTo("Confirm Success");

        // PaymentResponse redacts paymentUrl in toString()
        PaymentResponse paymentResponse = new PaymentResponse();
        paymentResponse.setId(42L);
        paymentResponse.setPaymentUrl("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?vnp_SecureHash=secret123");
        assertThat(paymentResponse.toString()).doesNotContain("secret123").contains("[REDACTED]");

        // PaymentDetailResponse omits paymentUrl field completely
        PaymentDetailResponse detailResponse = new PaymentDetailResponse();
        detailResponse.setId(42L);
        detailResponse.setStatus(PaymentStatus.PENDING);
        JsonNode detailJson = objectMapper.readTree(objectMapper.writeValueAsString(detailResponse));
        assertThat(detailJson.has("paymentUrl")).isFalse();
        assertThat(detailJson.has("clientRequestKey")).isFalse();

        // GlobalExceptionHandler maps PaymentException with existingPaymentId and Retry-After
        ResponseEntity<ApiError> inProgressResp = globalExceptionHandler.handlePayment(
                PaymentException.paymentInProgress("Dang co luot thanh toan cho xac minh.", 99L)
        );
        assertThat(inProgressResp.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(inProgressResp.getBody()).isInstanceOf(PaymentApiError.class);
        JsonNode errJson = objectMapper.readTree(objectMapper.writeValueAsString(inProgressResp.getBody()));
        assertThat(errJson.get("code").asText()).isEqualTo(PaymentException.CODE_PAYMENT_IN_PROGRESS);
        assertThat(errJson.get("existingPaymentId").asLong()).isEqualTo(99L);

        ResponseEntity<ApiError> syncRateResp = globalExceptionHandler.handlePayment(
                PaymentException.syncTooSoon("Vui long cho truoc khi dong bo lai.", 15L)
        );
        assertThat(syncRateResp.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(syncRateResp.getHeaders().getFirst(HttpHeaders.RETRY_AFTER)).isEqualTo("15");
        assertThat(syncRateResp.getBody().getCode()).isEqualTo(PaymentException.CODE_PAYMENT_SYNC_TOO_SOON);

        ResponseEntity<ApiError> disabledResp = globalExceptionHandler.handlePayment(
                PaymentException.gatewayDisabled("Cong thanh toan dang tam tat.")
        );
        assertThat(disabledResp.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(disabledResp.getBody().getCode()).isEqualTo(PaymentException.CODE_PAYMENT_GATEWAY_DISABLED);
    }

    // =========================================================================
    // Test fixture helpers
    // =========================================================================

    private Account createActiveAccount(String email, AccountType type, String displayName) {
        emailIdentityRepository.saveAndFlush(new EmailIdentity(email, type));
        Account account = new Account();
        account.setEmail(email);
        account.setAccountType(type);
        account.setPasswordHash("$2a$10$testHashPlaceholderForPay01TestsOnly000000000000000000");
        account.setDisplayName(displayName);
        account.setPhone("0900000000");
        account.setStatus(AccountStatus.ACTIVE);
        account.setEmailVerifiedAt(now.minusSeconds(7200));
        return accountRepository.saveAndFlush(account);
    }

    private ServiceOffering createPublishedService(Category category, String title, long priceVnd, int durationMinutes) {
        ServiceOffering service = new ServiceOffering();
        service.setCategory(category);
        service.setProvider(provider);
        service.setTitle(title);
        service.setDescription("Mo ta dich vu " + title);
        service.setBasePriceVnd(priceVnd);
        service.setDurationMinutes(durationMinutes);
        service.setStatus(ServiceStatus.PUBLISHED);
        return serviceRepository.saveAndFlush(service);
    }

    private BookingDetailResponse createBooking(Long customerId, Long serviceId, Instant startsAt) {
        CreateBookingRequest req = CreateBookingRequest.builder()
                .clientRequestKey(UUID.randomUUID())
                .providerId(provider.getAccountId())
                .serviceId(serviceId)
                .startsAt(startsAt)
                .recipientName("Nguyen Van Khach")
                .recipientPhone("0912345678")
                .addressLine("So 10 Ta Quang Buu")
                .ward("Bach Khoa")
                .city("Ha Noi")
                .build();
        return bookingService.createBooking(customerId, req);
    }

    private BookingDetailResponse createPendingDepositBooking(Long customerId, Instant startsAt) {
        BookingDetailResponse created = createBooking(customerId, standardService.getId(), startsAt);
        return bookingService.acceptBookingByProvider(
                provider.getAccountId(),
                created.getId(),
                AcceptBookingRequest.builder().version(created.getVersion()).build()
        );
    }

    private BookingDetailResponse createConfirmedBooking(Long customerId, Long serviceId, Instant startsAt) {
        BookingDetailResponse created = createBooking(customerId, serviceId, startsAt);
        BookingDetailResponse accepted = bookingService.acceptBookingByProvider(
                provider.getAccountId(),
                created.getId(),
                AcceptBookingRequest.builder().version(created.getVersion()).build()
        );
        DepositConfirmationResult res = confirmDepositInTx(accepted.getId(), now.plusSeconds(10), "Deposit verified");
        assertThat(res.outcome()).isEqualTo(DepositConfirmationResult.Outcome.CONFIRMED);
        Booking confirmed = bookingRepository.findByIdWithDetails(accepted.getId()).orElseThrow();
        return bookingMapper.toDetailResponse(confirmed, List.of());
    }

    private DepositConfirmationResult confirmDepositInTx(Long bookingId, Instant verifiedAt, String note) {
        return tx.execute(status -> {
            Booking locked = bookingRepository.findByIdForUpdate(bookingId).orElseThrow();
            return bookingService.confirmDepositForPayment(locked, verifiedAt, note);
        });
    }

    private PaymentTransaction savePayment(
            Long bookingId,
            PaymentKind kind,
            PaymentStatus status,
            PaymentAllocationStatus allocationStatus,
            long expectedVnd,
            Long receivedVnd,
            Long refundDueVnd,
            RefundReason refundReason
    ) {
        Booking booking = bookingRepository.findById(bookingId).orElseThrow();
        PaymentTransaction txEntity = new PaymentTransaction();
        txEntity.setBooking(booking);
        txEntity.setKind(kind);
        txEntity.setProcessor("VNPAY");
        txEntity.setMerchantReference("PAY01-" + UUID.randomUUID().toString().substring(0, 12));
        txEntity.setClientRequestKey(UUID.randomUUID());
        txEntity.setExpectedAmountVnd(expectedVnd);
        txEntity.setReceivedAmountVnd(receivedVnd);
        txEntity.setStatus(status);
        txEntity.setAllocationStatus(allocationStatus);
        txEntity.setRefundDueVnd(refundDueVnd);
        txEntity.setRefundReason(refundReason);
        if (status == PaymentStatus.SUCCEEDED) {
            txEntity.setGatewayPaidAt(now);
            txEntity.setSucceededAt(now);
        }
        return paymentRepository.saveAndFlush(txEntity);
    }
}
