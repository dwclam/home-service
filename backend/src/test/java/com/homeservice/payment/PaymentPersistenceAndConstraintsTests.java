package com.homeservice.payment;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.repository.EmailIdentityRepository;
import com.homeservice.booking.dto.request.AcceptBookingRequest;
import com.homeservice.booking.dto.request.CreateBookingRequest;
import com.homeservice.booking.dto.response.BookingDetailResponse;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.booking.repository.BookingStatusHistoryRepository;
import com.homeservice.booking.service.BookingService;
import com.homeservice.catalog.entity.Category;
import com.homeservice.catalog.entity.ServiceOffering;
import com.homeservice.catalog.enums.ServiceStatus;
import com.homeservice.catalog.repository.CategoryRepository;
import com.homeservice.catalog.repository.ServiceOfferingRepository;
import com.homeservice.payment.entity.GatewayEvent;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.entity.Refund;
import com.homeservice.payment.enums.GatewayEventProcessingStatus;
import com.homeservice.payment.enums.GatewayEventType;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundReason;
import com.homeservice.payment.enums.RefundStatus;
import com.homeservice.payment.repository.GatewayEventRepository;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.util.GatewayEventKeyBuilder;
import com.homeservice.payment.util.GatewayPayloadSanitizer;
import com.homeservice.provider.entity.ProviderApplication;
import com.homeservice.provider.entity.ProviderAvailability;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.AvailabilityState;
import com.homeservice.provider.enums.ProviderApplicationStatus;
import com.homeservice.provider.repository.ProviderApplicationRepository;
import com.homeservice.provider.repository.ProviderAvailabilityRepository;
import com.homeservice.provider.repository.ProviderProfileRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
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
 * PAY-02 verification suite:
 * - PaymentTransaction & GatewayEvent DB CHECK and UNIQUE constraints (H2 MODE=PostgreSQL)
 * - GatewayEventKeyBuilder outcome distinction, idempotency, normalization, and length safety
 * - GatewayPayloadSanitizer sensitive-field stripping and verified_payload immutability
 * - PaymentTransactionRepository & GatewayEventRepository lookup, pessimistic lock, and obligation queries
 * - Concurrent idempotency & locking tests (clientRequestKey, open-attempt serialization, duplicate IPN events)
 * - Static integrity check of db/manual/add_payment_constraints.sql
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:nestify-pay02-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=15000"
})
@ActiveProfiles("test")
class PaymentPersistenceAndConstraintsTests {

    private static final String VNPAY = "VNPAY";

    @Autowired BookingService bookingService;
    @Autowired PaymentTransactionRepository paymentRepository;
    @Autowired GatewayEventRepository gatewayEventRepository;
    @Autowired BookingRepository bookingRepository;
    @Autowired BookingStatusHistoryRepository historyRepository;
    @Autowired ProviderAvailabilityRepository availabilityRepository;
    @Autowired ServiceOfferingRepository serviceRepository;
    @Autowired CategoryRepository categoryRepository;
    @Autowired ProviderProfileRepository providerProfileRepository;
    @Autowired ProviderApplicationRepository providerApplicationRepository;
    @Autowired AccountRepository accountRepository;
    @Autowired EmailIdentityRepository emailIdentityRepository;
    @Autowired PlatformTransactionManager transactionManager;
    @Autowired EntityManager entityManager;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper objectMapper;

    @MockitoBean Clock clock;
    @MockitoBean JavaMailSender mailSender;

    private TransactionTemplate tx;
    private Instant now;
    private Account customer;
    private ProviderProfile provider;
    private ServiceOffering serviceOffering;
    private Booking pendingDepositBooking;

