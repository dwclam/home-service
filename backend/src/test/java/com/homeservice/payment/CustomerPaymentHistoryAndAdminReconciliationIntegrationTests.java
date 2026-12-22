package com.homeservice.payment;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.audit.entity.AdminAuditLog;
import com.homeservice.audit.repository.AdminAuditLogRepository;
import com.homeservice.audit.service.AdminAuditLogService;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.repository.EmailIdentityRepository;
import com.homeservice.auth.service.JwtTokenService;
import com.homeservice.booking.dto.request.AcceptBookingRequest;
import com.homeservice.booking.dto.request.CreateBookingRequest;
import com.homeservice.booking.dto.response.BookingDetailResponse;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.booking.repository.BookingStatusHistoryRepository;
import com.homeservice.booking.service.BookingService;
import com.homeservice.catalog.entity.Category;
import com.homeservice.catalog.entity.ServiceOffering;
import com.homeservice.catalog.enums.ServiceStatus;
import com.homeservice.catalog.repository.CategoryRepository;
import com.homeservice.catalog.repository.ServiceOfferingRepository;
import com.homeservice.payment.dto.request.CreatePaymentRequest;
import com.homeservice.payment.dto.response.PaymentResponse;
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
import com.homeservice.payment.gateway.GatewayNotificationResult;
import com.homeservice.payment.gateway.GatewayVerificationFailure;
import com.homeservice.payment.gateway.PaymentGateway;
import com.homeservice.payment.gateway.vnpay.VnpaySigner;
import com.homeservice.payment.repository.GatewayEventRepository;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.repository.RefundRepository;
import com.homeservice.payment.service.CustomerPaymentService;
import com.homeservice.payment.service.PaymentSyncRateLimiter;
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
import com.sun.net.httpserver.HttpServer;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** PAY-08: real JWT/CSRF filters, H2 transactions, immutable evidence and a signed local QueryDR stub. */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:nestify-pay08-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=15000",
        "app.payment.enabled=true",
        "app.payment.vnpay.environment=sandbox",
        "app.payment.vnpay.tmn-code=PAY08TMN",
        "app.payment.vnpay.hash-secret=PAY08SAMPLESECRETKEY1234567890ABCDEF",
        "app.payment.vnpay.pay-url=https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html",
        "app.payment.vnpay.return-url=http://localhost:8080/api/payments/vnpay/return",
        "app.payment.vnpay.frontend-result-url=http://localhost:5173/payments/result",
        "app.payment.vnpay.connect-timeout=2s",
        "app.payment.vnpay.read-timeout=2s",
        "app.payment.vnpay.sync-min-interval=10s"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CustomerPaymentHistoryAndAdminReconciliationIntegrationTests {
    private static final String TMN = "PAY08TMN";
    private static final String SECRET = "PAY08SAMPLESECRETKEY1234567890ABCDEF";
    private static final String PAY_DATE = "20261209150100";
    private static final String VALID_REASON = "Da kiem tra cong VNPay, khach khong bi tru tien";
    private static HttpServer queryDrServer;
    private static final AtomicReference<String> queryBody = new AtomicReference<>("{}");
    private static final AtomicInteger queryCalls = new AtomicInteger();

    @DynamicPropertySource
    static void queryDrUrl(DynamicPropertyRegistry registry) {
        if (queryDrServer == null) {
            try {
                queryDrServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
                queryDrServer.createContext("/querydr", exchange -> {
                    exchange.getRequestBody().readAllBytes();
                    queryCalls.incrementAndGet();
                    byte[] bytes = queryBody.get().getBytes(StandardCharsets.UTF_8);
                    exchange.getResponseHeaders().set("Content-Type", "application/json");
                    exchange.sendResponseHeaders(200, bytes.length);
                    try (OutputStream out = exchange.getResponseBody()) {
                        out.write(bytes);
                    }
                });
                queryDrServer.start();
            } catch (IOException exception) {
                throw new IllegalStateException("Cannot start local PAY-08 QueryDR stub", exception);
            }
        }
        registry.add("app.payment.vnpay.query-url",
                () -> "http://127.0.0.1:" + queryDrServer.getAddress().getPort() + "/querydr");
    }

    @AfterAll
    static void stopServer() {
        if (queryDrServer != null) {
            queryDrServer.stop(0);
            queryDrServer = null;
        }
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JwtTokenService tokens;
    @Autowired BookingService bookings;
    @Autowired CustomerPaymentService customerPayments;
    @Autowired PaymentSyncRateLimiter cooldown;
    @Autowired BookingRepository bookingRepository;
    @Autowired BookingStatusHistoryRepository historyRepository;
    @Autowired PaymentTransactionRepository payments;
    @Autowired GatewayEventRepository events;
    @Autowired AdminAuditLogRepository audits;
    @Autowired ProviderAvailabilityRepository availabilityRepository;
    @Autowired ServiceOfferingRepository serviceRepository;
    @Autowired CategoryRepository categoryRepository;
    @Autowired ProviderProfileRepository providerRepository;
    @Autowired ProviderApplicationRepository applicationRepository;
    @Autowired AccountRepository accounts;
    @Autowired EmailIdentityRepository identities;
    @Autowired PlatformTransactionManager transactionManager;
    @Autowired EntityManager entityManager;
    @MockitoBean Clock clock;
    @MockitoBean JavaMailSender mailSender;
    @MockitoSpyBean PaymentGateway gateway;
    @MockitoSpyBean AdminAuditLogService auditService;
    @MockitoSpyBean RefundRepository refunds;

    private TransactionTemplate tx;
    private Instant now;
    private Account customer;
    private Account otherCustomer;
    private Account admin;
    private Account providerAccount;
    private ProviderProfile provider;
    private ServiceOffering service;
    private int sequence;

    @BeforeEach
    void setUp() {
        tx = new TransactionTemplate(transactionManager);
        now = Instant.parse("2026-12-09T08:00:00Z");
        when(clock.instant()).thenAnswer(ignored -> now);
        when(clock.getZone()).thenReturn(ZoneOffset.UTC);
        cooldown.clear();
        queryBody.set("{}");
        queryCalls.set(0);
        sequence = 0;

        events.deleteAllInBatch();
        tx.executeWithoutResult(ignored -> entityManager.createQuery("delete from Refund").executeUpdate());
        audits.deleteAllInBatch();
        payments.deleteAllInBatch();
        historyRepository.deleteAllInBatch();
        bookingRepository.deleteAllInBatch();
        availabilityRepository.deleteAllInBatch();
        serviceRepository.deleteAllInBatch();
        categoryRepository.deleteAllInBatch();
        providerRepository.deleteAllInBatch();
        applicationRepository.deleteAllInBatch();
        accounts.deleteAllInBatch();
        identities.deleteAllInBatch();

        customer = account("pay08-customer@nestify.test", AccountType.CUSTOMER);
        otherCustomer = account("pay08-other@nestify.test", AccountType.CUSTOMER);
        admin = account("pay08-admin@nestify.test", AccountType.ADMIN);
        providerAccount = account("pay08-provider@nestify.test", AccountType.PROVIDER);
        ProviderApplication application = new ProviderApplication();
        application.setEmail(providerAccount.getEmail());
        application.setApplicantName("Tho PAY08");
        application.setPhone("0908000001");
        application.setBusinessName("Dich vu PAY08");
        application.setCity("Ha Noi");
        application.setDescription("Ho so PAY08");
        application.setDocumentUrl("https://docs.nestify.test/pay08.pdf");
        application.setStatus(ProviderApplicationStatus.APPROVED);
        application.setEmailVerifiedAt(now.minusSeconds(3600));
        application.setDecidedByAdmin(admin);
        application.setDecidedAt(now.minusSeconds(1800));
        application = applicationRepository.saveAndFlush(application);
        provider = new ProviderProfile();
        provider.setAccount(providerAccount);
        provider.setApplication(application);
        provider.setBusinessName("Dich vu PAY08");
        provider.setCity("Ha Noi");
        provider.setAddress("So 1 Dai Co Viet");
        provider.setIsVisible(true);
        provider = providerRepository.saveAndFlush(provider);
        Category category = new Category();
        category.setName("Dien lanh PAY08");
        category.setSlug("dien-lanh-pay08");
        category.setIsActive(true);
        category = categoryRepository.saveAndFlush(category);
        service = new ServiceOffering();
        service.setCategory(category);
        service.setProvider(provider);
        service.setTitle("Bao duong dieu hoa PAY08");
        service.setDescription("Dich vu test PAY08");
        service.setBasePriceVnd(1_000_000L);
        service.setDurationMinutes(60);
        service.setStatus(ServiceStatus.PUBLISHED);
        service = serviceRepository.saveAndFlush(service);
        ProviderAvailability availability = new ProviderAvailability();
        availability.setProvider(provider);
        availability.setStartsAt(now.plus(Duration.ofHours(1)));
        availability.setEndsAt(now.plus(Duration.ofDays(7)));
        availability.setState(AvailabilityState.AVAILABLE);
        availabilityRepository.saveAndFlush(availability);
    }

    @Test
    void customerHistoryReportsVerifiedReceiptsAndBatchedRefundsWithoutLeakingInternalFields() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        seedPayment(bookingId, PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 0L, null);
        PaymentTransaction mismatch = seedPayment(bookingId, PaymentKind.BALANCE, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.RETURN_REQUIRED, 650_000L, 650_000L, RefundReason.AMOUNT_MISMATCH);
        PaymentTransaction unknown = seedPayment(bookingId, PaymentKind.BALANCE, PaymentStatus.UNKNOWN,
                null, null, null, null);

        clearInvocations(refunds);
        mvc.perform(customerHistory(bookingId, customer))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.data.hasOpenPayment").value(true))
                .andExpect(jsonPath("$.data.totalPaidVnd").value(950_000))
                .andExpect(jsonPath("$.data.totalRefundDueVnd").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.data.remainingRefundVnd").value(org.hamcrest.Matchers.nullValue()));
        verify(refunds).findByPaymentTransactionIdInOrderByCreatedAtAsc(any());

        tx.executeWithoutResult(ignored -> {
            PaymentTransaction previous = payments.findById(unknown.getId()).orElseThrow();
            previous.setStatus(PaymentStatus.FAILED);
            payments.saveAndFlush(previous);
            Booking booking = bookingRepository.findById(bookingId).orElseThrow();
            booking.setStatus(BookingStatus.COMPLETED);
            booking.setCompletedAt(now);
            booking.setBalanceDueAt(now.plus(Duration.ofHours(24)));
            bookingRepository.saveAndFlush(booking);
        });
        seedPayment(bookingId, PaymentKind.BALANCE, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 700_000L, 0L, null);
        Long refundId = seedRefund(mismatch, RefundStatus.SUCCEEDED, 250_000L);
        MvcResult result = mvc.perform(customerHistory(bookingId, customer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.depositPaid").value(true))
                .andExpect(jsonPath("$.data.balancePaid").value(true))
                .andExpect(jsonPath("$.data.hasOpenPayment").value(false))
                .andExpect(jsonPath("$.data.hasPendingRefund").value(false))
                .andExpect(jsonPath("$.data.totalPaidVnd").value(1_650_000))
                .andExpect(jsonPath("$.data.totalRefundDueVnd").value(650_000))
                .andExpect(jsonPath("$.data.totalRefundedVnd").value(250_000))
                .andExpect(jsonPath("$.data.remainingRefundVnd").value(400_000))
                .andReturn();
        JsonNode paymentItems = data(result).get("payments");
        assertThat(paymentItems.size()).isEqualTo(4);
        JsonNode mismatchItem = findById(paymentItems, mismatch.getId());
        assertThat(mismatchItem.get("remainingRefundVnd").asLong()).isEqualTo(400_000);
        assertThat(mismatchItem.get("refunds").size()).isEqualTo(1);
        assertThat(mismatchItem.get("refunds").get(0).get("id").asLong()).isEqualTo(refundId);
        assertThat(result.getResponse().getContentAsString()).doesNotContain(
                "paymentUrl", "clientRequestKey", "verifiedPayload", "processingError", "processedByAdmin", "vnp_SecureHash");
        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void customerHistoryKeepsOverRefundNegativeAndPendingRefundVisibleAndDoesNotMutateData() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        PaymentTransaction payment = seedPayment(bookingId, PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 150_000L, RefundReason.CANCEL_POLICY);
        seedRefund(payment, RefundStatus.SUCCEEDED, 200_000L);
        seedRefund(payment, RefundStatus.PENDING, null);
        PaymentTransaction second = seedPayment(bookingId, PaymentKind.BALANCE, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 700_000L, 0L, null);
        seedRefund(second, RefundStatus.UNKNOWN, null);
        seedRefund(payment, RefundStatus.FAILED, null);
        mvc.perform(customerHistory(bookingId, customer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalRefundedVnd").value(200_000))
                .andExpect(jsonPath("$.data.remainingRefundVnd").value(-50_000))
                .andExpect(jsonPath("$.data.payments[0].remainingRefundVnd").value(-50_000))
                .andExpect(jsonPath("$.data.hasPendingRefund").value(true));
        mvc.perform(get("/api/v1/admin/payments/{id}", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.remainingRefundVnd").value(-50_000))
                .andExpect(jsonPath("$.data.hasPendingRefund").value(true))
                .andExpect(jsonPath("$.data.refunds.length()").value(3));
        assertThat(payments.findById(payment.getId()).orElseThrow().getRefundDueVnd()).isEqualTo(150_000L);
        assertThat(bookingRepository.findById(bookingId).orElseThrow().getStatus()).isEqualTo(BookingStatus.PENDING_DEPOSIT);
        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void customerHistoryChecksAuthenticationOwnershipRoleAndLiveCustomerStatus() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        mvc.perform(get("/api/v1/customer/bookings/{id}/payments", bookingId)).andExpect(status().isUnauthorized());
        mvc.perform(customerHistory(bookingId, otherCustomer)).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("PAYMENT_FORBIDDEN"));
        mvc.perform(customerHistory(bookingId, providerAccount)).andExpect(status().isForbidden());
        mvc.perform(customerHistory(bookingId, admin)).andExpect(status().isForbidden());
        String existingJwt = bearer(customer);
        customer.setStatus(AccountStatus.SUSPENDED);
        customer.setSuspendedAt(now);
        customer.setSuspensionReason("PAY08 security test suspension");
        accounts.saveAndFlush(customer);
        mvc.perform(get("/api/v1/customer/bookings/{id}/payments", bookingId)
                        .header(HttpHeaders.AUTHORIZATION, existingJwt))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("PAYMENT_FORBIDDEN"));
        customer.setStatus(AccountStatus.PENDING_EMAIL);
        customer.setSuspendedAt(null);
        customer.setSuspensionReason(null);
        customer.setEmailVerifiedAt(null);
        accounts.saveAndFlush(customer);
        mvc.perform(get("/api/v1/customer/bookings/{id}/payments", bookingId)
                        .header(HttpHeaders.AUTHORIZATION, existingJwt))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("PAYMENT_FORBIDDEN"));
        mvc.perform(customerHistory(-1L, otherCustomer)).andExpect(status().isNotFound());
        mvc.perform(customerHistory(Long.MAX_VALUE, otherCustomer)).andExpect(status().isNotFound());
    }

    @Test
    void customerPaymentListIncludesOwnedBookingsOnlyAndIgnoresAnyClientSuppliedCustomerId() throws Exception {
        BookingDetailResponse firstBooking = pendingBooking(customer, 4);
        BookingDetailResponse secondBooking = pendingBooking(customer, 8);
        BookingDetailResponse foreignBooking = pendingBooking(otherCustomer, 12);
        PaymentTransaction first = seedPayment(firstBooking.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 0L, null);
        PaymentTransaction second = seedPayment(secondBooking.getId(), PaymentKind.BALANCE, PaymentStatus.UNKNOWN,
                null, null, null, null);
        PaymentTransaction newest = seedPayment(firstBooking.getId(), PaymentKind.DEPOSIT, PaymentStatus.FAILED,
                null, null, null, null);
        PaymentTransaction foreign = seedPayment(foreignBooking.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 0L, null);
        // Equal timestamps must still have deterministic id DESC ordering.
        setPaymentCreatedAt(first.getId(), now);
        setPaymentCreatedAt(second.getId(), now);
        setPaymentCreatedAt(newest.getId(), now.plusSeconds(60));
        clearInvocations(refunds);
        MvcResult result = mvc.perform(customerPaymentList(customer))
                .andExpect(status().isOk()).andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.data.page").value(0)).andExpect(jsonPath("$.data.size").value(20))
                .andExpect(jsonPath("$.data.totalElements").value(3)).andReturn();
        assertThat(responseIds(result)).containsExactly(newest.getId(), second.getId(), first.getId());
        JsonNode firstItem = findById(data(result).get("items"), first.getId());
        assertThat(firstItem.get("bookingId").asLong()).isEqualTo(firstBooking.getId());
        assertThat(firstItem.get("bookingCode").asText()).isEqualTo(firstBooking.getBookingCode());
        assertThat(firstItem.get("bookingStatus").asText()).isEqualTo("PENDING_DEPOSIT");
        assertThat(firstItem.get("kind").asText()).isEqualTo("DEPOSIT");
        assertThat(firstItem.get("hasPendingRefund").asBoolean()).isFalse();
        verify(refunds).findByPaymentTransactionIdInOrderByCreatedAtAsc(any());
        MvcResult untrustedCustomerId = mvc.perform(customerPaymentList(customer)
                        .param("customerId", otherCustomer.getId().toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(3)).andReturn();
        assertThat(responseIds(untrustedCustomerId)).containsExactly(newest.getId(), second.getId(), first.getId())
                .doesNotContain(foreign.getId());
        assertThat(untrustedCustomerId.getResponse().getContentAsString()).doesNotContain(foreign.getMerchantReference());
        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void customerPaymentListFiltersAcrossBookingsWithExclusiveEndAndNormalizesPagination() throws Exception {
        Long firstBooking = pendingBooking(customer, 4).getId();
        Long secondBooking = pendingBooking(customer, 8).getId();
        PaymentTransaction first = seedPayment(firstBooking, PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 0L, null);
        PaymentTransaction second = seedPayment(firstBooking, PaymentKind.BALANCE, PaymentStatus.FAILED,
                null, null, null, null);
        PaymentTransaction third = seedPayment(secondBooking, PaymentKind.BALANCE, PaymentStatus.UNKNOWN,
                null, null, null, null);
        setPaymentCreatedAt(first.getId(), now);
        setPaymentCreatedAt(second.getId(), now.plusSeconds(60));
        setPaymentCreatedAt(third.getId(), now.plusSeconds(120));

        MvcResult combined = mvc.perform(customerPaymentList(customer).param("bookingId", firstBooking.toString())
                        .param("kind", "BALANCE").param("status", "FAILED"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(1)).andReturn();
        assertThat(responseIds(combined)).containsExactly(second.getId());
        MvcResult boundary = mvc.perform(customerPaymentList(customer).param("createdFrom", now.toString())
                        .param("createdTo", now.plusSeconds(60).toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(1)).andReturn();
        assertThat(responseIds(boundary)).containsExactly(first.getId());
        MvcResult secondPage = mvc.perform(customerPaymentList(customer).param("page", "1").param("size", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.page").value(1))
                .andExpect(jsonPath("$.data.totalPages").value(3)).andExpect(jsonPath("$.data.totalElements").value(3)).andReturn();
        assertThat(responseIds(secondPage)).containsExactly(second.getId());
        MvcResult minimum = mvc.perform(customerPaymentList(customer).param("page", "-2").param("size", "0"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.page").value(0))
                .andExpect(jsonPath("$.data.size").value(1)).andReturn();
        assertThat(responseIds(minimum)).containsExactly(third.getId());
        mvc.perform(customerPaymentList(customer).param("size", "500"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.size").value(100));
        mvc.perform(customerPaymentList(customer).param("createdFrom", now.toString()).param("createdTo", now.toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(0));
        assertThat(queryCalls.get()).isZero();
        assertThat(payments.findById(third.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
    }

    @Test
    void paymentHistoryPagesByBookingAndIncludesAttemptsOutsideTheMatchingFilter() throws Exception {
        Long first = pendingBooking(customer, 4).getId();
        Long second = pendingBooking(customer, 8).getId();
        PaymentTransaction deposit = seedPayment(first, PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 150_000L, RefundReason.CANCEL_POLICY);
        seedRefund(deposit, RefundStatus.SUCCEEDED, 150_000L);
        PaymentTransaction pending = seedPayment(second, PaymentKind.DEPOSIT, PaymentStatus.UNKNOWN, null, null, null, null);
        PaymentTransaction retry = seedPayment(first, PaymentKind.BALANCE, PaymentStatus.FAILED, null, null, null, null);
        setPaymentCreatedAt(deposit.getId(), now);
        setPaymentCreatedAt(pending.getId(), now.plusSeconds(60));
        setPaymentCreatedAt(retry.getId(), now.plusSeconds(120));

        mvc.perform(paymentOrders(customer).param("size", "1"))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.data.totalElements").value(2))
                .andExpect(jsonPath("$.data.totalPages").value(2))
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(jsonPath("$.data.items[0].bookingId").value(first))
                .andExpect(jsonPath("$.data.items[0].payments[0].id").value(retry.getId()))
                .andExpect(jsonPath("$.data.items[0].payments[1].id").value(deposit.getId()));
        mvc.perform(paymentOrders(customer).param("size", "1").param("page", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items[0].bookingId").value(second))
                .andExpect(jsonPath("$.data.items[0].totalPaidVnd").value(0))
                .andExpect(jsonPath("$.data.items[0].payments[0].status").value("UNKNOWN"));

        clearInvocations(refunds);
        mvc.perform(paymentOrders(customer).param("keyword", retry.getMerchantReference())
                        .param("kind", "BALANCE").param("status", "FAILED")
                        .param("createdFrom", now.plusSeconds(120).toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].payments.length()").value(2))
                .andExpect(jsonPath("$.data.items[0].depositPaid").value(true))
                .andExpect(jsonPath("$.data.items[0].balancePaid").value(false))
                .andExpect(jsonPath("$.data.items[0].totalPaidVnd").value(300000))
                .andExpect(jsonPath("$.data.items[0].payments[1].refundedAmountVnd").value(150000))
                .andExpect(jsonPath("$.data.items[0].payments[1].refunds[0].status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.data.items[0].payments[1].clientRequestKey").doesNotExist());
        verify(refunds).findByPaymentTransactionIdInOrderByCreatedAtAsc(any());
        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void paymentOrdersBreakTimeTiesAndOnlyCountAppliedPaymentsAsPaidPhases() throws Exception {
        Long first = pendingBooking(customer, 4).getId();
        Long second = pendingBooking(customer, 8).getId();
        PaymentTransaction other = seedPayment(first, PaymentKind.DEPOSIT, PaymentStatus.PENDING, null, null, null, null);
        PaymentTransaction deposit = seedPayment(second, PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 0L, null);
        PaymentTransaction balance = seedPayment(second, PaymentKind.BALANCE, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.RETURN_REQUIRED, 650_000L, 650_000L, RefundReason.AMOUNT_MISMATCH);
        setPaymentCreatedAt(other.getId(), now);
        setPaymentCreatedAt(deposit.getId(), now);
        setPaymentCreatedAt(balance.getId(), now);

        mvc.perform(paymentOrders(customer).param("size", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items[0].bookingId").value(second))
                .andExpect(jsonPath("$.data.items[0].payments[0].id").value(balance.getId()))
                .andExpect(jsonPath("$.data.items[0].payments[0].remainingRefundVnd").value(650000))
                .andExpect(jsonPath("$.data.items[0].totalPaidVnd").value(950000))
                .andExpect(jsonPath("$.data.items[0].depositPaid").value(true))
                .andExpect(jsonPath("$.data.items[0].balancePaid").value(false));
        mvc.perform(paymentOrders(customer).param("size", "1").param("page", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items[0].bookingId").value(first));
        mvc.perform(paymentOrders(customer).param("createdTo", now.toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(0));
        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void paymentOrdersAreRestrictedToTheAuthenticatedCustomer() throws Exception {
        Long foreign = pendingBooking(otherCustomer, 4).getId();
        seedPayment(foreign, PaymentKind.DEPOSIT, PaymentStatus.UNKNOWN, null, null, null, null);
        mvc.perform(get("/api/v1/customer/payments/by-booking")).andExpect(status().isUnauthorized());
        mvc.perform(paymentOrders(providerAccount)).andExpect(status().isForbidden());
        mvc.perform(paymentOrders(admin)).andExpect(status().isForbidden());
        clearInvocations(refunds);
        mvc.perform(paymentOrders(customer).param("bookingId", foreign.toString())
                        .param("customerId", otherCustomer.getId().toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items.length()").value(0))
                .andExpect(jsonPath("$.data.totalElements").value(0));
        verify(refunds, never()).findByPaymentTransactionIdInOrderByCreatedAtAsc(any());
        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void customerPaymentListReturnsEmptyPagesWithoutLoadingRefundsOrExposingForeignBooking() throws Exception {
        clearInvocations(refunds);
        mvc.perform(customerPaymentList(customer)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(0)).andExpect(jsonPath("$.data.totalElements").value(0));
        verify(refunds, never()).findByPaymentTransactionIdInOrderByCreatedAtAsc(any());
        Long foreignBookingId = pendingBooking(otherCustomer, 4).getId();
        seedPayment(foreignBookingId, PaymentKind.DEPOSIT, PaymentStatus.UNKNOWN, null, null, null, null);
        clearInvocations(refunds);
        mvc.perform(customerPaymentList(customer).param("bookingId", foreignBookingId.toString())
                        .param("customerId", otherCustomer.getId().toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items.length()").value(0))
                .andExpect(jsonPath("$.data.totalElements").value(0));
        verify(refunds, never()).findByPaymentTransactionIdInOrderByCreatedAtAsc(any());
        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void customerPaymentListBatchesRefundsPreservesNullAndNegativeAmountsAndHidesInternalNotes() throws Exception {
        Long firstBooking = pendingBooking(customer, 4).getId();
        Long secondBooking = pendingBooking(customer, 8).getId();
        PaymentTransaction known = seedPayment(firstBooking, PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 150_000L, RefundReason.CANCEL_POLICY);
        PaymentTransaction unknown = seedPayment(secondBooking, PaymentKind.BALANCE, PaymentStatus.UNKNOWN,
                null, null, null, null);
        Long succeededRefund = seedRefund(known, RefundStatus.SUCCEEDED, 200_000L);
        Long failedRefund = seedRefund(known, RefundStatus.FAILED, null);
        seedRefund(unknown, RefundStatus.UNKNOWN, null);
        String internalPaymentNote = "INTERNAL_PAYMENT_REVIEW: merchant portal admin decision 4521";
        String internalRefundNote = "INTERNAL_REFUND_REVIEW: bank trace 998877, admin-ops@example.test";
        tx.executeWithoutResult(ignored -> {
            payments.findById(unknown.getId()).orElseThrow().setFailureReason(internalPaymentNote);
            entityManager.find(Refund.class, failedRefund).setFailureReason(internalRefundNote);
        });
        storedEvent(unknown, GatewayEventType.PAYMENT, GatewayEventProcessingStatus.NEEDS_REVIEW);
        clearInvocations(refunds);
        MvcResult result = mvc.perform(customerPaymentList(customer)).andExpect(status().isOk()).andReturn();
        verify(refunds).findByPaymentTransactionIdInOrderByCreatedAtAsc(any());
        JsonNode knownItem = findById(data(result).get("items"), known.getId());
        assertThat(knownItem.get("refundedAmountVnd").asLong()).isEqualTo(200_000L);
        assertThat(knownItem.get("remainingRefundVnd").asLong()).isEqualTo(-50_000L);
        assertThat(knownItem.get("hasPendingRefund").asBoolean()).isFalse();
        assertThat(findById(knownItem.get("refunds"), succeededRefund).get("settledAmountVnd").asLong()).isEqualTo(200_000L);
        JsonNode unknownItem = findById(data(result).get("items"), unknown.getId());
        assertThat(unknownItem.get("refundDueVnd").isNull()).isTrue();
        assertThat(unknownItem.get("remainingRefundVnd").isNull()).isTrue();
        assertThat(unknownItem.get("hasPendingRefund").asBoolean()).isTrue();
        String body = result.getResponse().getContentAsString();
        assertThat(body).doesNotContain("paymentUrl", "clientRequestKey", "verifiedPayload", "processingError",
                "processedByAdmin", "vnp_SecureHash", internalPaymentNote, internalRefundNote,
                admin.getEmail(), "admin-ops@example.test");
        // The shared per-booking history mapping must provide the same privacy guarantees.
        String perBooking = mvc.perform(customerHistory(firstBooking, customer)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(perBooking).doesNotContain(internalRefundNote, "admin-ops@example.test");
        assertThat(queryCalls.get()).isZero();
        verify(gateway, never()).queryTransaction(any());
        assertThat(payments.findById(unknown.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
        assertThat(payments.findById(known.getId()).orElseThrow().getRefundDueVnd()).isEqualTo(150_000L);
        assertThat(events.count()).isEqualTo(1);
        assertThat(audits.count()).isZero();
    }

    @Test
    void customerPaymentListRequiresCustomerRoleAndActiveVerifiedAccountInDatabase() throws Exception {
        mvc.perform(get("/api/v1/customer/payments")).andExpect(status().isUnauthorized());
        mvc.perform(customerPaymentList(providerAccount)).andExpect(status().isForbidden());
        mvc.perform(customerPaymentList(admin)).andExpect(status().isForbidden());
        String jwt = bearer(customer);
        customer.setStatus(AccountStatus.SUSPENDED);
        customer.setSuspendedAt(now);
        customer.setSuspensionReason("PAY08 customer payment list security test");
        accounts.saveAndFlush(customer);
        mvc.perform(get("/api/v1/customer/payments").header(HttpHeaders.AUTHORIZATION, jwt))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("PAYMENT_FORBIDDEN"));
        customer.setStatus(AccountStatus.PENDING_EMAIL);
        customer.setSuspendedAt(null);
        customer.setSuspensionReason(null);
        customer.setEmailVerifiedAt(null);
        accounts.saveAndFlush(customer);
        mvc.perform(get("/api/v1/customer/payments").header(HttpHeaders.AUTHORIZATION, jwt))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("PAYMENT_FORBIDDEN"));
        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void customerPaymentListRejectsInvalidEnumsTimesNumbersAndReversedDateRanges() throws Exception {
        for (Map.Entry<String, String> invalid : Map.of("kind", "BOGUS", "status", "UNKNOWN_OR_SUCCESS",
                "createdFrom", "not-a-time", "createdTo", "2026-99-99T00:00:00Z", "bookingId", "abc",
                "page", "one", "size", "many").entrySet()) {
            mvc.perform(customerPaymentList(customer).param(invalid.getKey(), invalid.getValue()))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        }
        for (String invalidBookingId : List.of("0", "-1")) {
            mvc.perform(customerPaymentList(customer).param("bookingId", invalidBookingId))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        }
        mvc.perform(customerPaymentList(customer).param("createdFrom", now.plusSeconds(1).toString())
                        .param("createdTo", now.toString()))
                .andExpect(status().isBadRequest());
        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void customerPaymentListSupportsKeywordSearchAndSummaryTotals() throws Exception {
        BookingDetailResponse firstBooking = pendingBooking(customer, 4);
        BookingDetailResponse secondBooking = pendingBooking(customer, 8);
        BookingDetailResponse foreignBooking = pendingBooking(otherCustomer, 12);

        PaymentTransaction paid = seedPayment(firstBooking.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 150_000L, RefundReason.CANCEL_POLICY);
        PaymentTransaction pending = seedPayment(secondBooking.getId(), PaymentKind.BALANCE, PaymentStatus.PENDING,
                null, null, null, null);
        seedPayment(foreignBooking.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 900_000L, 0L, null);
        seedRefund(paid, RefundStatus.SUCCEEDED, 150_000L);
        seedRefund(paid, RefundStatus.PENDING, null);

        // Search by bookingCode (case-insensitive)
        MvcResult byCode = mvc.perform(customerPaymentList(customer)
                        .param("keyword", firstBooking.getBookingCode().toLowerCase()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].serviceTitle").value(firstBooking.getServiceTitle()))
                .andReturn();
        assertThat(responseIds(byCode)).containsExactly(paid.getId());

        // Search by merchantReference
        MvcResult byRef = mvc.perform(customerPaymentList(customer)
                        .param("keyword", pending.getMerchantReference()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(1))
                .andReturn();
        assertThat(responseIds(byRef)).containsExactly(pending.getId());

        // Foreign customer bookingCode must NEVER leak
        mvc.perform(customerPaymentList(customer)
                        .param("keyword", foreignBooking.getBookingCode()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(0));

        // Summary endpoint returns strictly customer-scoped totals without gateway calls
        mvc.perform(get("/api/v1/customer/payments/summary")
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalPaidVnd").value(300_000))
                .andExpect(jsonPath("$.data.totalRefundedVnd").value(150_000))
                .andExpect(jsonPath("$.data.pendingPaymentCount").value(1))
                .andExpect(jsonPath("$.data.pendingRefundCount").value(1))
                .andExpect(jsonPath("$.data.totalTransactionCount").value(2));

        mvc.perform(get("/api/v1/customer/payments/summary")
                        .header(HttpHeaders.AUTHORIZATION, bearer(providerAccount)))
                .andExpect(status().isForbidden());

        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void customerBookingCreateAndCancelHideInternalSettlementFieldsButPreserveAmountsAndRefundPolicy() throws Exception {
        // @Future uses the validation clock; keep the request in the real future as well as the service Clock.
        now = Instant.now();
        tx.executeWithoutResult(ignored -> availabilityRepository.findAll().forEach(availability -> {
            availability.setStartsAt(now.plus(Duration.ofHours(1)));
            availability.setEndsAt(now.plus(Duration.ofDays(7)));
        }));
        CreateBookingRequest request = CreateBookingRequest.builder()
                .clientRequestKey(UUID.randomUUID()).providerId(provider.getAccountId()).serviceId(service.getId())
                .startsAt(now.plus(Duration.ofHours(6))).recipientName("Khach PAY08")
                .recipientPhone("0912345678").addressLine("So 10 Ta Quang Buu").city("Ha Noi").build();
        MvcResult created = mvc.perform(post("/api/v1/customer/bookings")
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer)).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(request)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.data.status").value("PENDING_PROVIDER"))
                .andExpect(jsonPath("$.data.totalAmountVnd").value(1_000_000))
                .andExpect(jsonPath("$.data.depositAmountVnd").value(300_000))
                .andExpect(jsonPath("$.data.balanceAmountVnd").value(700_000))
                .andExpect(jsonPath("$.data.platformFeePercent").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.data.settlementStatus").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.data.terminatedByAccountId").value(org.hamcrest.Matchers.nullValue())).andReturn();
        Long bookingId = data(created).get("id").asLong();
        Booking current = tx.execute(ignored -> {
            Booking booking = bookingRepository.findById(bookingId).orElseThrow();
            booking.setStatus(BookingStatus.CONFIRMED);
            booking.setAcceptedAt(now);
            return bookingRepository.saveAndFlush(booking);
        });
        seedPayment(bookingId, PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 0L, null);
        mvc.perform(post("/api/v1/customer/bookings/{id}/cancel", bookingId)
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer)).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("version", current.getVersion(), "reason", "Huy som truoc gio hen"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("CANCELLED"))
                .andExpect(jsonPath("$.data.totalAmountVnd").value(1_000_000))
                .andExpect(jsonPath("$.data.depositAmountVnd").value(300_000))
                .andExpect(jsonPath("$.data.balanceAmountVnd").value(700_000))
                .andExpect(jsonPath("$.data.refundPercent").value(50))
                .andExpect(jsonPath("$.data.estimatedRefundAmountVnd").value(150_000))
                .andExpect(jsonPath("$.data.platformFeePercent").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.data.settlementStatus").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.data.terminatedByAccountId").value(org.hamcrest.Matchers.nullValue()));
        assertThat(bookingRepository.findById(bookingId).orElseThrow().getPlatformFeePercent()).isEqualTo(20);
        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void customerSyncHidesRawGatewayVerificationDiagnosticsAndDoesNotChangePayment() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        PaymentResponse payment = attempt(bookingId);
        String internalDiagnostic = "INTERNAL_QUERYDR_TRACE_4521 merchant secret=fixture-private-value";
        doReturn(GatewayNotificationResult.invalid("VNPAY", "QUERYDR", GatewayVerificationFailure.INVALID_SIGNATURE,
                internalDiagnostic)).when(gateway).queryTransaction(any());
        MvcResult result = mvc.perform(post("/api/v1/customer/payments/{id}/sync", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer)))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("PAYMENT_GATEWAY_UNAVAILABLE"))
                .andExpect(jsonPath("$.message").value("Chưa thể xác minh kết quả thanh toán từ VNPay. Vui lòng thử lại sau."))
                .andReturn();
        assertThat(result.getResponse().getContentAsString()).doesNotContain(internalDiagnostic,
                "INTERNAL_QUERYDR_TRACE", "fixture-private-value", "INVALID_SIGNATURE");
        assertThat(payments.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(payment.getStatus());
        assertThat(payments.findById(payment.getId()).orElseThrow().getReceivedAmountVnd()).isNull();
        assertThat(bookingRepository.findById(bookingId).orElseThrow().getStatus()).isEqualTo(BookingStatus.PENDING_DEPOSIT);
        verify(gateway).queryTransaction(any());
        assertThat(queryCalls.get()).isZero();
        assertThat(events.count()).isZero();
        assertThat(audits.count()).isZero();
    }

    @Test
    void adminEndpointsRequireRoleAndBothBearerAndRealCookieCsrfOnWrites() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        PaymentTransaction payment = seedPayment(bookingId, PaymentKind.DEPOSIT, PaymentStatus.UNKNOWN, null, null, null, null);
        GatewayEvent event = storedEvent(payment, GatewayEventType.PAYMENT, GatewayEventProcessingStatus.RECEIVED);
        mvc.perform(get("/api/v1/admin/payments")).andExpect(status().isUnauthorized());
        for (Account wrongRole : List.of(customer, providerAccount)) {
            mvc.perform(get("/api/v1/admin/payments").header(HttpHeaders.AUTHORIZATION, bearer(wrongRole)))
                    .andExpect(status().isForbidden());
            mvc.perform(withCsrf(post("/api/v1/admin/payments/{id}/resolve-failed", payment.getId()))
                            .header(HttpHeaders.AUTHORIZATION, bearer(wrongRole)).contentType(MediaType.APPLICATION_JSON)
                            .content(reason(VALID_REASON)))
                    .andExpect(status().isForbidden());
        }
        mvc.perform(post("/api/v1/admin/payments/{id}/sync", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin))).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/payments/{id}/resolve-failed", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)).contentType(MediaType.APPLICATION_JSON)
                        .content(reason(VALID_REASON))).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/admin/gateway-events/{id}/reprocess", event.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin))).andExpect(status().isForbidden());
        mvc.perform(withCsrf(post("/api/v1/admin/payments/{id}/resolve-failed", payment.getId()))
                        .contentType(MediaType.APPLICATION_JSON).content(reason(VALID_REASON)))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/admin/payments").header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk()).andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"));
        assertThat(audits.count()).isZero();
        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void suspendedAdminIsRejectedByAllSixOperationsDespiteUnexpiredJwt() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        PaymentTransaction payment = seedPayment(bookingId, PaymentKind.DEPOSIT, PaymentStatus.UNKNOWN, null, null, null, null);
        GatewayEvent event = storedEvent(payment, GatewayEventType.PAYMENT, GatewayEventProcessingStatus.RECEIVED);
        String jwt = bearer(admin);
        admin.setStatus(AccountStatus.SUSPENDED);
        admin.setSuspendedAt(now);
        admin.setSuspensionReason("PAY08 security test suspension");
        accounts.saveAndFlush(admin);
        for (String endpoint : List.of("/api/v1/admin/payments", "/api/v1/admin/payments/" + payment.getId(),
                "/api/v1/admin/gateway-events")) {
            mvc.perform(get(endpoint).header(HttpHeaders.AUTHORIZATION, jwt)).andExpect(status().isForbidden());
        }
        mvc.perform(withCsrf(post("/api/v1/admin/payments/{id}/sync", payment.getId()))
                        .header(HttpHeaders.AUTHORIZATION, jwt)).andExpect(status().isForbidden());
        mvc.perform(withCsrf(post("/api/v1/admin/gateway-events/{id}/reprocess", event.getId()))
                        .header(HttpHeaders.AUTHORIZATION, jwt)).andExpect(status().isForbidden());
        mvc.perform(withCsrf(post("/api/v1/admin/payments/{id}/resolve-failed", payment.getId()))
                        .header(HttpHeaders.AUTHORIZATION, jwt).contentType(MediaType.APPLICATION_JSON).content(reason(VALID_REASON)))
                .andExpect(status().isForbidden());
        assertThat(payments.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
        assertThat(audits.count()).isZero();
        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void adminFiltersAttentionKeywordStatusOrphansAndReturnsSanitizedEvidenceAndAudit() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        PaymentTransaction normal = seedPayment(bookingId, PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 0L, null);
        PaymentTransaction unknown = seedPayment(bookingId, PaymentKind.BALANCE, PaymentStatus.UNKNOWN, null, null, null, null);
        PaymentTransaction duplicate = seedPayment(bookingId, PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.RETURN_REQUIRED, 300_000L, 300_000L, RefundReason.DUPLICATE);
        PaymentTransaction mismatch = seedPayment(bookingId, PaymentKind.BALANCE, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.RETURN_REQUIRED, 650_000L, 650_000L, RefundReason.AMOUNT_MISMATCH);
        seedRefund(mismatch, RefundStatus.SUCCEEDED, 250_000L);
        GatewayEvent associated = storedEvent(normal, GatewayEventType.PAYMENT, GatewayEventProcessingStatus.NEEDS_REVIEW);
        GatewayEvent referenceOnly = storedEvent(normal, GatewayEventType.PAYMENT, GatewayEventProcessingStatus.RECEIVED);
        tx.executeWithoutResult(ignored -> {
            GatewayEvent e = events.findById(referenceOnly.getId()).orElseThrow();
            e.setPaymentTransaction(null);
            events.saveAndFlush(e);
            auditService.record(accounts.findById(admin.getId()).orElseThrow(), "PAY08_TEST_REVIEW", "PAYMENT_TRANSACTION",
                    String.valueOf(normal.getId()), "Kiem tra bang chung", Map.of("status", "SUCCEEDED"), now);
        });
        GatewayEvent orphan = new GatewayEvent();
        orphan.setProcessor("VNPAY");
        orphan.setEventType(GatewayEventType.PAYMENT);
        orphan.setEventKey("IPN-ORPHAN-PAY08");
        orphan.setMerchantReference("ORDER-NOT-FOUND-PAY08");
        orphan.setVerifiedPayload("{\"vnp_TxnRef\":\"ORDER-NOT-FOUND-PAY08\"}");
        orphan.setReceivedAt(now);
        orphan.setProcessingStatus(GatewayEventProcessingStatus.NEEDS_REVIEW);
        orphan.setProcessingError("ORDER_NOT_FOUND");
        orphan = events.saveAndFlush(orphan);

        clearInvocations(refunds);
        MvcResult attention = mvc.perform(get("/api/v1/admin/payments").param("needsAttention", "true")
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(1)).andReturn();
        assertThat(responseIds(attention)).containsExactly(unknown.getId());
        verify(refunds).findByPaymentTransactionIdInOrderByCreatedAtAsc(any());
        MvcResult outstanding = mvc.perform(get("/api/v1/admin/payments").param("pendingRefundObligation", "true")
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk()).andReturn();
        assertThat(responseIds(outstanding)).containsExactlyInAnyOrder(duplicate.getId(), mismatch.getId());
        mvc.perform(get("/api/v1/admin/payments").param("status", "UNKNOWN")
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items[0].id").value(unknown.getId()));
        mvc.perform(get("/api/v1/admin/payments").param("keyword", "  " + mismatch.getMerchantReference().toLowerCase() + "  ")
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].refundedAmountVnd").value(250_000));
        mvc.perform(get("/api/v1/admin/payments").param("bookingId", bookingId.toString())
                        .param("customerId", customer.getId().toString()).param("kind", "BALANCE")
                        .param("refundReason", "AMOUNT_MISMATCH").param("allocationStatus", "RETURN_REQUIRED")
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value(mismatch.getId()));
        MvcResult orphanResult = mvc.perform(get("/api/v1/admin/gateway-events").param("orphanOnly", "true")
                        .param("processingStatus", "NEEDS_REVIEW").header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(1)).andReturn();
        assertThat(responseIds(orphanResult)).containsExactly(orphan.getId());
        MvcResult detail = mvc.perform(get("/api/v1/admin/payments/{id}", normal.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk()).andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.data.gatewayEvents.length()").value(2))
                .andExpect(jsonPath("$.data.auditLogs[0].action").value("PAY08_TEST_REVIEW")).andReturn();
        JsonNode eventItems = data(detail).get("gatewayEvents");
        assertThat(findById(eventItems, associated.getId()).get("verifiedPayload").asText()).contains("vnp_TxnRef");
        assertThat(detail.getResponse().getContentAsString()).doesNotContain("vnp_SecureHash", "paymentUrl", "secret-value");
        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void dashboardAndAttentionFilterCountOnlyUnknownOrUnresolvedPayments() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        var unknown = seedPayment(bookingId, PaymentKind.DEPOSIT, PaymentStatus.UNKNOWN, null, null, null, null);
        seedPayment(bookingId, PaymentKind.BALANCE, PaymentStatus.PENDING, null, null, null, null);
        var unresolved = seedPayment(bookingId, PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.UNRESOLVED, 300_000L, null, null);
        var missingDue = seedPayment(bookingId, PaymentKind.BALANCE, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 700_000L, null, null);
        var returned = seedPayment(bookingId, PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.RETURN_REQUIRED, 300_000L, 300_000L, RefundReason.DUPLICATE);
        seedRefund(returned, RefundStatus.SUCCEEDED, 300_000L);

        MvcResult attention = mvc.perform(get("/api/v1/admin/payments").param("needsAttention", "true")
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk()).andReturn();
        assertThat(responseIds(attention)).containsExactlyInAnyOrder(unknown.getId(), unresolved.getId(), missingDue.getId());
        mvc.perform(get("/api/v1/admin/dashboard").header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.needsReviewCount").value(3));
    }

    @Test
    void adminFiltersValidateTypesTimeRangesAndNormalizePagination() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        seedPayment(bookingId, PaymentKind.DEPOSIT, PaymentStatus.UNKNOWN, null, null, null, null);
        for (Map.Entry<String, String> invalid : Map.of("status", "BOGUS", "bookingId", "abc", "createdFrom", "yesterday").entrySet()) {
            mvc.perform(get("/api/v1/admin/payments").param(invalid.getKey(), invalid.getValue())
                            .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        }
        mvc.perform(get("/api/v1/admin/gateway-events").param("eventType", "INVALID")
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        mvc.perform(get("/api/v1/admin/payments").param("createdFrom", now.plusSeconds(1).toString())
                        .param("createdTo", now.toString()).header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/admin/gateway-events").param("receivedFrom", now.plusSeconds(1).toString())
                        .param("receivedTo", now.toString()).header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/admin/payments").param("page", "-5").param("size", "500")
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.page").value(0))
                .andExpect(jsonPath("$.data.size").value(100));
        mvc.perform(get("/api/v1/admin/payments/-1").header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("PAYMENT_NOT_FOUND"));
    }

    @Test
    void adminSyncUsesSignedQueryDrOutsideTransactionConfirmsBookingAndAuditsInWriteTransaction() throws Exception {
        BookingDetailResponse booking = pendingBooking(customer, 4);
        PaymentResponse payment = attempt(booking.getId());
        ipn(signedIpn(payment.getMerchantReference(), "07", "07", "880001"))
                .andExpect(status().isOk());
        assertThat(payments.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
        queryBody.set(signedQuery(payment.getMerchantReference(), "00", "00", "880001"));
        AtomicInteger networkAssertions = new AtomicInteger();
        doAnswer(invocation -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            networkAssertions.incrementAndGet();
            return invocation.callRealMethod();
        }).when(gateway).queryTransaction(any());

        mvc.perform(adminPost("/api/v1/admin/payments/" + payment.getId() + "/sync"))
                .andExpect(status().isOk()).andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.data.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.data.allocationStatus").value("APPLIED"))
                .andExpect(jsonPath("$.data.bookingStatus").value("CONFIRMED"))
                .andExpect(jsonPath("$.data.auditLogs[0].action").value("ADMIN_SYNC_PAYMENT"));
        assertThat(networkAssertions.get()).isEqualTo(1);
        assertThat(queryCalls.get()).isEqualTo(1);
        List<AdminAuditLog> entries = audits.findByEntityTypeAndEntityIdOrderByCreatedAtDesc("PAYMENT_TRANSACTION", payment.getId().toString());
        assertThat(entries).hasSize(1);
        JsonNode changes = json.readTree(entries.get(0).getChanges());
        assertThat(changes.get("before").get("status").asText()).isEqualTo("UNKNOWN");
        assertThat(changes.get("after").get("status").asText()).isEqualTo("SUCCEEDED");
        assertThat(bookingRepository.findById(booking.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.CONFIRMED);
        mvc.perform(adminPost("/api/admin/payments/" + payment.getId() + "/sync"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("SUCCEEDED"));
        assertThat(queryCalls.get()).isEqualTo(1);
        assertThat(audits.count()).isEqualTo(1);
    }

    @Test
    void adminSyncRateLimitsUnresolvedPaymentsAndRejectsUnverifiedGatewayResponses() throws Exception {
        BookingDetailResponse booking = pendingBooking(customer, 4);
        PaymentResponse payment = attempt(booking.getId());
        queryBody.set(signedQuery(payment.getMerchantReference(), "00", "07", "880002"));
        mvc.perform(adminPost("/api/v1/admin/payments/" + payment.getId() + "/sync"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("UNKNOWN"));
        mvc.perform(adminPost("/api/v1/admin/payments/" + payment.getId() + "/sync"))
                .andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("PAYMENT_SYNC_TOO_SOON"))
                .andExpect(header().exists(HttpHeaders.RETRY_AFTER));
        assertThat(queryCalls.get()).isEqualTo(1);
        now = now.plusSeconds(11);
        queryBody.set("{\"vnp_ResponseCode\":\"00\",\"vnp_TransactionStatus\":\"00\",\"vnp_SecureHash\":\"invalid\"}");
        mvc.perform(adminPost("/api/v1/admin/payments/" + payment.getId() + "/sync"))
                .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("PAYMENT_GATEWAY_UNAVAILABLE"));
        assertThat(payments.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
        assertThat(audits.count()).isEqualTo(1);
    }

    @Test
    void adminReprocessAppliesStoredPaymentPreservesPayloadAndRejectsAlreadyAppliedOrRefundEvents() throws Exception {
        BookingDetailResponse booking = pendingBooking(customer, 4);
        PaymentResponse payment = attempt(booking.getId());
        PaymentTransaction original = payments.findById(payment.getId()).orElseThrow();
        GatewayEvent event = storedEvent(original, GatewayEventType.PAYMENT, GatewayEventProcessingStatus.RECEIVED);
        String evidence = event.getVerifiedPayload();
        mvc.perform(adminPost("/api/v1/admin/gateway-events/" + event.getId() + "/reprocess"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.processingStatus").value("APPLIED"));
        GatewayEvent applied = events.findById(event.getId()).orElseThrow();
        assertThat(applied.getVerifiedPayload()).isEqualTo(evidence);
        assertThat(applied.getProcessingStatus()).isEqualTo(GatewayEventProcessingStatus.APPLIED);
        assertThat(bookingRepository.findById(booking.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.CONFIRMED);
        assertThat(audits.findByEntityTypeAndEntityIdOrderByCreatedAtDesc("GATEWAY_EVENT", event.getId().toString()))
                .singleElement().extracting(AdminAuditLog::getAction).isEqualTo("ADMIN_REPROCESS_GATEWAY_EVENT");
        mvc.perform(adminPost("/api/v1/admin/gateway-events/" + event.getId() + "/reprocess"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("GATEWAY_EVENT_REPROCESS_NOT_ALLOWED"));
        GatewayEvent refundEvent = storedEvent(original, GatewayEventType.REFUND, GatewayEventProcessingStatus.RECEIVED);
        mvc.perform(adminPost("/api/v1/admin/gateway-events/" + refundEvent.getId() + "/reprocess"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("GATEWAY_EVENT_REPROCESS_NOT_ALLOWED"));
        assertThat(events.findById(refundEvent.getId()).orElseThrow().getProcessingStatus()).isEqualTo(GatewayEventProcessingStatus.RECEIVED);
        assertThat(audits.count()).isEqualTo(1);
        assertThat(queryCalls.get()).isZero();
    }

    @Test
    void resolveFailedUnblocksCustomerRetryAndRefusesEveryOtherPaymentStateWithoutChangingMoney() throws Exception {
        BookingDetailResponse booking = pendingBooking(customer, 4);
        PaymentResponse payment = attempt(booking.getId());
        ipn(signedIpn(payment.getMerchantReference(), "07", "07", "880003"))
                .andExpect(status().isOk());
        mvc.perform(newCustomerAttempt(booking.getId())).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PAYMENT_IN_PROGRESS"));
        mvc.perform(adminPost("/api/v1/admin/payments/" + payment.getId() + "/resolve-failed")
                        .contentType(MediaType.APPLICATION_JSON).content(reason("khong thu")))
                .andExpect(status().isBadRequest());
        mvc.perform(adminPost("/api/v1/admin/payments/" + payment.getId() + "/resolve-failed")
                        .contentType(MediaType.APPLICATION_JSON).content(reason("          khong thu          ")))
                .andExpect(status().isBadRequest());
        mvc.perform(adminPost("/api/v1/admin/payments/" + payment.getId() + "/resolve-failed")
                        .contentType(MediaType.APPLICATION_JSON).content(reason("  " + VALID_REASON + "  ")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("FAILED"))
                .andExpect(jsonPath("$.data.allocationStatus").value(org.hamcrest.Matchers.nullValue()));
        PaymentTransaction failed = payments.findById(payment.getId()).orElseThrow();
        assertThat(failed.getReceivedAmountVnd()).isNull();
        assertThat(failed.getRefundDueVnd()).isNull();
        assertThat(failed.getAllocationStatus()).isNull();
        List<AdminAuditLog> entries = audits.findByEntityTypeAndEntityIdOrderByCreatedAtDesc("PAYMENT_TRANSACTION", payment.getId().toString());
        assertThat(entries).singleElement().satisfies(entry -> {
            assertThat(entry.getAction()).isEqualTo("ADMIN_RESOLVE_UNKNOWN_PAYMENT_FAILED");
            assertThat(entry.getReason()).isEqualTo(VALID_REASON);
            JsonNode changes = json.readTree(entry.getChanges());
            assertThat(changes.get("before").get("status").asText()).isEqualTo("UNKNOWN");
            assertThat(changes.get("after").get("status").asText()).isEqualTo("FAILED");
        });
        MvcResult retry = mvc.perform(newCustomerAttempt(booking.getId())).andExpect(status().isCreated()).andReturn();
        Long pendingId = data(retry).get("id").asLong();
        Long succeededId = seedPayment(booking.getId(), PaymentKind.DEPOSIT, PaymentStatus.SUCCEEDED,
                PaymentAllocationStatus.APPLIED, 300_000L, 0L, null).getId();
        Long createdId = seedPayment(booking.getId(), PaymentKind.BALANCE, PaymentStatus.CREATED,
                null, null, null, null).getId();
        for (Long id : List.of(payment.getId(), pendingId, succeededId, createdId)) {
            PaymentStatus before = payments.findById(id).orElseThrow().getStatus();
            mvc.perform(adminPost("/api/v1/admin/payments/" + id + "/resolve-failed")
                            .contentType(MediaType.APPLICATION_JSON).content(reason(VALID_REASON)))
                    .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PAYMENT_RESOLUTION_NOT_ALLOWED"));
            assertThat(payments.findById(id).orElseThrow().getStatus()).isEqualTo(before);
        }
        assertThat(payments.findById(succeededId).orElseThrow().getReceivedAmountVnd()).isEqualTo(300_000L);
        assertThat(audits.count()).isEqualTo(1);
    }

    @Test
    void resolveFailedExpiresOverdueBookingInTheSameTransactionAndAuditFailureRollsEverythingBack() throws Exception {
        BookingDetailResponse booking = pendingBooking(customer, 4);
        PaymentTransaction payment = seedPayment(booking.getId(), PaymentKind.DEPOSIT, PaymentStatus.UNKNOWN, null, null, null, null);
        now = booking.getDepositDueAt().plusSeconds(1);
        failAuditWrites();
        assertThatThrownBy(() -> mvc.perform(adminPost("/api/v1/admin/payments/" + payment.getId() + "/resolve-failed")
                        .contentType(MediaType.APPLICATION_JSON).content(reason(VALID_REASON))))
                .hasRootCauseMessage("PAY08 simulated audit write failure");
        assertThat(payments.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
        assertThat(bookingRepository.findById(booking.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.PENDING_DEPOSIT);
        assertThat(audits.count()).isZero();
    }

    @Test
    void resolveFailedAlsoCommitsLazyExpirationWhenBookingDeadlinePassed() throws Exception {
        BookingDetailResponse booking = pendingBooking(customer, 4);
        PaymentTransaction payment = seedPayment(booking.getId(), PaymentKind.DEPOSIT, PaymentStatus.UNKNOWN, null, null, null, null);
        now = booking.getDepositDueAt().plusSeconds(1);
        mvc.perform(adminPost("/api/v1/admin/payments/" + payment.getId() + "/resolve-failed")
                        .contentType(MediaType.APPLICATION_JSON).content(reason(VALID_REASON)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("FAILED"))
                .andExpect(jsonPath("$.data.bookingStatus").value("EXPIRED"));
        assertThat(bookingRepository.findById(booking.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.EXPIRED);
        assertThat(audits.count()).isEqualTo(1);
    }

    @Test
    void manualCloseKeepsNotesPrivateAndStillAcceptsNewReceipt() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        PaymentResponse payment = attempt(bookingId);
        Map<String, String> pending = signedIpn(payment.getMerchantReference(), "07", "07", "881007");
        ipn(pending).andExpect(status().isOk());
        GatewayEvent oldEvent = events.findByPaymentTransactionIdOrderByReceivedAtAsc(payment.getId()).getFirst();
        String note = "Tham chieu noi bo VNPay ho so 4521";
        mvc.perform(adminPost("/api/v1/admin/payments/" + payment.getId() + "/resolve-failed")
                        .contentType(MediaType.APPLICATION_JSON).content(reason(note)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.auditLogs[0].reason").value(note))
                .andExpect(jsonPath("$.data.auditLogs[0].changes.resolvedEventIds[0]").value(oldEvent.getId()));
        mvc.perform(adminPost("/api/v1/admin/gateway-events/" + oldEvent.getId() + "/reprocess"))
                .andExpect(status().isConflict());
        ipn(pending).andExpect(status().isOk());
        assertThat(payments.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.FAILED);
        // A pre-fix row can still carry an admin note in failureReason.
        tx.executeWithoutResult(ignored -> payments.findById(payment.getId()).orElseThrow().setFailureReason(note));
        String history = mvc.perform(customerHistory(bookingId, customer)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String detail = mvc.perform(get("/api/v1/customer/payments/{id}", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer))).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(history).doesNotContain(note);
        assertThat(detail).doesNotContain(note);

        ipn(signedIpn(payment.getMerchantReference(), "00", "00", "881007")).andExpect(status().isOk());
        assertThat(payments.findById(payment.getId()).orElseThrow().getAllocationStatus()).isEqualTo(PaymentAllocationStatus.APPLIED);
        assertThat(bookingRepository.findById(bookingId).orElseThrow().getStatus()).isEqualTo(BookingStatus.CONFIRMED);
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void naturalFailureIsReopenedWhenTheOtherAttemptEnds(boolean adminReprocess) throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        PaymentResponse first = attempt(bookingId);
        ipn(signedIpn(first.getMerchantReference(), "24", "02", "0")).andExpect(status().isOk());
        PaymentResponse second = attempt(bookingId);
        Map<String, String> uncertain = signedIpn(first.getMerchantReference(), "07", "07", "882001");
        ipn(uncertain).andExpect(status().isOk());
        assertThat(payments.findById(first.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.FAILED);
        assertThat(payments.findById(second.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.PENDING);
        GatewayEvent event = events.findByPaymentTransactionIdOrderByReceivedAtAsc(first.getId()).stream()
                .filter(e -> e.getProcessingStatus() == GatewayEventProcessingStatus.NEEDS_REVIEW).findFirst().orElseThrow();

        ipn(signedIpn(second.getMerchantReference(), "11", "02", "0")).andExpect(status().isOk());
        assertThat(payments.findById(second.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.EXPIRED);
        if (adminReprocess) {
            mvc.perform(adminPost("/api/v1/admin/gateway-events/" + event.getId() + "/reprocess"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.processingStatus").value("NEEDS_REVIEW"));
        } else {
            ipn(uncertain).andExpect(status().isOk());
        }
        PaymentTransaction reopened = payments.findById(first.getId()).orElseThrow();
        assertThat(reopened.getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
        assertThat(reopened.getExternalTransactionId()).isEqualTo("882001");
        mvc.perform(newCustomerAttempt(bookingId)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PAYMENT_IN_PROGRESS"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"882002", "0"})
    void customerQueryDrHonorsExplicitCloseAcrossChannels(String externalId) throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        PaymentResponse payment = attempt(bookingId);
        ipn(signedIpn(payment.getMerchantReference(), "07", "07", externalId)).andExpect(status().isOk());
        mvc.perform(adminPost("/api/v1/admin/payments/" + payment.getId() + "/resolve-failed")
                        .contentType(MediaType.APPLICATION_JSON).content(reason(VALID_REASON)))
                .andExpect(status().isOk());
        queryBody.set(signedQuery(payment.getMerchantReference(), "00", "07", externalId));
        mvc.perform(post("/api/v1/customer/payments/{id}/sync", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("FAILED"))
                .andExpect(jsonPath("$.data.failureReason").value("Giao dịch thanh toán không thành công."));
        assertThat(events.findByPaymentTransactionIdOrderByReceivedAtAsc(payment.getId()))
                .hasSize(2).allMatch(e -> e.getProcessingStatus() == GatewayEventProcessingStatus.APPLIED);
        PaymentTransaction closed = payments.findById(payment.getId()).orElseThrow();
        assertThat(closed.getFailureReason()).contains("Admin", "rc=07").doesNotContain(VALID_REASON);
        mvc.perform(get("/api/v1/admin/payments").param("bookingId", bookingId.toString())
                        .header(HttpHeaders.AUTHORIZATION, bearer(admin))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].failureReason").value(closed.getFailureReason()));

        ipn(signedIpn(payment.getMerchantReference(), "00", "00", externalId)).andExpect(status().isOk());
        assertThat(payments.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.SUCCEEDED);
    }

    @Test
    void conflictingNewExternalIdIsReviewedWithoutOverwritingOriginalOrOpeningTwoAttempts() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        PaymentResponse first = attempt(bookingId);
        ipn(signedIpn(first.getMerchantReference(), "07", "07", "882003")).andExpect(status().isOk());
        mvc.perform(adminPost("/api/v1/admin/payments/" + first.getId() + "/resolve-failed")
                        .contentType(MediaType.APPLICATION_JSON).content(reason(VALID_REASON))).andExpect(status().isOk());
        PaymentResponse other = attempt(bookingId);
        Map<String, String> newEvidence = signedIpn(first.getMerchantReference(), "07", "07", "882004");
        ipn(newEvidence).andExpect(status().isOk());
        assertThat(payments.findById(first.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.FAILED);
        assertThat(payments.findById(other.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.PENDING);
        ipn(signedIpn(other.getMerchantReference(), "24", "02", "0")).andExpect(status().isOk());
        ipn(newEvidence).andExpect(status().isOk());
        PaymentTransaction disputed = payments.findById(first.getId()).orElseThrow();
        assertThat(disputed.getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
        assertThat(disputed.getExternalTransactionId()).isEqualTo("882003");
        assertThat(events.findByPaymentTransactionIdOrderByReceivedAtAsc(first.getId()))
                .anyMatch(e -> "882004".equals(e.getExternalReference())
                        && e.getProcessingStatus() == GatewayEventProcessingStatus.NEEDS_REVIEW);
        mvc.perform(newCustomerAttempt(bookingId)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PAYMENT_IN_PROGRESS"));
    }

    @Test
    void missingExternalIdIsNotAWildcardDuringCloseOrReplay() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        PaymentResponse payment = attempt(bookingId);
        ipn(signedIpn(payment.getMerchantReference(), "07", "07", "0")).andExpect(status().isOk());
        ipn(signedIpn(payment.getMerchantReference(), "07", "07", "882005")).andExpect(status().isOk());
        mvc.perform(adminPost("/api/v1/admin/payments/" + payment.getId() + "/resolve-failed")
                        .contentType(MediaType.APPLICATION_JSON).content(reason(VALID_REASON)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.auditLogs[0].changes.resolvedEventIds.length()").value(1));
        assertThat(events.findByPaymentTransactionIdOrderByReceivedAtAsc(payment.getId()))
                .anyMatch(e -> e.getExternalReference() == null && e.getProcessingStatus() == GatewayEventProcessingStatus.NEEDS_REVIEW);
        queryBody.set(signedQuery(payment.getMerchantReference(), "00", "07", "0"));
        mvc.perform(post("/api/v1/customer/payments/{id}/sync", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("UNKNOWN"));
        assertThat(payments.findById(payment.getId()).orElseThrow().getExternalTransactionId()).isEqualTo("882005");
    }

    @Test
    void auditedNullReferenceStillMatchesAfterASecondCloseWithAKnownReference() throws Exception {
        PaymentResponse payment = attempt(pendingBooking(customer, 4).getId());
        String close = "/api/v1/admin/payments/" + payment.getId() + "/resolve-failed";
        for (String externalId : List.of("0", "882006")) {
            ipn(signedIpn(payment.getMerchantReference(), "07", "07", externalId)).andExpect(status().isOk());
            assertThat(payments.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
            mvc.perform(adminPost(close).contentType(MediaType.APPLICATION_JSON).content(reason(VALID_REASON)))
                    .andExpect(status().isOk());
        }
        queryBody.set(signedQuery(payment.getMerchantReference(), "00", "07", "0"));
        mvc.perform(post("/api/v1/customer/payments/{id}/sync", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("FAILED"));
        assertThat(events.findByPaymentTransactionIdOrderByReceivedAtAsc(payment.getId()))
                .hasSize(3).allMatch(e -> e.getProcessingStatus() == GatewayEventProcessingStatus.APPLIED);
    }

    @Test
    void previousAuditFormatNeedsAnExplicitMatchingEventId() throws Exception {
        PaymentResponse payment = attempt(pendingBooking(customer, 4).getId());
        Map<String, String> unknown = signedIpn(payment.getMerchantReference(), "07", "07", "882007");
        ipn(unknown).andExpect(status().isOk());
        mvc.perform(adminPost("/api/v1/admin/payments/" + payment.getId() + "/resolve-failed")
                        .contentType(MediaType.APPLICATION_JSON).content(reason(VALID_REASON))).andExpect(status().isOk());
        Long eventId = events.findByPaymentTransactionIdOrderByReceivedAtAsc(payment.getId()).getFirst().getId();
        tx.executeWithoutResult(ignored -> audits.findAll().getFirst()
                .setChanges(json.writeValueAsString(Map.of("resolvedEventIds", List.of(eventId)))));
        queryBody.set(signedQuery(payment.getMerchantReference(), "00", "07", "882007"));
        mvc.perform(post("/api/v1/customer/payments/{id}/sync", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("FAILED"));
        // An APPLIED event by itself does not prove the scope of an old decision.
        tx.executeWithoutResult(ignored -> audits.findAll().getFirst().setChanges("{}"));
        ipn(unknown).andExpect(status().isOk());
        assertThat(payments.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
    }

    @Test
    void reprocessKeepsUnresolvedDepositInReviewUntilRefundPolicyIsKnown() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        PaymentResponse payment = attempt(bookingId);
        tx.executeWithoutResult(ignored -> {
            Booking booking = bookingRepository.findById(bookingId).orElseThrow();
            booking.setStatus(BookingStatus.CANCELLED);
            booking.setRefundPercent(null);
        });
        ipn(signedIpn(payment.getMerchantReference(), "00", "00", "881008")).andExpect(status().isOk());
        GatewayEvent event = events.findByPaymentTransactionIdOrderByReceivedAtAsc(payment.getId()).getFirst();
        Instant collectedAt = payments.findById(payment.getId()).orElseThrow().getSucceededAt();
        String path = "/api/v1/admin/gateway-events/" + event.getId() + "/reprocess";
        now = now.plusSeconds(60);
        mvc.perform(adminPost(path)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.processingStatus").value("NEEDS_REVIEW"));
        assertThat(payments.findById(payment.getId()).orElseThrow().getRefundDueVnd()).isNull();
        tx.executeWithoutResult(ignored -> bookingRepository.findById(bookingId).orElseThrow().setRefundPercent(50));
        mvc.perform(adminPost(path)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.processingStatus").value("APPLIED"));
        PaymentTransaction resolved = payments.findById(payment.getId()).orElseThrow();
        assertThat(resolved.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.APPLIED);
        assertThat(resolved.getRefundDueVnd()).isEqualTo(150_000L);
        assertThat(resolved.getRefundReason()).isEqualTo(RefundReason.CANCEL_POLICY);
        assertThat(resolved.getSucceededAt()).isEqualTo(collectedAt);
        assertThat(events.findById(event.getId()).orElseThrow().getVerifiedPayload()).isEqualTo(event.getVerifiedPayload());
    }

    @Test
    void adminSyncRollsBackReceiptAndBookingWhenAuditFails() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        PaymentResponse payment = attempt(bookingId);
        queryBody.set(signedQuery(payment.getMerchantReference(), "00", "00", "881009"));
        failAuditWrites();
        assertThatThrownBy(() -> mvc.perform(adminPost("/api/v1/admin/payments/" + payment.getId() + "/sync")))
                .hasRootCauseMessage("PAY08 simulated audit write failure");
        assertThat(events.count()).isZero();
        assertThat(payments.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(payment.getStatus());
        assertThat(bookingRepository.findById(bookingId).orElseThrow().getStatus()).isEqualTo(BookingStatus.PENDING_DEPOSIT);
        assertThat(audits.count()).isZero();
    }

    @Test
    void adminReprocessRollsBackEventAndReceiptWhenAuditFails() throws Exception {
        Long bookingId = pendingBooking(customer, 4).getId();
        PaymentResponse payment = attempt(bookingId);
        GatewayEvent event = storedEvent(payments.findById(payment.getId()).orElseThrow(),
                GatewayEventType.PAYMENT, GatewayEventProcessingStatus.RECEIVED);
        failAuditWrites();
        assertThatThrownBy(() -> mvc.perform(adminPost("/api/v1/admin/gateway-events/" + event.getId() + "/reprocess")))
                .hasRootCauseMessage("PAY08 simulated audit write failure");
        assertThat(events.findById(event.getId()).orElseThrow().getProcessingStatus()).isEqualTo(GatewayEventProcessingStatus.RECEIVED);
        assertThat(payments.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(payment.getStatus());
        assertThat(bookingRepository.findById(bookingId).orElseThrow().getStatus()).isEqualTo(BookingStatus.PENDING_DEPOSIT);
        assertThat(audits.count()).isZero();
    }

    private void failAuditWrites() {
        tx.executeWithoutResult(ignored -> doThrow(new IllegalStateException("PAY08 simulated audit write failure"))
                .when(auditService).record(any(), anyString(), anyString(), anyString(), anyString(), any(), any()));
    }

    private Account account(String email, AccountType type) {
        identities.saveAndFlush(new EmailIdentity(email, type));
        Account account = new Account();
        account.setEmail(email);
        account.setAccountType(type);
        account.setPasswordHash("$2a$10$testHashPlaceholderForPay08TestsOnly000000000000000000");
        account.setDisplayName(type.name() + " PAY08");
        account.setPhone("0908000000");
        account.setStatus(AccountStatus.ACTIVE);
        account.setEmailVerifiedAt(now.minusSeconds(3600));
        return accounts.saveAndFlush(account);
    }

    private BookingDetailResponse pendingBooking(Account owner, int hoursFromNow) {
        BookingDetailResponse created = bookings.createBooking(owner.getId(), CreateBookingRequest.builder()
                .clientRequestKey(UUID.randomUUID()).providerId(provider.getAccountId()).serviceId(service.getId())
                .startsAt(now.plus(Duration.ofHours(hoursFromNow))).recipientName("Khach PAY08")
                .recipientPhone("0912345678").addressLine("So 10 Ta Quang Buu").city("Ha Noi").build());
        return bookings.acceptBookingByProvider(provider.getAccountId(), created.getId(),
                AcceptBookingRequest.builder().version(created.getVersion()).build());
    }

    private PaymentResponse attempt(Long bookingId) {
        return customerPayments.createPaymentAttempt(customer.getId(), bookingId,
                new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()), "127.0.0.1").response();
    }

    private PaymentTransaction seedPayment(Long bookingId, PaymentKind kind, PaymentStatus status,
                                           PaymentAllocationStatus allocation, Long received, Long refundDue, RefundReason reason) {
        return tx.execute(ignored -> {
            PaymentTransaction payment = new PaymentTransaction();
            payment.setBooking(bookingRepository.findById(bookingId).orElseThrow());
            payment.setKind(kind);
            payment.setProcessor("VNPAY");
            payment.setMerchantReference("PAY08-" + UUID.randomUUID());
            payment.setClientRequestKey(UUID.randomUUID());
            payment.setExpectedAmountVnd(kind == PaymentKind.DEPOSIT ? 300_000L : 700_000L);
            payment.setStatus(status);
            payment.setAllocationStatus(allocation);
            payment.setReceivedAmountVnd(received);
            payment.setRefundDueVnd(refundDue);
            payment.setRefundReason(reason);
            payment.setCreatedAt(now.plusMillis(sequence++));
            payment.setUpdatedAt(now);
            payment.setExpiresAt(now.plusSeconds(900));
            if (status == PaymentStatus.SUCCEEDED) {
                payment.setExternalTransactionId("PAY08-EXT-" + sequence);
                payment.setSucceededAt(now);
                payment.setGatewayPaidAt(now);
            }
            return payments.saveAndFlush(payment);
        });
    }

    private Long seedRefund(PaymentTransaction payment, RefundStatus status, Long settled) {
        return tx.execute(ignored -> {
            Refund refund = new Refund();
            refund.setPaymentTransaction(entityManager.getReference(PaymentTransaction.class, payment.getId()));
            refund.setProcessor("VNPAY");
            refund.setMerchantRefundReference("PAY08-REFUND-" + UUID.randomUUID());
            refund.setExternalRefundId(status == RefundStatus.SUCCEEDED ? "PAY08-EXTERNAL-" + UUID.randomUUID() : null);
            refund.setAmountVnd(settled != null ? settled : 100_000L);
            refund.setSettledAmountVnd(settled);
            refund.setStatus(status);
            refund.setRequestedAt(now);
            refund.setSettledAt(status == RefundStatus.SUCCEEDED ? now : null);
            refund.setProcessedByAdmin(entityManager.getReference(Account.class, admin.getId()));
            refund.setCreatedAt(now.plusMillis(sequence++));
            refund.setUpdatedAt(now);
            entityManager.persist(refund);
            entityManager.flush();
            return refund.getId();
        });
    }

    private GatewayEvent storedEvent(PaymentTransaction payment, GatewayEventType type, GatewayEventProcessingStatus status) {
        Map<String, String> params = signedIpn(payment.getMerchantReference(), "00", "00", "880" + sequence++);
        GatewayEvent event = new GatewayEvent();
        event.setProcessor("VNPAY");
        event.setEventType(type);
        event.setEventKey(GatewayEventKeyBuilder.buildPaymentEventKey("IPN", payment.getMerchantReference(),
                params.get("vnp_TransactionNo"), "00", "00", 300_000L, PAY_DATE));
        event.setPaymentTransaction(type == GatewayEventType.PAYMENT ? payment : null);
        event.setMerchantReference(payment.getMerchantReference());
        event.setExternalReference(params.get("vnp_TransactionNo"));
        params.put("secret", "secret-value");
        event.setVerifiedPayload(GatewayPayloadSanitizer.sanitizeToJson(params, json));
        event.setReceivedAt(now);
        event.setProcessingStatus(status);
        event.setCreatedAt(now);
        event.setUpdatedAt(now);
        return events.saveAndFlush(event);
    }

    private String bearer(Account account) {
        return "Bearer " + tokens.issueAccess(account).getTokenValue();
    }

    private MockHttpServletRequestBuilder customerHistory(Long bookingId, Account account) {
        return get("/api/v1/customer/bookings/{id}/payments", bookingId).header(HttpHeaders.AUTHORIZATION, bearer(account));
    }

    private MockHttpServletRequestBuilder customerPaymentList(Account account) {
        return get("/api/v1/customer/payments").header(HttpHeaders.AUTHORIZATION, bearer(account));
    }

    private MockHttpServletRequestBuilder paymentOrders(Account account) {
        return get("/api/v1/customer/payments/by-booking").header(HttpHeaders.AUTHORIZATION, bearer(account));
    }

    private void setPaymentCreatedAt(Long paymentId, Instant createdAt) {
        tx.executeWithoutResult(ignored -> entityManager.createNativeQuery(
                        "UPDATE payment_transactions SET created_at = :createdAt WHERE id = :paymentId")
                .setParameter("createdAt", createdAt).setParameter("paymentId", paymentId).executeUpdate());
    }

    private MockHttpServletRequestBuilder newCustomerAttempt(Long bookingId) {
        return post("/api/v1/customer/bookings/{id}/payments", bookingId).header(HttpHeaders.AUTHORIZATION, bearer(customer))
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID())));
    }

    private MockHttpServletRequestBuilder withCsrf(MockHttpServletRequestBuilder request) throws Exception {
        MvcResult result = mvc.perform(get("/api/auth/csrf")).andExpect(status().isOk()).andReturn();
        JsonNode token = json.readTree(result.getResponse().getContentAsString());
        return request.cookie(result.getResponse().getCookie("XSRF-TOKEN"))
                .header(token.get("headerName").asText(), token.get("token").asText());
    }

    private MockHttpServletRequestBuilder adminPost(String endpoint) throws Exception {
        return withCsrf(post(endpoint)).header(HttpHeaders.AUTHORIZATION, bearer(admin));
    }

    private String reason(String text) {
        return json.writeValueAsString(Map.of("reason", text));
    }

    private JsonNode data(MvcResult result) {
        return json.readTree(result.getResponse().getContentAsByteArray()).get("data");
    }

    private JsonNode findById(JsonNode items, Long id) {
        for (int i = 0; i < items.size(); i++) {
            if (items.get(i).get("id").asLong() == id) {
                return items.get(i);
            }
        }
        throw new AssertionError("Missing response item " + id);
    }

    private List<Long> responseIds(MvcResult result) {
        List<Long> ids = new ArrayList<>();
        JsonNode items = data(result).get("items");
        for (int i = 0; i < items.size(); i++) {
            ids.add(items.get(i).get("id").asLong());
        }
        return ids;
    }

    private Map<String, String> signedIpn(String reference, String responseCode, String transactionStatus, String transactionNo) {
        Map<String, String> params = new LinkedHashMap<>();
        params.put("vnp_TmnCode", TMN);
        params.put("vnp_TxnRef", reference);
        params.put("vnp_Amount", "30000000");
        params.put("vnp_OrderInfo", "Thanh toan PAY08");
        params.put("vnp_ResponseCode", responseCode);
        params.put("vnp_TransactionStatus", transactionStatus);
        params.put("vnp_TransactionNo", transactionNo);
        params.put("vnp_BankCode", "NCB");
        params.put("vnp_CardType", "ATM");
        params.put("vnp_PayDate", PAY_DATE);
        params.put("vnp_SecureHash", VnpaySigner.signPayParams(params, SECRET));
        return params;
    }

    private ResultActions ipn(Map<String, String> params) throws Exception {
        MockHttpServletRequestBuilder request = get("/api/payments/vnpay/ipn");
        params.forEach(request::param);
        return mvc.perform(request);
    }

    private String signedQuery(String reference, String responseCode, String transactionStatus, String transactionNo) {
        Map<String, String> fields = new LinkedHashMap<>();
        fields.put("vnp_ResponseId", "PAY08RESP" + sequence++);
        fields.put("vnp_Command", "querydr");
        fields.put("vnp_ResponseCode", responseCode);
        fields.put("vnp_Message", "QueryDR PAY08");
        fields.put("vnp_TmnCode", TMN);
        fields.put("vnp_TxnRef", reference);
        fields.put("vnp_Amount", "30000000");
        fields.put("vnp_BankCode", "NCB");
        fields.put("vnp_PayDate", PAY_DATE);
        fields.put("vnp_TransactionNo", transactionNo);
        fields.put("vnp_TransactionType", "01");
        fields.put("vnp_TransactionStatus", transactionStatus);
        fields.put("vnp_OrderInfo", "Doi soat PAY08");
        fields.put("vnp_SecureHash", VnpaySigner.signQueryDrResponse15(fields, SECRET));
        return json.writeValueAsString(fields);
    }
}
