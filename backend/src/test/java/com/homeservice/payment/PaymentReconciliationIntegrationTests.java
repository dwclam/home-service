package com.homeservice.payment;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.repository.EmailIdentityRepository;
import com.homeservice.auth.service.JwtTokenService;
import com.homeservice.booking.dto.request.AcceptBookingRequest;
import com.homeservice.booking.dto.request.CancelBookingRequest;
import com.homeservice.booking.dto.request.CreateBookingRequest;
import com.homeservice.booking.dto.response.BookingDetailResponse;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.entity.BookingStatusHistory;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.booking.repository.BookingStatusHistoryRepository;
import com.homeservice.booking.service.BookingExpirationService;
import com.homeservice.booking.service.BookingService;
import com.homeservice.catalog.entity.Category;
import com.homeservice.catalog.entity.ServiceOffering;
import com.homeservice.catalog.enums.ServiceStatus;
import com.homeservice.catalog.repository.CategoryRepository;
import com.homeservice.catalog.repository.ServiceOfferingRepository;
import com.homeservice.payment.dto.request.CreatePaymentRequest;
import com.homeservice.payment.dto.response.PaymentResponse;
import com.homeservice.payment.dto.response.VnpayIpnResponse;
import com.homeservice.payment.entity.GatewayEvent;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.enums.GatewayEventProcessingStatus;
import com.homeservice.payment.enums.GatewayEventType;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundReason;
import com.homeservice.payment.exception.PaymentException;
import com.homeservice.payment.gateway.vnpay.VnpaySigner;
import com.homeservice.payment.repository.GatewayEventRepository;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.service.CustomerPaymentService;
import com.homeservice.payment.service.CustomerPaymentSyncService;
import com.homeservice.payment.service.PaymentReconciliationService;
import com.homeservice.payment.service.PaymentSyncRateLimiter;
import com.homeservice.payment.service.VnpayCallbackService;
import com.homeservice.payment.util.GatewayEventKeyBuilder;
import com.homeservice.provider.entity.ProviderApplication;
import com.homeservice.provider.entity.ProviderAvailability;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.AvailabilityState;
import com.homeservice.provider.enums.ProviderApplicationStatus;
import com.homeservice.provider.repository.ProviderApplicationRepository;
import com.homeservice.provider.repository.ProviderAvailabilityRepository;
import com.homeservice.provider.repository.ProviderProfileRepository;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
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
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * PAY-05 verification suite (MockMvc + H2 MODE=PostgreSQL + controlled Clock + embedded local QueryDR HTTP stub):
 * - GET /api/payments/vnpay/return: safe read-only redirect, never confirms payment
 * - GET /api/payments/vnpay/ipn: raw VNPay RspCode ACK (00/01/02/04/97/99), atomic confirmation, idempotency
 * - Out-of-order / late positive evidence (FAILED -> SUCCEEDED), never downgrades SUCCEEDED, duplicate paid attempts
 * - Deposit arriving after EXPIRED / exact deadline / CANCELLED (0%, 50%, 100% refund policies)
 * - POST /api/v1/customer/payments/{paymentId}/sync: ownership, QueryDR outside lock, rate limit (429 + Retry-After),
 *   UNKNOWN blocking new attempts, read timeout (503), NOT_FOUND before vs after expiresAt
 * - Reprocessing pending RECEIVED / NEEDS_REVIEW gateway_events without mutating immutable verified_payload
 * - Concurrency: simultaneous IPN + Sync, IPN vs expiration job, IPN vs customer cancel (zero deadlock / double-confirm)
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:nestify-pay05-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=15000",
        "app.payment.enabled=true",
        "app.payment.vnpay.environment=sandbox",
        "app.payment.vnpay.tmn-code=PAY05TMN",
        "app.payment.vnpay.hash-secret=PAY05SAMPLESECRETKEY1234567890ABCDEF",
        "app.payment.vnpay.pay-url=https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html",
        "app.payment.vnpay.return-url=http://localhost:8080/api/payments/vnpay/return",
        "app.payment.vnpay.frontend-result-url=http://localhost:5173/payments/result",
        "app.payment.vnpay.connect-timeout=2s",
        "app.payment.vnpay.read-timeout=300ms",
        "app.payment.vnpay.sync-min-interval=10s"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PaymentReconciliationIntegrationTests {

    private static final String SAMPLE_TMN = "PAY05TMN";
    private static final String SAMPLE_SECRET = "PAY05SAMPLESECRETKEY1234567890ABCDEF";

    private static HttpServer mockQueryDrServer;
    private static final AtomicReference<String> nextQueryDrBody = new AtomicReference<>("{}");
    private static final AtomicInteger nextQueryDrHttpStatus = new AtomicInteger(200);
    private static final AtomicLong nextQueryDrDelayMs = new AtomicLong(0L);
    private static final AtomicInteger queryDrCallCount = new AtomicInteger(0);

    @DynamicPropertySource
    static void registerQueryDrUrl(DynamicPropertyRegistry registry) {
        ensureMockQueryDrServerStarted();
        registry.add("app.payment.vnpay.query-url",
                () -> "http://127.0.0.1:" + mockQueryDrServer.getAddress().getPort() + "/merchant_webapi/api/transaction");
    }

    private static synchronized void ensureMockQueryDrServerStarted() {
        if (mockQueryDrServer != null) {
            return;
        }
        try {
            mockQueryDrServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            mockQueryDrServer.createContext("/merchant_webapi/api/transaction", exchange -> {
                exchange.getRequestBody().readAllBytes();
                queryDrCallCount.incrementAndGet();
                long delay = nextQueryDrDelayMs.get();
                if (delay > 0) {
                    try {
                        Thread.sleep(delay);
                    } catch (InterruptedException ex) {
                        Thread.currentThread().interrupt();
                    }
                }
                byte[] respBytes = nextQueryDrBody.get().getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(nextQueryDrHttpStatus.get(), respBytes.length);
                try (OutputStream os = exchange.getResponseBody()) {
                    os.write(respBytes);
                }
            });
            mockQueryDrServer.start();
        } catch (IOException ex) {
            throw new IllegalStateException("Không thể khởi tạo mock QueryDR HTTP server cục bộ.", ex);
        }
    }

    @AfterAll
    static void stopMockQueryDrServer() {
        if (mockQueryDrServer != null) {
            mockQueryDrServer.stop(0);
            mockQueryDrServer = null;
        }
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JwtTokenService jwtTokenService;
    @Autowired BookingService bookingService;
    @Autowired BookingExpirationService bookingExpirationService;
    @Autowired CustomerPaymentService customerPaymentService;
    @Autowired CustomerPaymentSyncService customerPaymentSyncService;
    @Autowired VnpayCallbackService vnpayCallbackService;
    @Autowired PaymentReconciliationService reconciliationService;
    @Autowired PaymentSyncRateLimiter paymentSyncRateLimiter;
    @Autowired BookingRepository bookingRepository;
    @Autowired BookingStatusHistoryRepository historyRepository;
    @Autowired PaymentTransactionRepository paymentRepository;
    @Autowired GatewayEventRepository gatewayEventRepository;
    @Autowired ProviderAvailabilityRepository availabilityRepository;
    @Autowired ServiceOfferingRepository serviceRepository;
    @Autowired CategoryRepository categoryRepository;
    @Autowired ProviderProfileRepository providerProfileRepository;
    @Autowired ProviderApplicationRepository providerApplicationRepository;
    @Autowired AccountRepository accountRepository;
    @Autowired EmailIdentityRepository emailIdentityRepository;
    @Autowired PlatformTransactionManager transactionManager;

    @MockitoBean Clock clock;
    @MockitoBean JavaMailSender mailSender;

    private TransactionTemplate tx;
    private Instant now;
    private Account customer1;
    private Account customer2;
    private Account providerAccount;
    private Account adminAccount;
    private ProviderProfile provider;
    private ServiceOffering service;

    @BeforeEach
    void setUp() {
        tx = new TransactionTemplate(transactionManager);
        now = Instant.parse("2026-12-06T08:00:00Z");
        when(clock.instant()).thenAnswer(inv -> now);
        when(clock.getZone()).thenReturn(ZoneOffset.UTC);

        paymentSyncRateLimiter.clear();
        nextQueryDrBody.set("{}");
        nextQueryDrHttpStatus.set(200);
        nextQueryDrDelayMs.set(0L);
        queryDrCallCount.set(0);

        gatewayEventRepository.deleteAllInBatch();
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

        customer1 = createActiveAccount("pay05-c1@nestify.test", AccountType.CUSTOMER, "Khach 1");
        customer2 = createActiveAccount("pay05-c2@nestify.test", AccountType.CUSTOMER, "Khach 2");
        adminAccount = createActiveAccount("pay05-admin@nestify.test", AccountType.ADMIN, "Admin");
        providerAccount = createActiveAccount("pay05-provider@nestify.test", AccountType.PROVIDER, "Tho Dien");

        ProviderApplication app = new ProviderApplication();
        app.setEmail(providerAccount.getEmail());
        app.setApplicantName("Tho Dien");
        app.setPhone("0905000001");
        app.setBusinessName("Dien Lanh PAY05");
        app.setCity("Ha Noi");
        app.setDescription("Mo ta PAY05");
        app.setDocumentUrl("https://docs.nestify.test/pay05.pdf");
        app.setStatus(ProviderApplicationStatus.APPROVED);
        app.setEmailVerifiedAt(now.minusSeconds(3600));
        app.setDecidedByAdmin(adminAccount);
        app.setDecidedAt(now.minusSeconds(1800));
        app = providerApplicationRepository.saveAndFlush(app);

        ProviderProfile profile = new ProviderProfile();
        profile.setAccount(providerAccount);
        profile.setApplication(app);
        profile.setBusinessName("Dien Lanh PAY05");
        profile.setCity("Ha Noi");
        profile.setAddress("So 1 Dai Co Viet");
        profile.setIsVisible(true);
        provider = providerProfileRepository.saveAndFlush(profile);

        Category category = new Category();
        category.setName("Dien lanh PAY05");
        category.setSlug("dien-lanh-pay05");
        category.setIsActive(true);
        category = categoryRepository.saveAndFlush(category);

        ServiceOffering svc = new ServiceOffering();
        svc.setCategory(category);
        svc.setProvider(provider);
        svc.setTitle("Bao duong dieu hoa");
        svc.setDescription("Mo ta dich vu");
        svc.setBasePriceVnd(1_000_000L);
        svc.setDurationMinutes(60);
        svc.setStatus(ServiceStatus.PUBLISHED);
        service = serviceRepository.saveAndFlush(svc);

        ProviderAvailability avail = new ProviderAvailability();
        avail.setProvider(provider);
        avail.setStartsAt(now.plus(Duration.ofHours(1)));
        avail.setEndsAt(now.plus(Duration.ofDays(7)));
        avail.setState(AvailabilityState.AVAILABLE);
        availabilityRepository.saveAndFlush(avail);
    }

    // =========================================================================
    // 1. Return URL: safe redirect only, NEVER confirms payment
    // =========================================================================

    @Test
    void returnUrlRedirectsSafelyWithoutConfirmingPaymentOrMutatingBooking() throws Exception {
        BookingDetailResponse booking = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
        PaymentResponse payment = createDepositAttempt(customer1.getId(), booking.getId());

        // 1a. Properly signed Return URL -> includes paymentId, merchantReference, and non-authoritative returnStatus
        Map<String, String> signedReturn = new LinkedHashMap<>();
        signedReturn.put("vnp_TmnCode", SAMPLE_TMN);
        signedReturn.put("vnp_TxnRef", payment.getMerchantReference());
        signedReturn.put("vnp_Amount", "30000000");
        signedReturn.put("vnp_ResponseCode", "00");
        signedReturn.put("vnp_TransactionStatus", "00");
        signedReturn.put("vnp_SecureHash", VnpaySigner.signPayParams(signedReturn, SAMPLE_SECRET));

        MockHttpServletRequestBuilder signedReq = get("/api/payments/vnpay/return");
        signedReturn.forEach(signedReq::param);
        mvc.perform(signedReq)
                .andExpect(status().isFound())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.LOCATION,
                        "http://localhost:5173/payments/result?paymentId=" + payment.getId()
                                + "&merchantReference=" + payment.getMerchantReference()
                                + "&returnStatus=pending_verification"));

        // Must NEVER confirm payment or booking on browser return
        PaymentTransaction reloadedTx = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(reloadedTx.getStatus()).isEqualTo(PaymentStatus.PENDING);
        assertThat(reloadedTx.getReceivedAmountVnd()).isNull();
        assertThat(bookingRepository.findById(booking.getId()).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.PENDING_DEPOSIT);
        assertThat(gatewayEventRepository.findAll()).isEmpty();

        // 1b. Unsigned or invalid-signature Return URL -> does NOT expose paymentId and forces returnStatus=unverified
        mvc.perform(get("/api/payments/vnpay/return")
                        .param("vnp_TxnRef", payment.getMerchantReference())
                        .param("vnp_ResponseCode", "24"))
                .andExpect(status().isFound())
                .andExpect(header().string(HttpHeaders.LOCATION,
                        "http://localhost:5173/payments/result?merchantReference=" + payment.getMerchantReference()
                                + "&returnStatus=unverified"));

        mvc.perform(get("/api/payments/vnpay/return")
                        .param("vnp_TmnCode", SAMPLE_TMN)
                        .param("vnp_TxnRef", payment.getMerchantReference())
                        .param("vnp_ResponseCode", "24")
                        .param("vnp_SecureHash", "0".repeat(128)))
                .andExpect(status().isFound())
                .andExpect(header().string(HttpHeaders.LOCATION,
                        "http://localhost:5173/payments/result?merchantReference=" + payment.getMerchantReference()
                                + "&returnStatus=unverified"));

        // Hostile vnp_TxnRef cannot cause 500, leak paymentId, or cause open redirect
        MvcResult hostileRes = mvc.perform(get("/api/payments/vnpay/return")
                        .param("vnp_TxnRef", "NP bad%20&evil=1#frag")
                        .param("vnp_ResponseCode", "24"))
                .andExpect(status().isFound())
                .andReturn();
        String hostileLocation = hostileRes.getResponse().getHeader(HttpHeaders.LOCATION);
        assertThat(hostileLocation)
                .startsWith("http://localhost:5173/payments/result?")
                .contains("returnStatus=unverified")
                .doesNotContain("paymentId=")
                .doesNotContain("merchantReference=")
                .doesNotContain("evil=1");
    }

    // =========================================================================
    // 2. IPN happy path + duplicate retry returns 02 without double history
    // =========================================================================

    @Test
    void ipnHappyPathConfirmsDepositAtomicallyAndDuplicateReturns02WithoutDoubleHistory() throws Exception {
        BookingDetailResponse booking = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
        PaymentResponse payment = createDepositAttempt(customer1.getId(), booking.getId());

        now = now.plusSeconds(30);
        Map<String, String> ipn = signedIpn(payment.getMerchantReference(), "30000000", "00", "00", "14500001", "20261206150030");

        // First IPN -> 00 Confirm Success (raw JSON, NOT StandardResponse)
        MvcResult first = performIpn(ipn)
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.RspCode").value("00"))
                .andExpect(jsonPath("$.Message").value("Confirm Success"))
                .andExpect(jsonPath("$.data").doesNotExist())
                .andReturn();
        assertThat(first.getResponse().getContentAsString()).contains("\"RspCode\":\"00\"");

        PaymentTransaction txAfter = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(txAfter.getStatus()).isEqualTo(PaymentStatus.SUCCEEDED);
        assertThat(txAfter.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.APPLIED);
        assertThat(txAfter.getReceivedAmountVnd()).isEqualTo(300_000L);
        assertThat(txAfter.getRefundDueVnd()).isEqualTo(0L);
        assertThat(txAfter.getRefundReason()).isNull();
        assertThat(txAfter.getExternalTransactionId()).isEqualTo("14500001");
        assertThat(txAfter.getGatewayPaidAt()).isEqualTo(Instant.parse("2026-12-06T08:00:30Z"));
        assertThat(txAfter.getSucceededAt()).isEqualTo(now);

        Booking bookingAfter = bookingRepository.findById(booking.getId()).orElseThrow();
        assertThat(bookingAfter.getStatus()).isEqualTo(BookingStatus.CONFIRMED);
        long confirmedHistoryCount = historyRepository.findByBookingIdOrderByCreatedAtAsc(booking.getId()).stream()
                .filter(h -> h.getToStatus() == BookingStatus.CONFIRMED)
                .count();
        assertThat(confirmedHistoryCount).isEqualTo(1);

        List<GatewayEvent> events = gatewayEventRepository.findByPaymentTransactionIdOrderByReceivedAtAsc(payment.getId());
        assertThat(events).hasSize(1);
        assertThat(events.get(0).getProcessingStatus()).isEqualTo(GatewayEventProcessingStatus.APPLIED);
        assertThat(events.get(0).getProcessedAt()).isEqualTo(now);
        assertThat(events.get(0).getVerifiedPayload()).doesNotContain("vnp_SecureHash");

        // Second identical IPN -> 02 Order already confirmed, zero duplicate history/events/money
        now = now.plusSeconds(15);
        performIpn(ipn)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("02"))
                .andExpect(jsonPath("$.Message").value("Order already confirmed"));

        assertThat(gatewayEventRepository.findByPaymentTransactionIdOrderByReceivedAtAsc(payment.getId())).hasSize(1);
        assertThat(historyRepository.findByBookingIdOrderByCreatedAtAsc(booking.getId()).stream()
                .filter(h -> h.getToStatus() == BookingStatus.CONFIRMED)
                .count()).isEqualTo(1);
        assertThat(paymentRepository.sumSucceededReceivedAmountByBookingId(booking.getId())).isEqualTo(300_000L);
    }

    // =========================================================================
    // 3. Forged IPN, wrong merchant, unknown txnRef, and AMOUNT_MISMATCH
    // =========================================================================

    @Test
    void ipnRejectsForgedSignatureWrongMerchantUnknownOrderAndRecordsAmountMismatchWithFullRefund() throws Exception {
        BookingDetailResponse booking = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
        PaymentResponse payment = createDepositAttempt(customer1.getId(), booking.getId());

        // 3a. Tampered signature -> 97 Invalid Checksum, 0 events persisted
        Map<String, String> tampered = new LinkedHashMap<>(
                signedIpn(payment.getMerchantReference(), "30000000", "00", "00", "14510001", "20261206150100")
        );
        tampered.put("vnp_Amount", "10000000");
        performIpn(tampered)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("97"));
        assertThat(gatewayEventRepository.findAll()).isEmpty();
        assertThat(paymentRepository.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.PENDING);

        // 3b. Wrong vnp_TmnCode (even with valid HMAC) -> 97 Invalid Checksum, 0 events persisted
        Map<String, String> wrongMerchant = new LinkedHashMap<>();
        wrongMerchant.put("vnp_TmnCode", "WRONG_TMN");
        wrongMerchant.put("vnp_TxnRef", payment.getMerchantReference());
        wrongMerchant.put("vnp_Amount", "30000000");
        wrongMerchant.put("vnp_ResponseCode", "00");
        wrongMerchant.put("vnp_TransactionStatus", "00");
        wrongMerchant.put("vnp_TransactionNo", "14510002");
        wrongMerchant.put("vnp_SecureHash", VnpaySigner.signPayParams(wrongMerchant, SAMPLE_SECRET));
        performIpn(wrongMerchant)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("97"));
        assertThat(gatewayEventRepository.findAll()).isEmpty();

        // 3c. Unknown merchantReference with valid signature -> 01 Order not Found, event preserved as NEEDS_REVIEW
        Map<String, String> unknownRef = signedIpn("NP-UNKNOWN-999999", "30000000", "00", "00", "14510003", "20261206150105");
        performIpn(unknownRef)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("01"));
        List<GatewayEvent> orphanEvents = gatewayEventRepository.findByProcessorAndMerchantReferenceOrderByReceivedAtAsc(
                "VNPAY", "NP-UNKNOWN-999999"
        );
        assertThat(orphanEvents).hasSize(1);
        assertThat(orphanEvents.get(0).getProcessingStatus()).isEqualTo(GatewayEventProcessingStatus.NEEDS_REVIEW);
        assertThat(orphanEvents.get(0).getPaymentTransaction()).isNull();

        // 3d. Valid signed SUCCEEDED IPN with wrong amount (200,000 != 300,000) -> 04 Invalid amount,
        //     real collected money STILL recorded with RETURN_REQUIRED + AMOUNT_MISMATCH, booking NOT confirmed
        Map<String, String> wrongAmount = signedIpn(
                payment.getMerchantReference(), "20000000", "00", "00", "14510004", "20261206150110"
        );
        performIpn(wrongAmount)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("04"));

        PaymentTransaction mismatchedTx = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(mismatchedTx.getStatus()).isEqualTo(PaymentStatus.SUCCEEDED);
        assertThat(mismatchedTx.getReceivedAmountVnd()).isEqualTo(200_000L);
        assertThat(mismatchedTx.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.RETURN_REQUIRED);
        assertThat(mismatchedTx.getRefundDueVnd()).isEqualTo(200_000L);
        assertThat(mismatchedTx.getRefundReason()).isEqualTo(RefundReason.AMOUNT_MISMATCH);
        assertThat(bookingRepository.findById(booking.getId()).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.PENDING_DEPOSIT);
    }

    // =========================================================================
    // 4. Out-of-order / late positive evidence, no downgrade, duplicate paid attempts & externalId collision
    // =========================================================================

    @Test
    void outOfOrderLateEvidenceUpgradesFailedToSucceededNeverDowngradesAndHandlesDuplicatePaidAttempts() throws Exception {
        BookingDetailResponse booking = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
        PaymentResponse attempt1 = createDepositAttempt(customer1.getId(), booking.getId());

        // Attempt 1 receives FAILED IPN -> 00, unlocks creating Attempt 2
        Map<String, String> attempt1Failed = signedIpn(attempt1.getMerchantReference(), "30000000", "24", "02", "0", "20261206150100");
        performIpn(attempt1Failed)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));
        assertThat(paymentRepository.findById(attempt1.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.FAILED);

        PaymentResponse attempt2 = createDepositAttempt(customer1.getId(), booking.getId());

        // Attempt 2 succeeds -> APPLIED, Booking CONFIRMED
        Map<String, String> attempt2Paid = signedIpn(attempt2.getMerchantReference(), "30000000", "00", "00", "14600002", "20261206150200");
        performIpn(attempt2Paid)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));
        assertThat(bookingRepository.findById(booking.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.CONFIRMED);

        // Stale FAILED notification for already-SUCCEEDED Attempt 2 -> 02, NEVER downgrades SUCCEEDED
        Map<String, String> staleFailOnAttempt2 = signedIpn(attempt2.getMerchantReference(), "30000000", "24", "02", "0", "20261206150205");
        performIpn(staleFailOnAttempt2)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("02"));
        assertThat(paymentRepository.findById(attempt2.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.SUCCEEDED);

        // Late SUCCEEDED evidence for previously-FAILED Attempt 1 -> upgraded to SUCCEEDED + RETURN_REQUIRED (DUPLICATE)
        Map<String, String> latePaidOnAttempt1 = signedIpn(attempt1.getMerchantReference(), "30000000", "00", "00", "14600001", "20261206150210");
        performIpn(latePaidOnAttempt1)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        PaymentTransaction tx1 = paymentRepository.findById(attempt1.getId()).orElseThrow();
        PaymentTransaction tx2 = paymentRepository.findById(attempt2.getId()).orElseThrow();
        assertThat(tx1.getStatus()).isEqualTo(PaymentStatus.SUCCEEDED);
        assertThat(tx1.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.RETURN_REQUIRED);
        assertThat(tx1.getReceivedAmountVnd()).isEqualTo(300_000L);
        assertThat(tx1.getRefundDueVnd()).isEqualTo(300_000L);
        assertThat(tx1.getRefundReason()).isEqualTo(RefundReason.DUPLICATE);
        assertThat(tx1.getFailureReason()).isNull();

        assertThat(tx2.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.APPLIED);
        assertThat(tx2.getRefundDueVnd()).isEqualTo(0L);
        assertThat(paymentRepository.sumSucceededReceivedAmountByBookingId(booking.getId())).isEqualTo(600_000L);
        assertThat(paymentRepository.sumKnownRefundDueByBookingId(booking.getId())).isEqualTo(300_000L);
        assertThat(historyRepository.findByBookingIdOrderByCreatedAtAsc(booking.getId()).stream()
                .filter(h -> h.getToStatus() == BookingStatus.CONFIRMED)
                .count()).isEqualTo(1);

        // Cross-payment externalTransactionId collision on another booking -> 99, NEEDS_REVIEW, and moves PENDING -> UNKNOWN
        BookingDetailResponse bookingB = createPendingDepositBooking(customer2.getId(), now.plus(Duration.ofHours(8)));
        PaymentResponse attemptB = createDepositAttempt(customer2.getId(), bookingB.getId());
        Map<String, String> collidingExtId = signedIpn(
                attemptB.getMerchantReference(), "30000000", "00", "00", "14600002", "20261206150220"
        );
        performIpn(collidingExtId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("99"));
        PaymentTransaction collidedTx = paymentRepository.findById(attemptB.getId()).orElseThrow();
        assertThat(collidedTx.getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
        assertThat(collidedTx.getAllocationStatus()).isNull();
        assertThat(collidedTx.getFailureReason()).isNotBlank();
        assertThat(gatewayEventRepository.findByPaymentTransactionIdOrderByReceivedAtAsc(attemptB.getId()))
                .singleElement()
                .extracting(GatewayEvent::getProcessingStatus)
                .isEqualTo(GatewayEventProcessingStatus.NEEDS_REVIEW);
    }

    // =========================================================================
    // 5. Deposit arriving after EXPIRED / exact deadline / CANCELLED
    // =========================================================================

    @Test
    void depositArrivingAfterExpiryOrCancellationAppliesExactRefundObligationWithoutRevivingBooking() throws Exception {
        // 5a. Job expired booking before IPN arrives -> Booking stays EXPIRED, payment is RETURN_REQUIRED + LATE_AFTER_EXPIRY
        BookingDetailResponse bJobExpired = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
        PaymentResponse pJobExpired = createDepositAttempt(customer1.getId(), bJobExpired.getId());

        now = bJobExpired.getDepositDueAt().plusSeconds(5);
        bookingExpirationService.expireOverdueBookings();
        assertThat(bookingRepository.findById(bJobExpired.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.EXPIRED);

        performIpn(signedIpn(pJobExpired.getMerchantReference(), "30000000", "00", "00", "14700001", "20261206151505"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        PaymentTransaction txJobExpired = paymentRepository.findById(pJobExpired.getId()).orElseThrow();
        assertThat(txJobExpired.getStatus()).isEqualTo(PaymentStatus.SUCCEEDED);
        assertThat(txJobExpired.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.RETURN_REQUIRED);
        assertThat(txJobExpired.getReceivedAmountVnd()).isEqualTo(300_000L);
        assertThat(txJobExpired.getRefundDueVnd()).isEqualTo(300_000L);
        assertThat(txJobExpired.getRefundReason()).isEqualTo(RefundReason.LATE_AFTER_EXPIRY);
        assertThat(bookingRepository.findById(bJobExpired.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.EXPIRED);

        // 5b. IPN arrives AT exact depositDueAt (without prior job run) -> lazy EXPIRED_ON_CHECK + LATE_AFTER_EXPIRY
        BookingDetailResponse bExactDeadline = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(8)));
        PaymentResponse pExactDeadline = createDepositAttempt(customer1.getId(), bExactDeadline.getId());
        now = bExactDeadline.getDepositDueAt();

        performIpn(signedIpn(pExactDeadline.getMerchantReference(), "30000000", "00", "00", "14700002", "20261206153000"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        PaymentTransaction txExact = paymentRepository.findById(pExactDeadline.getId()).orElseThrow();
        assertThat(txExact.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.RETURN_REQUIRED);
        assertThat(txExact.getRefundDueVnd()).isEqualTo(300_000L);
        assertThat(txExact.getRefundReason()).isEqualTo(RefundReason.LATE_AFTER_EXPIRY);
        assertThat(bookingRepository.findById(bExactDeadline.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.EXPIRED);

        // 5c. Deposit arrives after CANCELLED with snapshot refundPercent = 100%, 50%, and 0%
        BookingDetailResponse bCancel100 = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(12)));
        PaymentResponse pCancel100 = createDepositAttempt(customer1.getId(), bCancel100.getId());
        bookingService.cancelBookingByCustomer(
                customer1.getId(), bCancel100.getId(),
                CancelBookingRequest.builder().version(bCancel100.getVersion()).reason("Doi ke hoach").build()
        );
        performIpn(signedIpn(pCancel100.getMerchantReference(), "30000000", "00", "00", "14700003", "20261206153100"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));
        PaymentTransaction txC100 = paymentRepository.findById(pCancel100.getId()).orElseThrow();
        assertThat(txC100.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.APPLIED);
        assertThat(txC100.getRefundDueVnd()).isEqualTo(300_000L);
        assertThat(txC100.getRefundReason()).isEqualTo(RefundReason.CANCEL_POLICY);
        assertThat(bookingRepository.findById(bCancel100.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.CANCELLED);

        BookingDetailResponse bCancel50 = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(16)));
        PaymentResponse pCancel50 = createDepositAttempt(customer1.getId(), bCancel50.getId());
        bookingService.cancelBookingByCustomer(
                customer1.getId(), bCancel50.getId(),
                CancelBookingRequest.builder().version(bCancel50.getVersion()).reason("Huy 50%").build()
        );
        tx.executeWithoutResult(status -> {
            Booking b = bookingRepository.findById(bCancel50.getId()).orElseThrow();
            b.setRefundPercent(50);
            bookingRepository.saveAndFlush(b);
        });
        performIpn(signedIpn(pCancel50.getMerchantReference(), "30000000", "00", "00", "14700004", "20261206153200"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));
        PaymentTransaction txC50 = paymentRepository.findById(pCancel50.getId()).orElseThrow();
        assertThat(txC50.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.APPLIED);
        assertThat(txC50.getRefundDueVnd()).isEqualTo(150_000L);
        assertThat(txC50.getRefundReason()).isEqualTo(RefundReason.CANCEL_POLICY);

        BookingDetailResponse bCancel0 = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(20)));
        PaymentResponse pCancel0 = createDepositAttempt(customer1.getId(), bCancel0.getId());
        bookingService.cancelBookingByCustomer(
                customer1.getId(), bCancel0.getId(),
                CancelBookingRequest.builder().version(bCancel0.getVersion()).reason("Huy 0%").build()
        );
        tx.executeWithoutResult(status -> {
            Booking b = bookingRepository.findById(bCancel0.getId()).orElseThrow();
            b.setRefundPercent(0);
            bookingRepository.saveAndFlush(b);
        });
        performIpn(signedIpn(pCancel0.getMerchantReference(), "30000000", "00", "00", "14700005", "20261206153300"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));
        PaymentTransaction txC0 = paymentRepository.findById(pCancel0.getId()).orElseThrow();
        assertThat(txC0.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.APPLIED);
        assertThat(txC0.getRefundDueVnd()).isEqualTo(0L);
        assertThat(txC0.getRefundReason()).isNull();
    }

    // =========================================================================
    // 6. /sync endpoint: auth, rate limit (429 + Retry-After), UNKNOWN, timeout (503), NOT_FOUND lifecycle
    // =========================================================================

    @Test
    void syncEndpointEnforcesAuthRateLimitUnknownBlockingTimeoutAndNotFoundBeforeAndAfterExpiry() throws Exception {
        BookingDetailResponse booking = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
        PaymentResponse payment = createDepositAttempt(customer1.getId(), booking.getId());

        // 6a. Wrong owner & non-customer roles -> 403
        for (Account unauthorized : List.of(customer2, providerAccount, adminAccount)) {
            mvc.perform(post("/api/v1/customer/payments/{paymentId}/sync", payment.getId())
                            .header(HttpHeaders.AUTHORIZATION, bearer(unauthorized)))
                    .andExpect(status().isForbidden());
        }

        // 6b. QueryDR rc=91 (NOT_FOUND) BEFORE expiresAt -> stays PENDING (must NOT allow new attempt yet)
        nextQueryDrBody.set(signedQueryDrJson(payment.getMerchantReference(), "91", null, "00", "0", null));
        mvc.perform(post("/api/v1/customer/payments/{paymentId}/sync", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1)))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.data.status").value("PENDING"))
                .andExpect(jsonPath("$.data.bookingStatus").value("PENDING_DEPOSIT"));

        // 6c. Immediate second /sync within syncMinInterval (10s) -> 429 PAYMENT_SYNC_TOO_SOON + Retry-After
        now = now.plusSeconds(3);
        MvcResult rateLimited = mvc.perform(post("/api/v1/customer/payments/{paymentId}/sync", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1)))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists(HttpHeaders.RETRY_AFTER))
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_PAYMENT_SYNC_TOO_SOON))
                .andReturn();
        assertThat(Long.parseLong(rateLimited.getResponse().getHeader(HttpHeaders.RETRY_AFTER))).isGreaterThanOrEqualTo(1L);

        // 6d. Advance past cooldown -> QueryDR ts=04 (reversal -> UNKNOWN) -> payment moves to UNKNOWN & blocks retry
        now = now.plusSeconds(10);
        nextQueryDrBody.set(signedQueryDrJson(payment.getMerchantReference(), "00", "04", "30000000", "14800001", null));
        mvc.perform(post("/api/v1/customer/payments/{paymentId}/sync", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("UNKNOWN"));

        // Customer CANNOT create a new attempt to bypass UNKNOWN
        mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_PAYMENT_IN_PROGRESS))
                .andExpect(jsonPath("$.existingPaymentId").value(payment.getId()));

        // 6e. QueryDR timeout -> 503 PAYMENT_GATEWAY_UNAVAILABLE, payment remains UNKNOWN (never fakes FAILED)
        now = now.plusSeconds(12);
        nextQueryDrDelayMs.set(550L);
        mvc.perform(post("/api/v1/customer/payments/{paymentId}/sync", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1)))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_PAYMENT_GATEWAY_UNAVAILABLE));
        assertThat(paymentRepository.findById(payment.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.UNKNOWN);

        // 6f. QueryDR recovers with SUCCEEDED (rc=00, ts=00, same vnp_TransactionNo) -> upgrades UNKNOWN -> SUCCEEDED + APPLIED & CONFIRMED
        now = now.plusSeconds(12);
        nextQueryDrDelayMs.set(0L);
        nextQueryDrBody.set(signedQueryDrJson(
                payment.getMerchantReference(), "00", "00", "30000000", "14800001", "20261206150037"
        ));
        mvc.perform(post("/api/v1/customer/payments/{paymentId}/sync", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.data.allocationStatus").value("APPLIED"))
                .andExpect(jsonPath("$.data.receivedAmountVnd").value(300_000))
                .andExpect(jsonPath("$.data.bookingStatus").value("CONFIRMED"));

        // 6g. Subsequent /sync on already-SUCCEEDED payment short-circuits without hitting QueryDR HTTP server
        int callsBeforeShortCircuit = queryDrCallCount.get();
        mvc.perform(post("/api/v1/customer/payments/{paymentId}/sync", payment.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SUCCEEDED"));
        assertThat(queryDrCallCount.get()).isEqualTo(callsBeforeShortCircuit);

        // 6h. Separate booking: QueryDR rc=91 BEFORE expiresAt stays PENDING, INSIDE 60s grace stays PENDING,
        //     and AFTER expiresAt + 60s grace concludes EXPIRED (FIX-03)
        BookingDetailResponse bNotFound = createPendingDepositBooking(customer2.getId(), now.plus(Duration.ofHours(10)));
        PaymentResponse pNotFound = createDepositAttempt(customer2.getId(), bNotFound.getId());
        nextQueryDrBody.set(signedQueryDrJson(pNotFound.getMerchantReference(), "91", null, "00", "0", null));

        mvc.perform(post("/api/v1/customer/payments/{paymentId}/sync", pNotFound.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer2)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PENDING"));

        // Inside 60s grace window (expiresAt + 15s) -> MUST still stay PENDING
        now = pNotFound.getExpiresAt().plusSeconds(15);
        mvc.perform(post("/api/v1/customer/payments/{paymentId}/sync", pNotFound.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer2)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("PENDING"));

        // Past 60s grace window (expiresAt + 65s) -> safely concludes EXPIRED
        // Payment timeout is 10m while booking deposit window is 15m, so the booking remains PENDING_DEPOSIT for retry
        now = pNotFound.getExpiresAt().plusSeconds(65);
        mvc.perform(post("/api/v1/customer/payments/{paymentId}/sync", pNotFound.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer2)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("EXPIRED"))
                .andExpect(jsonPath("$.data.bookingStatus").value("PENDING_DEPOSIT"));
    }

    // =========================================================================
    // 7. Reprocessing pending RECEIVED / NEEDS_REVIEW events without mutating verified_payload
    // =========================================================================

    @Test
    void reprocessingPendingReceivedEventsAppliesPaymentAndPreservesImmutablePayload() throws Exception {
        // 7a. Pre-existing RECEIVED event is NOT skipped when the same IPN is re-delivered
        BookingDetailResponse b1 = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
        PaymentResponse p1 = createDepositAttempt(customer1.getId(), b1.getId());

        Map<String, String> ipn1 = signedIpn(p1.getMerchantReference(), "30000000", "00", "00", "14900001", "20261206150500");
        String eventKey1 = GatewayEventKeyBuilder.buildPaymentEventKey(
                "IPN", p1.getMerchantReference(), "14900001", "00", "00", 300_000L, "20261206150500"
        );
        String originalPayload1 = "{\"vnp_Amount\":\"30000000\",\"vnp_PayDate\":\"20261206150500\","
                + "\"vnp_ResponseCode\":\"00\",\"vnp_TmnCode\":\"" + SAMPLE_TMN + "\","
                + "\"vnp_TransactionNo\":\"14900001\",\"vnp_TransactionStatus\":\"00\","
                + "\"vnp_TxnRef\":\"" + p1.getMerchantReference() + "\"}";

        Long savedEventId1 = tx.execute(status -> {
            GatewayEvent e = new GatewayEvent();
            e.setProcessor("VNPAY");
            e.setEventKey(eventKey1);
            e.setEventType(GatewayEventType.PAYMENT);
            e.setMerchantReference(p1.getMerchantReference());
            e.setExternalReference("14900001");
            e.setVerifiedPayload(originalPayload1);
            e.setReceivedAt(now);
            e.setProcessingStatus(GatewayEventProcessingStatus.RECEIVED);
            e.setCreatedAt(now);
            e.setUpdatedAt(now);
            return gatewayEventRepository.saveAndFlush(e).getId();
        });

        performIpn(ipn1)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        GatewayEvent appliedEvent1 = gatewayEventRepository.findById(savedEventId1).orElseThrow();
        assertThat(appliedEvent1.getProcessingStatus()).isEqualTo(GatewayEventProcessingStatus.APPLIED);
        assertThat(appliedEvent1.getProcessedAt()).isNotNull();
        assertThat(appliedEvent1.getPaymentTransaction().getId()).isEqualTo(p1.getId());
        assertThat(json.readTree(appliedEvent1.getVerifiedPayload())).isEqualTo(json.readTree(originalPayload1));
        assertThat(bookingRepository.findById(b1.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.CONFIRMED);

        // 7b. Direct reprocessing of a stored RECEIVED event via reprocessPendingEvent(eventId)
        BookingDetailResponse b2 = createPendingDepositBooking(customer2.getId(), now.plus(Duration.ofHours(8)));
        PaymentResponse p2 = createDepositAttempt(customer2.getId(), b2.getId());
        String eventKey2 = GatewayEventKeyBuilder.buildPaymentEventKey(
                "IPN", p2.getMerchantReference(), "14900002", "00", "00", 300_000L, "20261206150600"
        );
        String originalPayload2 = "{\"vnp_Amount\":\"30000000\",\"vnp_PayDate\":\"20261206150600\","
                + "\"vnp_ResponseCode\":\"00\",\"vnp_TmnCode\":\"" + SAMPLE_TMN + "\","
                + "\"vnp_TransactionNo\":\"14900002\",\"vnp_TransactionStatus\":\"00\","
                + "\"vnp_TxnRef\":\"" + p2.getMerchantReference() + "\"}";

        Long savedEventId2 = tx.execute(status -> {
            GatewayEvent e = new GatewayEvent();
            e.setProcessor("VNPAY");
            e.setEventKey(eventKey2);
            e.setEventType(GatewayEventType.PAYMENT);
            e.setMerchantReference(p2.getMerchantReference());
            e.setExternalReference("14900002");
            e.setVerifiedPayload(originalPayload2);
            e.setReceivedAt(now);
            e.setProcessingStatus(GatewayEventProcessingStatus.RECEIVED);
            e.setCreatedAt(now);
            e.setUpdatedAt(now);
            return gatewayEventRepository.saveAndFlush(e).getId();
        });

        PaymentReconciliationService.ReconciliationResult reprocessed =
                reconciliationService.reprocessPendingEvent(savedEventId2);
        assertThat(reprocessed.status()).isEqualTo(PaymentReconciliationService.ReconciliationResult.Status.APPLIED);
        assertThat(bookingRepository.findById(b2.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.CONFIRMED);
        GatewayEvent appliedEvent2 = gatewayEventRepository.findById(savedEventId2).orElseThrow();
        assertThat(appliedEvent2.getProcessingStatus()).isEqualTo(GatewayEventProcessingStatus.APPLIED);
        assertThat(json.readTree(appliedEvent2.getVerifiedPayload())).isEqualTo(json.readTree(originalPayload2));
    }

    // =========================================================================
    // 8. Concurrency: IPN + Sync race, IPN vs Expiration Job, IPN vs Customer Cancel
    // =========================================================================

    @Test
    void concurrentIpnSyncExpirationAndCancellationSerializeWithoutDeadlockOrDoubleConfirmation() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(6);
        try {
            // 8a. 4 concurrent IPNs + 1 concurrent /sync on the same payment -> 1 APPLIED payment, 1 CONFIRMED history
            BookingDetailResponse bRace = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
            PaymentResponse pRace = createDepositAttempt(customer1.getId(), bRace.getId());
            Map<String, String> raceIpn = signedIpn(
                    pRace.getMerchantReference(), "30000000", "00", "00", "14950001", "20261206150300"
            );
            nextQueryDrBody.set(signedQueryDrJson(
                    pRace.getMerchantReference(), "00", "00", "30000000", "14950001", "20261206150300"
            ));

            CountDownLatch ready1 = new CountDownLatch(5);
            CountDownLatch go1 = new CountDownLatch(1);
            List<String> ipnCodes = Collections.synchronizedList(new ArrayList<>());
            List<Future<?>> futures1 = new ArrayList<>();

            for (int i = 0; i < 4; i++) {
                futures1.add(pool.submit(() -> {
                    ready1.countDown();
                    try {
                        go1.await(5, TimeUnit.SECONDS);
                        VnpayIpnResponse rsp = vnpayCallbackService.handleIpn(raceIpn);
                        ipnCodes.add(rsp.getRspCode());
                    } catch (InterruptedException ex) {
                        Thread.currentThread().interrupt();
                        throw new RuntimeException(ex);
                    }
                }));
            }
            futures1.add(pool.submit(() -> {
                ready1.countDown();
                try {
                    go1.await(5, TimeUnit.SECONDS);
                    customerPaymentSyncService.syncPaymentForCustomer(customer1.getId(), pRace.getId(), "127.0.0.1");
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                    throw new RuntimeException(ex);
                }
            }));

            assertThat(ready1.await(5, TimeUnit.SECONDS)).isTrue();
            go1.countDown();
            for (Future<?> f : futures1) {
                f.get(15, TimeUnit.SECONDS);
            }

            assertThat(ipnCodes).allSatisfy(code -> assertThat(code).isIn("00", "02"));
            assertThat(bookingRepository.findById(bRace.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.CONFIRMED);
            assertThat(historyRepository.findByBookingIdOrderByCreatedAtAsc(bRace.getId()).stream()
                    .filter(h -> h.getToStatus() == BookingStatus.CONFIRMED)
                    .count()).isEqualTo(1);
            assertThat(paymentRepository.sumSucceededReceivedAmountByBookingId(bRace.getId())).isEqualTo(300_000L);

            // 8b. Concurrent IPN vs Expiration Job at exact depositDueAt -> zero deadlock, final state EXPIRED + LATE_AFTER_EXPIRY
            BookingDetailResponse bExpireRace = createPendingDepositBooking(customer2.getId(), now.plus(Duration.ofHours(8)));
            PaymentResponse pExpireRace = createDepositAttempt(customer2.getId(), bExpireRace.getId());
            Map<String, String> expireRaceIpn = signedIpn(
                    pExpireRace.getMerchantReference(), "30000000", "00", "00", "14950002", "20261206151500"
            );
            now = bExpireRace.getDepositDueAt();

            CountDownLatch ready2 = new CountDownLatch(2);
            CountDownLatch go2 = new CountDownLatch(1);
            Future<VnpayIpnResponse> ipnFuture = pool.submit(() -> {
                ready2.countDown();
                go2.await(5, TimeUnit.SECONDS);
                return vnpayCallbackService.handleIpn(expireRaceIpn);
            });
            Future<?> jobFuture = pool.submit(() -> {
                ready2.countDown();
                go2.await(5, TimeUnit.SECONDS);
                return bookingExpirationService.expireOverdueBookings();
            });
            assertThat(ready2.await(5, TimeUnit.SECONDS)).isTrue();
            go2.countDown();

            assertThat(ipnFuture.get(15, TimeUnit.SECONDS).getRspCode()).isEqualTo("00");
            jobFuture.get(15, TimeUnit.SECONDS);

            assertThat(bookingRepository.findById(bExpireRace.getId()).orElseThrow().getStatus())
                    .isEqualTo(BookingStatus.EXPIRED);
            PaymentTransaction txExpireRace = paymentRepository.findById(pExpireRace.getId()).orElseThrow();
            assertThat(txExpireRace.getStatus()).isEqualTo(PaymentStatus.SUCCEEDED);
            assertThat(txExpireRace.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.RETURN_REQUIRED);
            assertThat(txExpireRace.getRefundDueVnd()).isEqualTo(300_000L);
            assertThat(txExpireRace.getRefundReason()).isEqualTo(RefundReason.LATE_AFTER_EXPIRY);

            // 8c. Concurrent IPN vs Customer Cancel on PENDING_DEPOSIT -> zero deadlock, consistent CANCELLED + APPLIED refund
            BookingDetailResponse bCancelRace = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(12)));
            PaymentResponse pCancelRace = createDepositAttempt(customer1.getId(), bCancelRace.getId());
            Map<String, String> cancelRaceIpn = signedIpn(
                    pCancelRace.getMerchantReference(), "30000000", "00", "00", "14950003", "20261206151600"
            );

            CountDownLatch ready3 = new CountDownLatch(2);
            CountDownLatch go3 = new CountDownLatch(1);
            Future<VnpayIpnResponse> cancelIpnFuture = pool.submit(() -> {
                ready3.countDown();
                go3.await(5, TimeUnit.SECONDS);
                return vnpayCallbackService.handleIpn(cancelRaceIpn);
            });
            Future<?> cancelFuture = pool.submit(() -> {
                ready3.countDown();
                try {
                    go3.await(5, TimeUnit.SECONDS);
                    bookingService.cancelBookingByCustomer(
                            customer1.getId(), bCancelRace.getId(),
                            CancelBookingRequest.builder().version(bCancelRace.getVersion()).reason("Khach huy dong thoi").build()
                    );
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                    throw new RuntimeException(ex);
                } catch (RuntimeException ignored) {
                    // Optimistic version check may reject cancel if IPN bumped version first; re-read state below
                }
            });
            assertThat(ready3.await(5, TimeUnit.SECONDS)).isTrue();
            go3.countDown();

            assertThat(cancelIpnFuture.get(15, TimeUnit.SECONDS).getRspCode()).isEqualTo("00");
            cancelFuture.get(15, TimeUnit.SECONDS);

            Booking finalBooking = bookingRepository.findById(bCancelRace.getId()).orElseThrow();
            PaymentTransaction finalTx = paymentRepository.findById(pCancelRace.getId()).orElseThrow();
            assertThat(finalTx.getStatus()).isEqualTo(PaymentStatus.SUCCEEDED);
            assertThat(finalTx.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.APPLIED);
            assertThat(finalBooking.getStatus()).isIn(BookingStatus.CONFIRMED, BookingStatus.CANCELLED);
            if (finalBooking.getStatus() == BookingStatus.CANCELLED) {
                long expectedRefund = (300_000L * finalBooking.getRefundPercent()) / 100L;
                assertThat(finalTx.getRefundDueVnd()).isEqualTo(expectedRefund);
            } else {
                assertThat(finalTx.getRefundDueVnd()).isEqualTo(0L);
            }
        } finally {
            pool.shutdownNow();
        }
    }

    // =========================================================================
    // 9. FIX-01 & FIX-02: UNKNOWN state machine protection, late rc=07 after FAILED,
    //    and data-conflict PENDING -> UNKNOWN transitions
    // =========================================================================

    @Test
    void unknownStateMachineResistsDowngradesHandlesLateUnknownSafelyAndFlagsDataConflicts() throws Exception {
        // Scenario A: Prevent downgrading UNKNOWN on NOT_FOUND (past expiresAt + 120s) or FAILED/EXPIRED,
        //             still block new attempts, then allow verified SUCCEEDED to confirm booking.
        BookingDetailResponse bookingA = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
        PaymentResponse paymentA = createDepositAttempt(customer1.getId(), bookingA.getId());

        // Set payment expiresAt to now + 5m while booking depositDueAt remains now + 15m
        // so now = expiresAt + 120s is well past expiresAt + 60s grace while booking is still within depositDueAt.
        Instant paymentAExpiresAt = now.plusSeconds(300);
        tx.executeWithoutResult(status -> {
            PaymentTransaction p = paymentRepository.findById(paymentA.getId()).orElseThrow();
            p.setExpiresAt(paymentAExpiresAt);
            paymentRepository.saveAndFlush(p);
        });

        // Fraud-suspected IPN rc=07, ts=07 -> moves PENDING -> UNKNOWN
        performIpn(signedIpn(paymentA.getMerchantReference(), "30000000", "07", "07", "14988001", "20261206150100"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));
        PaymentTransaction txAfter07 = paymentRepository.findById(paymentA.getId()).orElseThrow();
        assertThat(txAfter07.getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
        assertThat(txAfter07.getAllocationStatus()).isNull();
        assertThat(txAfter07.getExternalTransactionId()).isEqualTo("14988001");

        // Advance well past payment expiresAt + 120s
        now = paymentAExpiresAt.plusSeconds(120);

        // A1: QueryDR rc=91 (NOT_FOUND) via /sync MUST keep UNKNOWN (NEVER downgrade to EXPIRED)
        nextQueryDrBody.set(signedQueryDrJson(paymentA.getMerchantReference(), "91", null, "00", "0", null));
        mvc.perform(post("/api/v1/customer/payments/{paymentId}/sync", paymentA.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("UNKNOWN"));
        assertThat(paymentRepository.findById(paymentA.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.UNKNOWN);

        // A2: Delayed FAILED (rc=24, ts=02) and EXPIRED (rc=11, ts=02) IPNs return 00, save NEEDS_REVIEW,
        //     keep UNKNOWN, and new payment attempts stay blocked with 409 PAYMENT_IN_PROGRESS
        performIpn(signedIpn(paymentA.getMerchantReference(), "30000000", "24", "02", "0", "20261206150700"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));
        performIpn(signedIpn(paymentA.getMerchantReference(), "30000000", "11", "02", "0", "20261206150705"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        PaymentTransaction txStillUnknown = paymentRepository.findById(paymentA.getId()).orElseThrow();
        assertThat(txStillUnknown.getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
        assertThat(txStillUnknown.getAllocationStatus()).isNull();
        long needsReviewCountA = gatewayEventRepository.findByPaymentTransactionIdOrderByReceivedAtAsc(paymentA.getId())
                .stream()
                .filter(e -> e.getProcessingStatus() == GatewayEventProcessingStatus.NEEDS_REVIEW)
                .count();
        assertThat(needsReviewCountA).isEqualTo(3);

        mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", bookingA.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_PAYMENT_IN_PROGRESS))
                .andExpect(jsonPath("$.existingPaymentId").value(paymentA.getId()));

        // A3: Final verified SUCCEEDED IPN upgrades UNKNOWN -> SUCCEEDED (APPLIED) and confirms Booking
        performIpn(signedIpn(paymentA.getMerchantReference(), "30000000", "00", "00", "14988001", "20261206150710"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));
        PaymentTransaction txConfirmedA = paymentRepository.findById(paymentA.getId()).orElseThrow();
        assertThat(txConfirmedA.getStatus()).isEqualTo(PaymentStatus.SUCCEEDED);
        assertThat(txConfirmedA.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.APPLIED);
        assertThat(txConfirmedA.getReceivedAmountVnd()).isEqualTo(300_000L);
        assertThat(bookingRepository.findById(bookingA.getId()).orElseThrow().getStatus()).isEqualTo(BookingStatus.CONFIRMED);

        // Scenario B1: Late rc=07 after FAILED when NO other open attempt exists -> upgrades FAILED -> UNKNOWN + stores externalId
        BookingDetailResponse bookingB1 = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(8)));
        PaymentResponse pB1 = createDepositAttempt(customer1.getId(), bookingB1.getId());
        performIpn(signedIpn(pB1.getMerchantReference(), "30000000", "24", "02", "0", "20261206150800"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));
        assertThat(paymentRepository.findById(pB1.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.FAILED);

        performIpn(signedIpn(pB1.getMerchantReference(), "30000000", "07", "07", "14988801", "20261206150805"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));
        PaymentTransaction txB1 = paymentRepository.findById(pB1.getId()).orElseThrow();
        assertThat(txB1.getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
        assertThat(txB1.getAllocationStatus()).isNull();
        assertThat(txB1.getExternalTransactionId()).isEqualTo("14988801");

        // Scenario B2: Late rc=07 on FAILED p1 AFTER customer already opened PENDING p2 ->
        //              must NOT violate one-open-per-(booking,kind) invariant; p1 stays FAILED with updated reason, p2 stays PENDING
        BookingDetailResponse bookingB2 = createPendingDepositBooking(customer2.getId(), now.plus(Duration.ofHours(12)));
        PaymentResponse pB2First = createDepositAttempt(customer2.getId(), bookingB2.getId());
        performIpn(signedIpn(pB2First.getMerchantReference(), "30000000", "24", "02", "0", "20261206150810"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));
        PaymentResponse pB2Second = createDepositAttempt(customer2.getId(), bookingB2.getId());
        assertThat(paymentRepository.findById(pB2Second.getId()).orElseThrow().getStatus()).isEqualTo(PaymentStatus.PENDING);

        performIpn(signedIpn(pB2First.getMerchantReference(), "30000000", "07", "07", "14988802", "20261206150815"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        PaymentTransaction txB2First = paymentRepository.findById(pB2First.getId()).orElseThrow();
        PaymentTransaction txB2Second = paymentRepository.findById(pB2Second.getId()).orElseThrow();
        assertThat(txB2First.getStatus()).isEqualTo(PaymentStatus.FAILED);
        assertThat(txB2First.getAllocationStatus()).isNull();
        assertThat(txB2First.getExternalTransactionId()).isEqualTo("14988802");
        assertThat(txB2First.getFailureReason()).contains("UNKNOWN");
        assertThat(txB2Second.getStatus()).isEqualTo(PaymentStatus.PENDING);
        assertThat(gatewayEventRepository.findByPaymentTransactionIdOrderByReceivedAtAsc(pB2First.getId()))
                .anySatisfy(e -> assertThat(e.getProcessingStatus()).isEqualTo(GatewayEventProcessingStatus.NEEDS_REVIEW));

        // Scenario C (FIX-02): Failed IPN (rc=24, ts=02) with mismatched amount on PENDING payment ->
        //                      returns 04, event NEEDS_REVIEW, payment moves PENDING -> UNKNOWN (allocationStatus == null)
        BookingDetailResponse bookingC = createPendingDepositBooking(customer2.getId(), now.plus(Duration.ofHours(16)));
        PaymentResponse pC = createDepositAttempt(customer2.getId(), bookingC.getId());
        performIpn(signedIpn(pC.getMerchantReference(), "20000000", "24", "02", "0", "20261206150820"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("04"));

        PaymentTransaction txC = paymentRepository.findById(pC.getId()).orElseThrow();
        assertThat(txC.getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
        assertThat(txC.getAllocationStatus()).isNull();
        assertThat(txC.getFailureReason()).contains("không khớp");
        assertThat(gatewayEventRepository.findByPaymentTransactionIdOrderByReceivedAtAsc(pC.getId()))
                .singleElement()
                .extracting(GatewayEvent::getProcessingStatus)
                .isEqualTo(GatewayEventProcessingStatus.NEEDS_REVIEW);
    }

    @Test
    void cardFailureIpnsRecordSpecificVietnameseFailureReasonsAndAllowRetryWhileBookingOpen() throws Exception {
        BookingDetailResponse booking = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(20)));

        // Attempt 1: Insufficient balance (rc=51, ts=02) -> FAILED with Vietnamese message, booking remains PENDING_DEPOSIT
        PaymentResponse attempt1 = createDepositAttempt(customer1.getId(), booking.getId());
        performIpn(signedIpn(attempt1.getMerchantReference(), "30000000", "51", "02", "0", "20261206150901"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        mvc.perform(get("/api/v1/customer/payments/{paymentId}", attempt1.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("FAILED"))
                .andExpect(jsonPath("$.data.bookingStatus").value("PENDING_DEPOSIT"))
                .andExpect(jsonPath("$.data.receivedAmountVnd").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.data.failureReason").value(
                        "Tài khoản không đủ số dư để thực hiện giao dịch (rc=51, ts=02)."));

        // Attempt 2: Locked card (rc=12, ts=02) -> FAILED with Vietnamese message, still allows retry
        PaymentResponse attempt2 = createDepositAttempt(customer1.getId(), booking.getId());
        performIpn(signedIpn(attempt2.getMerchantReference(), "30000000", "12", "02", "0", "20261206150915"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        mvc.perform(get("/api/v1/customer/payments/{paymentId}", attempt2.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("FAILED"))
                .andExpect(jsonPath("$.data.bookingStatus").value("PENDING_DEPOSIT"))
                .andExpect(jsonPath("$.data.failureReason").value(
                        "Thẻ/Tài khoản của khách hàng đang bị khóa (rc=12, ts=02)."));

        // Attempt 3: Valid card succeeds -> SUCCEEDED + APPLIED + booking CONFIRMED
        PaymentResponse attempt3 = createDepositAttempt(customer1.getId(), booking.getId());
        performIpn(signedIpn(attempt3.getMerchantReference(), "30000000", "00", "00", "14990003", "20261206150930"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        mvc.perform(get("/api/v1/customer/payments/{paymentId}", attempt3.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.data.allocationStatus").value("APPLIED"))
                .andExpect(jsonPath("$.data.bookingStatus").value("CONFIRMED"))
                .andExpect(jsonPath("$.data.failureReason").value(org.hamcrest.Matchers.nullValue()));
    }

    // =========================================================================
    // Helpers
    // =========================================================================

    private Account createActiveAccount(String email, AccountType type, String displayName) {
        emailIdentityRepository.saveAndFlush(new EmailIdentity(email, type));
        Account account = new Account();
        account.setEmail(email);
        account.setAccountType(type);
        account.setPasswordHash("$2a$10$testHashPlaceholderForPay05TestsOnly000000000000000000");
        account.setDisplayName(displayName);
        account.setPhone("0900000000");
        account.setStatus(AccountStatus.ACTIVE);
        account.setEmailVerifiedAt(now.minusSeconds(7200));
        return accountRepository.saveAndFlush(account);
    }

    private String bearer(Account account) {
        return "Bearer " + jwtTokenService.issueAccess(account).getTokenValue();
    }

    private BookingDetailResponse createPendingDepositBooking(Long customerId, Instant startsAt) {
        CreateBookingRequest req = CreateBookingRequest.builder()
                .clientRequestKey(UUID.randomUUID())
                .providerId(provider.getAccountId())
                .serviceId(service.getId())
                .startsAt(startsAt)
                .recipientName("Khach PAY05")
                .recipientPhone("0912345678")
                .addressLine("So 10 Ta Quang Buu")
                .city("Ha Noi")
                .build();
        BookingDetailResponse created = bookingService.createBooking(customerId, req);
        return bookingService.acceptBookingByProvider(
                provider.getAccountId(),
                created.getId(),
                AcceptBookingRequest.builder().version(created.getVersion()).build()
        );
    }

    private PaymentResponse createDepositAttempt(Long customerId, Long bookingId) {
        return customerPaymentService.createPaymentAttempt(
                customerId,
                bookingId,
                new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()),
                "127.0.0.1"
        ).response();
    }

    private Map<String, String> signedIpn(
            String txnRef,
            String vnpAmount,
            String responseCode,
            String transactionStatus,
            String transactionNo,
            String payDate
    ) {
        Map<String, String> params = new LinkedHashMap<>();
        params.put("vnp_TmnCode", SAMPLE_TMN);
        params.put("vnp_Amount", vnpAmount);
        params.put("vnp_BankCode", "NCB");
        params.put("vnp_CardType", "ATM");
        params.put("vnp_OrderInfo", "Thanh toan coc don");
        if (payDate != null) {
            params.put("vnp_PayDate", payDate);
        }
        params.put("vnp_ResponseCode", responseCode);
        params.put("vnp_TransactionNo", transactionNo);
        params.put("vnp_TransactionStatus", transactionStatus);
        params.put("vnp_TxnRef", txnRef);
        params.put("vnp_SecureHash", VnpaySigner.signPayParams(params, SAMPLE_SECRET));
        return params;
    }

    private String signedQueryDrJson(
            String txnRef,
            String responseCode,
            String transactionStatus,
            String vnpAmount,
            String transactionNo,
            String payDate
    ) {
        Map<String, String> fields = new LinkedHashMap<>();
        fields.put("vnp_ResponseId", "RESP-" + UUID.randomUUID().toString().substring(0, 8));
        fields.put("vnp_Command", "querydr");
        fields.put("vnp_ResponseCode", responseCode);
        fields.put("vnp_Message", "QueryDR");
        fields.put("vnp_TmnCode", SAMPLE_TMN);
        fields.put("vnp_TxnRef", txnRef);
        if (vnpAmount != null) {
            fields.put("vnp_Amount", vnpAmount);
        }
        fields.put("vnp_BankCode", "NCB");
        if (payDate != null) {
            fields.put("vnp_PayDate", payDate);
        }
        if (transactionNo != null) {
            fields.put("vnp_TransactionNo", transactionNo);
        }
        fields.put("vnp_TransactionType", "01");
        if (transactionStatus != null) {
            fields.put("vnp_TransactionStatus", transactionStatus);
        }
        fields.put("vnp_OrderInfo", "Truy van giao dich");
        fields.put("vnp_SecureHash", VnpaySigner.signQueryDrResponse15(fields, SAMPLE_SECRET));
        return json.writeValueAsString(fields);
    }

    private ResultActions performIpn(Map<String, String> params) throws Exception {
        MockHttpServletRequestBuilder req = get("/api/payments/vnpay/ipn");
        for (Map.Entry<String, String> entry : params.entrySet()) {
            req.param(entry.getKey(), entry.getValue());
        }
        return mvc.perform(req);
    }
}