    @BeforeEach
    void setUp() {
        tx = new TransactionTemplate(transactionManager);
        now = Instant.parse("2026-12-04T09:00:00Z");
        when(clock.instant()).thenAnswer(inv -> now);
        when(clock.getZone()).thenReturn(ZoneOffset.UTC);

        gatewayEventRepository.deleteAllInBatch();
        jdbc.update("DELETE FROM refunds");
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

        customer = createActiveAccount("pay02-customer@nestify.test", AccountType.CUSTOMER, "Khach PAY02");
        Account admin = createActiveAccount("pay02-admin@nestify.test", AccountType.ADMIN, "Admin PAY02");
        Account providerAccount = createActiveAccount("pay02-provider@nestify.test", AccountType.PROVIDER, "NCC PAY02");

        ProviderApplication app = new ProviderApplication();
        app.setEmail(providerAccount.getEmail());
        app.setApplicantName("Tho PAY02");
        app.setPhone("0902000001");
        app.setBusinessName("Dich Vu PAY02");
        app.setCity("Ha Noi");
        app.setDescription("Mo ta PAY02");
        app.setDocumentUrl("https://docs.nestify.test/pay02.pdf");
        app.setStatus(ProviderApplicationStatus.APPROVED);
        app.setEmailVerifiedAt(now.minusSeconds(3600));
        app.setDecidedByAdmin(admin);
        app.setDecidedAt(now.minusSeconds(1800));
        app = providerApplicationRepository.saveAndFlush(app);

        ProviderProfile profile = new ProviderProfile();
        profile.setAccount(providerAccount);
        profile.setApplication(app);
        profile.setBusinessName("Dich Vu PAY02");
        profile.setCity("Ha Noi");
        profile.setAddress("So 1 Giai Phong");
        profile.setIsVisible(true);
        provider = providerProfileRepository.saveAndFlush(profile);

        Category category = new Category();
        category.setName("Dien nuoc");
        category.setSlug("dien-nuoc-pay02");
        category.setIsActive(true);
        category = categoryRepository.saveAndFlush(category);

        ServiceOffering svc = new ServiceOffering();
        svc.setCategory(category);
        svc.setProvider(provider);
        svc.setTitle("Sua ong nuoc");
        svc.setDescription("Mo ta sua ong nuoc");
        svc.setBasePriceVnd(1_000_000L);
        svc.setDurationMinutes(60);
        svc.setStatus(ServiceStatus.PUBLISHED);
        serviceOffering = serviceRepository.saveAndFlush(svc);

        ProviderAvailability avail = new ProviderAvailability();
        avail.setProvider(provider);
        avail.setStartsAt(now.plus(Duration.ofHours(1)));
        avail.setEndsAt(now.plus(Duration.ofDays(3)));
        avail.setState(AvailabilityState.AVAILABLE);
        availabilityRepository.saveAndFlush(avail);

        CreateBookingRequest createReq = CreateBookingRequest.builder()
                .clientRequestKey(UUID.randomUUID())
                .providerId(provider.getAccountId())
                .serviceId(serviceOffering.getId())
                .startsAt(now.plus(Duration.ofHours(4)))
                .recipientName("Khach PAY02")
                .recipientPhone("0912345678")
                .addressLine("So 1 Dai Co Viet")
                .city("Ha Noi")
                .build();
        BookingDetailResponse created = bookingService.createBooking(customer.getId(), createReq);
        BookingDetailResponse accepted = bookingService.acceptBookingByProvider(
                provider.getAccountId(), created.getId(), AcceptBookingRequest.builder().version(created.getVersion()).build()
        );
        pendingDepositBooking = bookingRepository.findById(accepted.getId()).orElseThrow();
    }

    // =========================================================================
    // 1. PaymentTransaction CHECK & UNIQUE constraints
    // =========================================================================

    @Test
    void paymentTransactionCheckConstraintsRejectInvalidMoneyAndStatusCombinations() {
        // expectedAmountVnd <= 0
        assertThatThrownBy(() -> saveTx(p -> p.setExpectedAmountVnd(0L)))
                .isInstanceOf(DataIntegrityViolationException.class);

        // receivedAmountVnd <= 0
        assertThatThrownBy(() -> saveTx(p -> p.setReceivedAmountVnd(0L)))
                .isInstanceOf(DataIntegrityViolationException.class);

        // processingFeeVnd < 0
        assertThatThrownBy(() -> saveTx(p -> p.setProcessingFeeVnd(-1L)))
                .isInstanceOf(DataIntegrityViolationException.class);

        // refundDueVnd < 0
        assertThatThrownBy(() -> saveTx(p -> p.setRefundDueVnd(-100L)))
                .isInstanceOf(DataIntegrityViolationException.class);

        // SUCCEEDED missing allocationStatus or succeededAt or receivedAmountVnd
        assertThatThrownBy(() -> saveTx(p -> {
            p.setStatus(PaymentStatus.SUCCEEDED);
            p.setReceivedAmountVnd(300_000L);
            p.setSucceededAt(now);
            p.setAllocationStatus(null);
        })).isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> saveTx(p -> {
            p.setStatus(PaymentStatus.SUCCEEDED);
            p.setReceivedAmountVnd(300_000L);
            p.setSucceededAt(null);
            p.setAllocationStatus(PaymentAllocationStatus.APPLIED);
        })).isInstanceOf(DataIntegrityViolationException.class);

        // Non-SUCCEEDED with allocationStatus set
        assertThatThrownBy(() -> saveTx(p -> {
            p.setStatus(PaymentStatus.PENDING);
            p.setAllocationStatus(PaymentAllocationStatus.APPLIED);
        })).isInstanceOf(DataIntegrityViolationException.class);

        // refundDueVnd > receivedAmountVnd
        assertThatThrownBy(() -> saveTx(p -> {
            p.setStatus(PaymentStatus.SUCCEEDED);
            p.setReceivedAmountVnd(300_000L);
            p.setSucceededAt(now);
            p.setAllocationStatus(PaymentAllocationStatus.APPLIED);
            p.setRefundDueVnd(300_001L);
            p.setRefundReason(RefundReason.CANCEL_POLICY);
        })).isInstanceOf(DataIntegrityViolationException.class);

        // RETURN_REQUIRED without full refund or without refundReason
        assertThatThrownBy(() -> saveTx(p -> {
            p.setStatus(PaymentStatus.SUCCEEDED);
            p.setReceivedAmountVnd(300_000L);
            p.setSucceededAt(now);
            p.setAllocationStatus(PaymentAllocationStatus.RETURN_REQUIRED);
            p.setRefundDueVnd(150_000L);
            p.setRefundReason(RefundReason.DUPLICATE);
        })).isInstanceOf(DataIntegrityViolationException.class);

        assertThatThrownBy(() -> saveTx(p -> {
            p.setStatus(PaymentStatus.SUCCEEDED);
            p.setReceivedAmountVnd(300_000L);
            p.setSucceededAt(now);
            p.setAllocationStatus(PaymentAllocationStatus.RETURN_REQUIRED);
            p.setRefundDueVnd(300_000L);
            p.setRefundReason(null);
        })).isInstanceOf(DataIntegrityViolationException.class);

        // refundReason set while refundDueVnd == 0
        assertThatThrownBy(() -> saveTx(p -> {
            p.setStatus(PaymentStatus.SUCCEEDED);
            p.setReceivedAmountVnd(300_000L);
            p.setSucceededAt(now);
            p.setAllocationStatus(PaymentAllocationStatus.APPLIED);
            p.setRefundDueVnd(0L);
            p.setRefundReason(RefundReason.CANCEL_POLICY);
        })).isInstanceOf(DataIntegrityViolationException.class);

        // Blank or placeholder '0' externalTransactionId rejected by CHECK
        assertThatThrownBy(() -> saveTx(p -> p.setExternalTransactionId("0")))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> saveTx(p -> p.setExternalTransactionId("   ")))
                .isInstanceOf(DataIntegrityViolationException.class);

        // Valid SUCCEEDED + APPLIED with refundDueVnd=0 and valid externalTransactionId succeeds
        PaymentTransaction valid = saveTx(p -> {
            p.setStatus(PaymentStatus.SUCCEEDED);
            p.setReceivedAmountVnd(300_000L);
            p.setSucceededAt(now);
            p.setAllocationStatus(PaymentAllocationStatus.APPLIED);
            p.setRefundDueVnd(0L);
            p.setExternalTransactionId("14567890");
        });
        assertThat(valid.getId()).isNotNull();
    }

    @Test
    void paymentTransactionUniqueConstraintsEnforceClientKeyAndMerchantReference() {
        UUID sharedKey = UUID.randomUUID();
        String ref = "NP-UNIQUE-REF-001";

        PaymentTransaction first = saveTx(p -> {
            p.setKind(PaymentKind.DEPOSIT);
            p.setClientRequestKey(sharedKey);
            p.setMerchantReference(ref);
            p.setStatus(PaymentStatus.FAILED);
        });
        assertThat(first.getId()).isNotNull();

        // Duplicate (booking_id, kind, client_request_key) rejected
        assertThatThrownBy(() -> saveTx(p -> {
            p.setKind(PaymentKind.DEPOSIT);
            p.setClientRequestKey(sharedKey);
            p.setMerchantReference("NP-UNIQUE-REF-002");
            p.setStatus(PaymentStatus.CREATED);
        })).isInstanceOf(DataIntegrityViolationException.class);

        // Duplicate merchant_reference rejected
        assertThatThrownBy(() -> saveTx(p -> {
            p.setKind(PaymentKind.DEPOSIT);
            p.setClientRequestKey(UUID.randomUUID());
            p.setMerchantReference(ref);
            p.setStatus(PaymentStatus.CREATED);
        })).isInstanceOf(DataIntegrityViolationException.class);

        // Detecting reused clientRequestKey across a different PaymentKind on the same booking
        List<PaymentTransaction> matches = paymentRepository.findByBookingIdAndClientRequestKey(
                pendingDepositBooking.getId(), sharedKey
        );
        assertThat(matches).hasSize(1);
        assertThat(matches.get(0).getKind()).isEqualTo(PaymentKind.DEPOSIT);
    }

    // =========================================================================
    // 2. GatewayEvent constraints, key builder, sanitizer, and immutability
    // =========================================================================

    @Test
    void gatewayEventKeyBuilderDistinguishesOutcomeChangesAndNormalizesExternalId() {
        assertThat(GatewayEventKeyBuilder.normalizeExternalTransactionId(null)).isNull();
        assertThat(GatewayEventKeyBuilder.normalizeExternalTransactionId("")).isNull();
        assertThat(GatewayEventKeyBuilder.normalizeExternalTransactionId("   ")).isNull();
        assertThat(GatewayEventKeyBuilder.normalizeExternalTransactionId("0")).isNull();
        assertThat(GatewayEventKeyBuilder.normalizeExternalTransactionId(" 0 ")).isNull();
        assertThat(GatewayEventKeyBuilder.normalizeExternalTransactionId(" 14567890 ")).isEqualTo("14567890");

        String ipnFailed = GatewayEventKeyBuilder.buildPaymentEventKey(
                "IPN", "NP20261204001", "0", "24", "02", 300_000L, "20261204100500"
        );
        String ipnFailedRetry = GatewayEventKeyBuilder.buildPaymentEventKey(
                "ipn", "NP20261204001", null, "24", "02", 300_000L, "20261204100500"
        );
        String ipnSucceededLater = GatewayEventKeyBuilder.buildPaymentEventKey(
                "IPN", "NP20261204001", "14567890", "00", "00", 300_000L, "20261204100600"
        );
        String ipnAmountMismatch = GatewayEventKeyBuilder.buildPaymentEventKey(
                "IPN", "NP20261204001", "14567890", "00", "00", 250_000L, "20261204100600"
        );
        String queryDrSucceeded = GatewayEventKeyBuilder.buildPaymentEventKey(
                "QUERYDR", "NP20261204001", "14567890", "00", "00", 300_000L, "20261204100600"
        );

        // Identical retry ("0" and null normalize identically) produces the exact same key
        assertThat(ipnFailed).isEqualTo(ipnFailedRetry);
        // Changing outcome, amount, or source for the SAME merchant_reference yields distinct keys
        assertThat(Set.of(ipnFailed, ipnSucceededLater, ipnAmountMismatch, queryDrSucceeded)).hasSize(4);

        // Long reference still fits <= 200 chars and remains collision-resistant
        String longRefA = "NP-" + "A".repeat(185) + "1";
        String longRefB = "NP-" + "A".repeat(185) + "2";
        String longKeyA = GatewayEventKeyBuilder.buildPaymentEventKey("IPN", longRefA, "14567890", "00", "00", 300_000L, "20261204100600");
        String longKeyB = GatewayEventKeyBuilder.buildPaymentEventKey("IPN", longRefB, "14567890", "00", "00", 300_000L, "20261204100600");
        assertThat(longKeyA.length()).isLessThanOrEqualTo(GatewayEventKeyBuilder.MAX_EVENT_KEY_LENGTH);
        assertThat(longKeyB.length()).isLessThanOrEqualTo(GatewayEventKeyBuilder.MAX_EVENT_KEY_LENGTH);
        assertThat(longKeyA).isNotEqualTo(longKeyB);
    }

    @Test
    void gatewayPayloadSanitizerRemovesSecretsAndGatewayEventPreservesOriginalEvidence() throws Exception {
        Map<String, Object> raw = new LinkedHashMap<>();
        raw.put("vnp_TxnRef", "NP-20261204-001");
        raw.put("vnp_TransactionNo", "14567890");
        raw.put("vnp_Amount", "30000000");
        raw.put("vnp_ResponseCode", "00");
        raw.put("vnp_TransactionStatus", "00");
        raw.put("vnp_BankCode", "NCB");
        raw.put("vnp_CardType", "ATM");
        raw.put("vnp_PayDate", "20261204100600");
        raw.put("vnp_SecureHash", "deadbeef-secret-signature");
        raw.put("vnp_SecureHashType", "HMACSHA512");
        raw.put("vnp_Token", "saved-card-token-secret");
        raw.put("hashSecret", "super-secret-key");
        raw.put("authorization", "Bearer xyz");
        raw.put("card_number", "9704198526191432198");
        raw.put("nested", Map.of("api_key", "hidden", "safeInfo", "kept"));

        String sanitizedJson = GatewayPayloadSanitizer.sanitizeToJson(raw, objectMapper);
        JsonNode parsed = objectMapper.readTree(sanitizedJson);

        // Verified audit fields kept
        assertThat(parsed.get("vnp_TxnRef").asText()).isEqualTo("NP-20261204-001");
        assertThat(parsed.get("vnp_TransactionNo").asText()).isEqualTo("14567890");
        assertThat(parsed.get("vnp_BankCode").asText()).isEqualTo("NCB");
        assertThat(parsed.get("vnp_CardType").asText()).isEqualTo("ATM");
        assertThat(parsed.get("nested").get("safeInfo").asText()).isEqualTo("kept");

        // Signatures, secrets, credentials, and card numbers stripped
        assertThat(parsed.has("vnp_SecureHash")).isFalse();
        assertThat(parsed.has("vnp_SecureHashType")).isFalse();
        assertThat(parsed.has("vnp_Token")).isFalse();
        assertThat(parsed.has("hashSecret")).isFalse();
        assertThat(parsed.has("authorization")).isFalse();
        assertThat(parsed.has("card_number")).isFalse();
        assertThat(parsed.get("nested").has("api_key")).isFalse();

        // Persist GatewayEvent as RECEIVED, then re-process to APPLIED and verify original payload cannot be mutated
        PaymentTransaction payment = saveTx(p -> p.setMerchantReference("NP-20261204-001"));
        String eventKey = GatewayEventKeyBuilder.buildPaymentEventKey(
                "IPN", "NP-20261204-001", "14567890", "00", "00", 300_000L, "20261204100600"
        );

        GatewayEvent savedEvent = saveGatewayEvent(e -> {
            e.setEventKey(eventKey);
            e.setMerchantReference("NP-20261204-001");
            e.setExternalReference("14567890");
            e.setVerifiedPayload(sanitizedJson);
            e.setProcessingStatus(GatewayEventProcessingStatus.RECEIVED);
        });

        // Duplicate (processor, event_key) rejected
        assertThatThrownBy(() -> saveGatewayEvent(e -> {
            e.setEventKey(eventKey);
            e.setMerchantReference("NP-20261204-001");
            e.setVerifiedPayload(sanitizedJson);
            e.setProcessingStatus(GatewayEventProcessingStatus.RECEIVED);
        })).isInstanceOf(DataIntegrityViolationException.class);

        // APPLIED without processedAt rejected by CHECK
        assertThatThrownBy(() -> saveGatewayEvent(e -> {
            e.setEventKey(eventKey + "-bad-applied");
            e.setVerifiedPayload(sanitizedJson);
            e.setProcessingStatus(GatewayEventProcessingStatus.APPLIED);
            e.setProcessedAt(null);
        })).isInstanceOf(DataIntegrityViolationException.class);

        // PAYMENT event linked to a Refund rejected by CHECK
        Refund refund = tx.execute(status -> {
            Refund r = new Refund();
            r.setPaymentTransaction(paymentRepository.findById(payment.getId()).orElseThrow());
            r.setProcessor(VNPAY);
            r.setMerchantRefundReference("RF-TEST-001");
            r.setAmountVnd(300_000L);
            r.setStatus(RefundStatus.PENDING);
            r.setRequestedAt(now);
            entityManager.persist(r);
            entityManager.flush();
            return r;
        });
        assertThatThrownBy(() -> saveGatewayEvent(e -> {
            e.setEventKey(eventKey + "-bad-refund-link");
            e.setEventType(GatewayEventType.PAYMENT);
            e.setRefund(refund);
            e.setVerifiedPayload(sanitizedJson);
        })).isInstanceOf(DataIntegrityViolationException.class);

        // Re-processing updates link + status + processedAt while blocking payload mutation
        tx.executeWithoutResult(status -> {
            GatewayEvent locked = gatewayEventRepository.findByProcessorAndEventKeyForUpdate(VNPAY, eventKey).orElseThrow();
            assertThatThrownBy(() -> locked.setVerifiedPayload("{\"tampered\":true}"))
                    .isInstanceOf(IllegalStateException.class);
            locked.setPaymentTransaction(paymentRepository.findById(payment.getId()).orElseThrow());
            locked.setProcessingStatus(GatewayEventProcessingStatus.APPLIED);
            locked.setProcessedAt(now.plusSeconds(5));
            locked.setProcessingError(null);
            gatewayEventRepository.saveAndFlush(locked);
        });

        GatewayEvent reloaded = gatewayEventRepository.findById(savedEvent.getId()).orElseThrow();
        assertThat(reloaded.getProcessingStatus()).isEqualTo(GatewayEventProcessingStatus.APPLIED);
        assertThat(reloaded.getProcessedAt()).isEqualTo(now.plusSeconds(5));
        assertThat(reloaded.getPaymentTransaction().getId()).isEqualTo(payment.getId());
        assertThat(objectMapper.readTree(reloaded.getVerifiedPayload())).isEqualTo(parsed);
    }

    // =========================================================================
    // 3. Repository lookup, lock, and obligation summary queries
    // =========================================================================

    @Test
    void repositoriesReturnAccurateLookupsAndObligationSummaries() {
        Long bookingId = pendingDepositBooking.getId();

        // Start with 1 FAILED attempt -> no unresolved obligation, 0 collected, 0 refund due
        PaymentTransaction failed = saveTx(p -> {
            p.setMerchantReference("NP-OBL-FAIL");
            p.setStatus(PaymentStatus.FAILED);
        });
        assertThat(paymentRepository.hasUnresolvedRefundObligationByBookingId(bookingId)).isFalse();
        assertThat(paymentRepository.sumSucceededReceivedAmountByBookingId(bookingId)).isEqualTo(0L);
        assertThat(paymentRepository.sumKnownRefundDueByBookingId(bookingId)).isEqualTo(0L);
        assertThat(paymentRepository.existsByBookingIdAndKindAndStatusIn(
                bookingId, PaymentKind.DEPOSIT, PaymentTransactionRepository.OPEN_STATUSES
        )).isFalse();

        // Add 1 PENDING attempt -> unresolved becomes true, open attempt detected
        PaymentTransaction pending = saveTx(p -> {
            p.setMerchantReference("NP-OBL-PEND");
            p.setStatus(PaymentStatus.PENDING);
        });
        assertThat(paymentRepository.hasUnresolvedRefundObligationByBookingId(bookingId)).isTrue();
        assertThat(paymentRepository.existsByBookingIdAndKindAndStatusIn(
                bookingId, PaymentKind.DEPOSIT, PaymentTransactionRepository.OPEN_STATUSES
        )).isTrue();
        assertThat(paymentRepository.findByMerchantReference("NP-OBL-PEND")).isPresent();
        assertThat(paymentRepository.findByIdWithBookingAndCustomer(pending.getId()))
                .get()
                .satisfies(p -> assertThat(p.getBooking().getCustomer().getId()).isEqualTo(customer.getId()));

        // Resolve PENDING -> SUCCEEDED + APPLIED (300k, refundDue=0) and add duplicate RETURN_REQUIRED (300k, refundDue=300k)
        tx.executeWithoutResult(status -> {
            PaymentTransaction locked = paymentRepository.findByMerchantReferenceForUpdate("NP-OBL-PEND").orElseThrow();
            locked.setStatus(PaymentStatus.SUCCEEDED);
            locked.setReceivedAmountVnd(300_000L);
            locked.setSucceededAt(now);
            locked.setAllocationStatus(PaymentAllocationStatus.APPLIED);
            locked.setRefundDueVnd(0L);
            locked.setExternalTransactionId("14000001");
            paymentRepository.saveAndFlush(locked);
        });
        saveTx(p -> {
            p.setMerchantReference("NP-OBL-DUP");
            p.setStatus(PaymentStatus.SUCCEEDED);
            p.setReceivedAmountVnd(300_000L);
            p.setSucceededAt(now.plusSeconds(2));
            p.setAllocationStatus(PaymentAllocationStatus.RETURN_REQUIRED);
            p.setRefundDueVnd(300_000L);
            p.setRefundReason(RefundReason.DUPLICATE);
            p.setExternalTransactionId("14000002");
        });

        assertThat(paymentRepository.hasUnresolvedRefundObligationByBookingId(bookingId)).isFalse();
        assertThat(paymentRepository.existsByBookingIdAndKindAndStatusAndAllocationStatus(
                bookingId, PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED, PaymentAllocationStatus.APPLIED
        )).isTrue();
        assertThat(paymentRepository.sumSucceededReceivedAmountByBookingId(bookingId)).isEqualTo(600_000L);
        assertThat(paymentRepository.sumKnownRefundDueByBookingId(bookingId)).isEqualTo(300_000L);
        assertThat(paymentRepository.findByProcessorAndExternalTransactionId(VNPAY, "14000001"))
                .get().extracting(PaymentTransaction::getId).isEqualTo(pending.getId());

        // Add SUCCEEDED + UNRESOLVED -> unresolved returns true again!
        saveTx(p -> {
            p.setMerchantReference("NP-OBL-UNRES");
            p.setStatus(PaymentStatus.SUCCEEDED);
            p.setReceivedAmountVnd(100_000L);
            p.setSucceededAt(now.plusSeconds(3));
            p.setAllocationStatus(PaymentAllocationStatus.UNRESOLVED);
            p.setRefundDueVnd(null);
            p.setExternalTransactionId("14000003");
        });
        assertThat(paymentRepository.hasUnresolvedRefundObligationByBookingId(bookingId)).isTrue();
        assertThat(failed.getId()).isNotNull();

        // GatewayEventRepository retry queue picks RECEIVED & NEEDS_REVIEW, skips APPLIED
        saveGatewayEvent(e -> {
            e.setEventKey("k-received");
            e.setMerchantReference("NP-OBL-PEND");
            e.setProcessingStatus(GatewayEventProcessingStatus.RECEIVED);
            e.setReceivedAt(now.plusSeconds(1));
        });
        saveGatewayEvent(e -> {
            e.setEventKey("k-review");
            e.setMerchantReference("NP-OBL-PEND");
            e.setProcessingStatus(GatewayEventProcessingStatus.NEEDS_REVIEW);
            e.setReceivedAt(now.plusSeconds(2));
        });
        saveGatewayEvent(e -> {
            e.setEventKey("k-applied");
            e.setMerchantReference("NP-OBL-PEND");
            e.setProcessingStatus(GatewayEventProcessingStatus.APPLIED);
            e.setProcessedAt(now.plusSeconds(3));
            e.setReceivedAt(now.plusSeconds(3));
        });

        List<GatewayEvent> pendingEvents = gatewayEventRepository.findByProcessingStatusInOrderByReceivedAtAsc(
                List.of(GatewayEventProcessingStatus.RECEIVED, GatewayEventProcessingStatus.NEEDS_REVIEW),
                PageRequest.of(0, 10)
        );
        assertThat(pendingEvents).extracting(GatewayEvent::getEventKey)
                .containsExactly("k-received", "k-review");
        assertThat(gatewayEventRepository.findByProcessorAndMerchantReferenceOrderByReceivedAtAsc(VNPAY, "NP-OBL-PEND"))
                .hasSize(3);
    }

    @Test
    void scalarBookingIdLookupsAvoidStaleFirstLevelCacheBeforeLockingBookingThenPayment() {
        PaymentTransaction created = saveTx(p -> {
            p.setMerchantReference("NP-SCALAR-001");
            p.setStatus(PaymentStatus.PENDING);
        });

        assertThat(paymentRepository.findBookingIdByMerchantReference("NP-SCALAR-001"))
                .contains(pendingDepositBooking.getId());
        assertThat(paymentRepository.findBookingIdByMerchantReference("NP-MISSING-999"))
                .isEmpty();
        assertThat(paymentRepository.findBookingIdById(created.getId()))
                .contains(pendingDepositBooking.getId());
        assertThat(paymentRepository.findBookingIdById(-999L))
                .isEmpty();

        // Simulate IPN transaction:
        // 1) Resolve bookingId via scalar projection (must NOT cache PaymentTransaction entity in session)
        // 2) Concurrently another transaction updates PaymentTransaction to SUCCEEDED + APPLIED and commits
        // 3) IPN locks Booking FIRST, then locks PaymentTransaction -> must observe fresh SUCCEEDED state
        TransactionTemplate requiresNewTx = new TransactionTemplate(transactionManager);
        requiresNewTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);

        PaymentStatus observedAfterLock = tx.execute(status -> {
            Long bookingId = paymentRepository.findBookingIdByMerchantReference("NP-SCALAR-001").orElseThrow();
            assertThat(bookingId).isEqualTo(pendingDepositBooking.getId());

            // Another concurrent transaction commits an update BEFORE this transaction acquires Booking lock
            requiresNewTx.executeWithoutResult(inner -> {
                bookingRepository.findByIdForUpdate(bookingId).orElseThrow();
                PaymentTransaction concurrentTx = paymentRepository.findByMerchantReferenceForUpdate("NP-SCALAR-001").orElseThrow();
                concurrentTx.setStatus(PaymentStatus.SUCCEEDED);
                concurrentTx.setReceivedAmountVnd(300_000L);
                concurrentTx.setSucceededAt(now);
                concurrentTx.setAllocationStatus(PaymentAllocationStatus.APPLIED);
                concurrentTx.setRefundDueVnd(0L);
                concurrentTx.setExternalTransactionId("14777777");
                paymentRepository.saveAndFlush(concurrentTx);
            });

            // Now lock Booking -> PaymentTransaction in canonical order and confirm fresh DB state is loaded
            bookingRepository.findByIdForUpdate(bookingId).orElseThrow();
            PaymentTransaction lockedPayment = paymentRepository.findByMerchantReferenceForUpdate("NP-SCALAR-001").orElseThrow();
            return lockedPayment.getStatus();
        });

        assertThat(observedAfterLock).isEqualTo(PaymentStatus.SUCCEEDED);
    }

    // =========================================================================
    // 4. Concurrency: lock ordering, idempotency, and duplicate event races
    // =========================================================================

    @Test
    void concurrentPaymentCreationWithSameAndDifferentClientKeysNeverCreatesDuplicateOpenAttempts() throws Exception {
        Long bookingId = pendingDepositBooking.getId();
        UUID sameKey = UUID.randomUUID();
        ExecutorService pool = Executors.newFixedThreadPool(4);
        try {
            // 4a. 4 threads race with the SAME (booking, DEPOSIT, clientRequestKey) under Booking FOR UPDATE
            CountDownLatch ready1 = new CountDownLatch(4);
            CountDownLatch go1 = new CountDownLatch(1);
            List<Future<Long>> sameKeyFutures = new ArrayList<>();

            for (int i = 0; i < 4; i++) {
                final int idx = i;
                sameKeyFutures.add(pool.submit(() -> {
                    ready1.countDown();
                    go1.await(5, TimeUnit.SECONDS);
                    return tx.execute(status -> {
                        Booking lockedBooking = bookingRepository.findByIdForUpdate(bookingId).orElseThrow();
                        return paymentRepository
                                .findByBookingIdAndKindAndClientRequestKey(bookingId, PaymentKind.DEPOSIT, sameKey)
                                .map(PaymentTransaction::getId)
                                .orElseGet(() -> {
                                    PaymentTransaction p = new PaymentTransaction();
                                    p.setBooking(lockedBooking);
                                    p.setKind(PaymentKind.DEPOSIT);
                                    p.setProcessor(VNPAY);
                                    p.setMerchantReference("NP-RACE-SAME-" + idx + "-" + UUID.randomUUID().toString().substring(0, 6));
                                    p.setClientRequestKey(sameKey);
                                    p.setExpectedAmountVnd(lockedBooking.getDepositAmountVnd());
                                    p.setStatus(PaymentStatus.PENDING);
                                    return paymentRepository.saveAndFlush(p).getId();
                                });
                    });
                }));
            }

            assertThat(ready1.await(5, TimeUnit.SECONDS)).isTrue();
            go1.countDown();

            List<Long> resolvedIds = new ArrayList<>();
            for (Future<Long> f : sameKeyFutures) {
                resolvedIds.add(f.get(15, TimeUnit.SECONDS));
            }
            assertThat(Set.copyOf(resolvedIds)).hasSize(1);
            Long activePaymentId = resolvedIds.get(0);

            // 4b. 4 threads race with DIFFERENT clientRequestKeys while open attempt exists -> 0 new rows, all detect activePaymentId
            CountDownLatch ready2 = new CountDownLatch(4);
            CountDownLatch go2 = new CountDownLatch(1);
            AtomicInteger blockedCount = new AtomicInteger();
            List<Future<Long>> diffKeyFutures = new ArrayList<>();

            for (int i = 0; i < 4; i++) {
                final UUID otherKey = UUID.randomUUID();
                diffKeyFutures.add(pool.submit(() -> {
                    ready2.countDown();
                    go2.await(5, TimeUnit.SECONDS);
                    return tx.execute(status -> {
                        bookingRepository.findByIdForUpdate(bookingId).orElseThrow();
                        List<PaymentTransaction> open = paymentRepository.findByBookingIdAndKindAndStatusInForUpdate(
                                bookingId, PaymentKind.DEPOSIT, PaymentTransactionRepository.OPEN_STATUSES
                        );
                        if (!open.isEmpty()) {
                            blockedCount.incrementAndGet();
                            return open.get(0).getId();
                        }
                        throw new AssertionError("Expected open payment to block new attempt with key " + otherKey);
                    });
                }));
            }

            assertThat(ready2.await(5, TimeUnit.SECONDS)).isTrue();
            go2.countDown();

            for (Future<Long> f : diffKeyFutures) {
                assertThat(f.get(15, TimeUnit.SECONDS)).isEqualTo(activePaymentId);
            }
            assertThat(blockedCount.get()).isEqualTo(4);
            assertThat(paymentRepository.findByBookingId(bookingId)).hasSize(1);
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void concurrentIdenticalGatewayEventsInsertExactlyOnceAndSerializeCleanly() throws Exception {
        String eventKey = GatewayEventKeyBuilder.buildPaymentEventKey(
                "IPN", "NP-RACE-EVT-001", "14999999", "00", "00", 300_000L, "20261204101000"
        );
        String payload = "{\"vnp_TxnRef\":\"NP-RACE-EVT-001\"}";
        ExecutorService pool = Executors.newFixedThreadPool(4);
        try {
            CountDownLatch ready = new CountDownLatch(4);
            CountDownLatch go = new CountDownLatch(1);
            AtomicInteger inserted = new AtomicInteger();
            AtomicInteger duplicateDetected = new AtomicInteger();
            List<Future<?>> futures = new ArrayList<>();

            for (int i = 0; i < 4; i++) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    try {
                        go.await(5, TimeUnit.SECONDS);
                        tx.executeWithoutResult(status -> {
                            GatewayEvent e = new GatewayEvent();
                            e.setProcessor(VNPAY);
                            e.setEventKey(eventKey);
                            e.setEventType(GatewayEventType.PAYMENT);
                            e.setMerchantReference("NP-RACE-EVT-001");
                            e.setExternalReference("14999999");
                            e.setVerifiedPayload(payload);
                            e.setReceivedAt(now);
                            e.setProcessingStatus(GatewayEventProcessingStatus.RECEIVED);
                            gatewayEventRepository.saveAndFlush(e);
                        });
                        inserted.incrementAndGet();
                    } catch (DataIntegrityViolationException ex) {
                        duplicateDetected.incrementAndGet();
                    } catch (InterruptedException ex) {
                        Thread.currentThread().interrupt();
                        throw new RuntimeException(ex);
                    }
                }));
            }

            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            go.countDown();
            for (Future<?> f : futures) {
                f.get(15, TimeUnit.SECONDS);
            }

            assertThat(inserted.get()).isEqualTo(1);
            assertThat(duplicateDetected.get()).isEqualTo(3);
            assertThat(gatewayEventRepository.findByProcessorAndEventKey(VNPAY, eventKey)).isPresent();
        } finally {
            pool.shutdownNow();
        }
    }

    // =========================================================================
    // 5. Static verification of manual PostgreSQL SQL script
    // =========================================================================

    @Test
    void manualPostgresqlConstraintsScriptContainsRequiredPartialIndexesAndNeverDeletesRows() throws Exception {
        ClassPathResource scriptResource = new ClassPathResource("db/manual/add_payment_constraints.sql");
        assertThat(scriptResource.exists()).isTrue();

        String sql = scriptResource.getContentAsString(StandardCharsets.UTF_8);
        String upper = sql.toUpperCase();

        // Safety guarantee: must detect legacy violations and abort without deleting/truncating data
        assertThat(upper).contains("RAISE EXCEPTION");
        assertThat(upper).doesNotContain("DELETE FROM");
        assertThat(upper).doesNotContain("TRUNCATE ");

        // Must declare all 3 PostgreSQL partial unique indexes from database-design-final.md
        assertThat(sql).contains("uk_payment_transactions_processor_external_tx_id");
        assertThat(sql).contains("external_transaction_id <> '0'");
        assertThat(sql).contains("uk_payment_transactions_one_open_per_booking_kind");
        assertThat(sql).contains("WHERE status IN ('CREATED', 'PENDING', 'UNKNOWN')");
        assertThat(sql).contains("uk_payment_transactions_one_applied_per_booking_kind");
        assertThat(sql).contains("WHERE status = 'SUCCEEDED'");
        assertThat(sql).contains("AND allocation_status = 'APPLIED'");

        // Must declare core UNIQUE constraints
        assertThat(sql).contains("uk_payment_transactions_booking_kind_client_key");
        assertThat(sql).contains("uk_gateway_events_processor_event_key");
    }

    // =========================================================================
    // Helpers
    // =========================================================================

    private Account createActiveAccount(String email, AccountType type, String displayName) {
        emailIdentityRepository.saveAndFlush(new EmailIdentity(email, type));
        Account account = new Account();
        account.setEmail(email);
        account.setAccountType(type);
        account.setPasswordHash("$2a$10$testHashPlaceholderForPay02TestsOnly000000000000000000");
        account.setDisplayName(displayName);
        account.setPhone("0900000000");
        account.setStatus(AccountStatus.ACTIVE);
        account.setEmailVerifiedAt(now.minusSeconds(7200));
        return accountRepository.saveAndFlush(account);
    }

    private PaymentTransaction saveTx(java.util.function.Consumer<PaymentTransaction> customizer) {
        return tx.execute(status -> {
            PaymentTransaction p = new PaymentTransaction();
            p.setBooking(bookingRepository.findById(pendingDepositBooking.getId()).orElseThrow());
            p.setKind(PaymentKind.DEPOSIT);
            p.setProcessor(VNPAY);
            p.setMerchantReference("NP-PAY02-" + UUID.randomUUID().toString().substring(0, 12));
            p.setClientRequestKey(UUID.randomUUID());
            p.setExpectedAmountVnd(300_000L);
            p.setStatus(PaymentStatus.CREATED);
            customizer.accept(p);
            return paymentRepository.saveAndFlush(p);
        });
    }

    private GatewayEvent saveGatewayEvent(java.util.function.Consumer<GatewayEvent> customizer) {
        return tx.execute(status -> {
            GatewayEvent e = new GatewayEvent();
            e.setProcessor(VNPAY);
            e.setEventKey("evt-" + UUID.randomUUID());
            e.setEventType(GatewayEventType.PAYMENT);
            e.setVerifiedPayload("{\"vnp_TxnRef\":\"NP-DEFAULT\"}");
            e.setReceivedAt(now);
            e.setProcessingStatus(GatewayEventProcessingStatus.RECEIVED);
            customizer.accept(e);
            return gatewayEventRepository.saveAndFlush(e);
        });
    }
}
