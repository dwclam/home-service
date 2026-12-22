package com.homeservice.payment;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.admin.repository.AdminDashboardRepository;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.repository.EmailIdentityRepository;
import com.homeservice.auth.service.JwtTokenService;
import com.homeservice.booking.dto.request.AcceptBookingRequest;
import com.homeservice.booking.dto.request.CancelBookingRequest;
import com.homeservice.booking.dto.request.CompleteServiceRequest;
import com.homeservice.booking.dto.request.CreateBookingRequest;
import com.homeservice.booking.dto.request.StartServiceRequest;
import com.homeservice.booking.dto.response.BookingDetailResponse;
import com.homeservice.booking.dto.response.BookingViewDetailResponse;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.enums.SettlementStatus;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.booking.repository.BookingStatusHistoryRepository;
import com.homeservice.booking.service.BookingService;
import com.homeservice.booking.service.BookingViewService;
import com.homeservice.catalog.entity.Category;
import com.homeservice.catalog.entity.ServiceOffering;
import com.homeservice.catalog.enums.ServiceStatus;
import com.homeservice.catalog.repository.CategoryRepository;
import com.homeservice.catalog.repository.ServiceOfferingRepository;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.payment.dto.request.CreatePaymentRequest;
import com.homeservice.payment.dto.response.PaymentResponse;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundReason;
import com.homeservice.payment.exception.PaymentException;
import com.homeservice.payment.gateway.vnpay.VnpaySigner;
import com.homeservice.payment.repository.GatewayEventRepository;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.service.CustomerPaymentService;
import com.homeservice.payment.service.PaymentSyncRateLimiter;
import com.homeservice.provider.entity.ProviderApplication;
import com.homeservice.provider.entity.ProviderAvailability;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.AvailabilityState;
import com.homeservice.provider.enums.ProviderApplicationStatus;
import com.homeservice.provider.repository.ProviderApplicationRepository;
import com.homeservice.provider.repository.ProviderAvailabilityRepository;
import com.homeservice.provider.repository.ProviderProfileRepository;
import com.sun.net.httpserver.HttpServer;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * End-to-end integration and security tests for PAY-06 (UC43 — 70% balance collection):
 * - Eligibility checks (COMPLETED + applied DEPOSIT prerequisite, ownership, role, account status, server-side amount).
 * - In-term and overdue (past balanceDueAt) BALANCE payment via VNPay IPN and QueryDR /sync.
 * - MD09 overdue booking block enforcement and immediate lift upon BALANCE SUCCEEDED + APPLIED.
 * - Consistency with BookingViewService and AdminDashboardRepository metrics.
 * - Exception outcomes: AMOUNT_MISMATCH, DUPLICATE, INVALID_PHASE, UNKNOWN, and idempotency conflicts.
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:nestify-pay06-balance-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=15000",
        "app.payment.enabled=true",
        "app.payment.vnpay.environment=sandbox",
        "app.payment.vnpay.tmn-code=TESTTMN6",
        "app.payment.vnpay.hash-secret=PAY06BALANCEHASHSECRETKEY0123456789ABCDEF",
        "app.payment.vnpay.pay-url=https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html",
        "app.payment.vnpay.return-url=http://localhost:8080/api/payments/vnpay/return",
        "app.payment.vnpay.frontend-result-url=http://localhost:5173/payments/result",
        "app.payment.vnpay.payment-timeout=15m",
        "app.payment.vnpay.sync-min-interval=10s",
        "app.payment.vnpay.connect-timeout=2s",
        "app.payment.vnpay.read-timeout=2s"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class BalancePaymentIntegrationTests {

    private static final String TMN_CODE = "TESTTMN6";
    private static final String HASH_SECRET = "PAY06BALANCEHASHSECRETKEY0123456789ABCDEF";
    private static final ObjectMapper STATIC_MAPPER = new ObjectMapper();

    private static HttpServer queryDrServer;
    private static final AtomicReference<String> nextQueryDrBody = new AtomicReference<>("{}");

    @BeforeAll
    static void startMockQueryDrServer() throws Exception {
        queryDrServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        queryDrServer.createContext("/querydr", exchange -> {
            exchange.getRequestBody().readAllBytes();
            byte[] respBytes = nextQueryDrBody.get().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, respBytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(respBytes);
            }
        });
        queryDrServer.start();
    }

    @AfterAll
    static void stopMockQueryDrServer() {
        if (queryDrServer != null) {
            queryDrServer.stop(0);
        }
    }

    @DynamicPropertySource
    static void registerQueryDrUrl(DynamicPropertyRegistry registry) {
        registry.add("app.payment.vnpay.query-url",
                () -> "http://127.0.0.1:" + queryDrServer.getAddress().getPort() + "/querydr");
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JwtTokenService jwtTokenService;
    @Autowired BookingService bookingService;
    @Autowired BookingViewService bookingViewService;
    @Autowired CustomerPaymentService customerPaymentService;
    @Autowired PaymentSyncRateLimiter syncRateLimiter;
    @Autowired AdminDashboardRepository adminDashboardRepository;
    @Autowired AccountRepository accountRepository;
    @Autowired EmailIdentityRepository emailIdentityRepository;
    @Autowired ProviderApplicationRepository providerApplicationRepository;
    @Autowired ProviderProfileRepository providerProfileRepository;
    @Autowired ProviderAvailabilityRepository providerAvailabilityRepository;
    @Autowired CategoryRepository categoryRepository;
    @Autowired ServiceOfferingRepository serviceOfferingRepository;
    @Autowired BookingRepository bookingRepository;
    @Autowired BookingStatusHistoryRepository historyRepository;
    @Autowired PaymentTransactionRepository paymentRepository;
    @Autowired GatewayEventRepository gatewayEventRepository;
    @Autowired PlatformTransactionManager transactionManager;

    @MockitoBean Clock clock;
    @MockitoBean JavaMailSender mailSender;

    private Instant now;
    private Account customer1;
    private Account customer2;
    private Account providerAccount;
    private ServiceOffering serviceOffering;
    private TransactionTemplate txTemplate;

    @BeforeEach
    void setUp() {
        now = Instant.parse("2026-12-06T08:00:00Z");
        when(clock.instant()).thenAnswer(inv -> now);
        when(clock.getZone()).thenReturn(ZoneOffset.UTC);

        txTemplate = new TransactionTemplate(transactionManager);
        syncRateLimiter.clear();
        nextQueryDrBody.set("{}");

        gatewayEventRepository.deleteAll();
        paymentRepository.deleteAll();
        historyRepository.deleteAll();
        bookingRepository.deleteAll();
        providerAvailabilityRepository.deleteAll();
        serviceOfferingRepository.deleteAll();
        categoryRepository.deleteAll();
        providerProfileRepository.deleteAll();
        providerApplicationRepository.deleteAll();
        accountRepository.deleteAll();
        emailIdentityRepository.deleteAll();

        customer1 = createActiveAccount("pay06-cust1@nestify.test", AccountType.CUSTOMER, "Khach Hang 1");
        customer2 = createActiveAccount("pay06-cust2@nestify.test", AccountType.CUSTOMER, "Khach Hang 2");
        providerAccount = createActiveAccount("pay06-prov@nestify.test", AccountType.PROVIDER, "Tho Dien Lanh");

        ProviderApplication app = new ProviderApplication();
        app.setEmail(providerAccount.getEmail());
        app.setApplicantName("Tho Dien Lanh");
        app.setBusinessName("Dien Lanh PAY06");
        app.setPhone("0901112222");
        app.setCity("Ha Noi");
        app.setDescription("Dich vu sua chua");
        app.setDocumentUrl("https://drive.google.com/example");
        app.setStatus(ProviderApplicationStatus.APPROVED);
        app.setEmailVerifiedAt(now.minusSeconds(3600));
        app = providerApplicationRepository.saveAndFlush(app);

        ProviderProfile profile = new ProviderProfile();
        profile.setAccount(providerAccount);
        profile.setApplication(app);
        profile.setBusinessName("Dien Lanh PAY06");
        profile.setCity("Ha Noi");
        providerProfileRepository.saveAndFlush(profile);

        ProviderAvailability slot = new ProviderAvailability();
        slot.setProvider(profile);
        slot.setStartsAt(now.minus(Duration.ofHours(1)));
        slot.setEndsAt(now.plus(Duration.ofDays(10)));
        slot.setState(AvailabilityState.AVAILABLE);
        providerAvailabilityRepository.saveAndFlush(slot);

        Category category = new Category();
        category.setName("Dien lanh");
        category.setSlug("dien-lanh-pay06");
        category.setIsActive(true);
        category = categoryRepository.saveAndFlush(category);

        ServiceOffering offering = new ServiceOffering();
        offering.setProvider(profile);
        offering.setCategory(category);
        offering.setTitle("Bao duong dieu hoa PAY06");
        offering.setDescription("Ve sinh va kiem tra");
        offering.setDurationMinutes(60);
        offering.setBasePriceVnd(1_000_000L); // deposit = 300_000, balance = 700_000
        offering.setStatus(ServiceStatus.PUBLISHED);
        serviceOffering = serviceOfferingRepository.saveAndFlush(offering);
    }

    @Test
    void customerAgendaPagesByLocalDayAndIncludesDuesOutsideTheFilter() throws Exception {
        String path = "/api/v1/customer/bookings/agenda";
        var completed = createCompletedBookingWithAppliedDeposit(customer1.getId(), now.plus(Duration.ofHours(2)));
        var later = createBookingRequest(customer1.getId(), Instant.parse("2026-12-07T07:00:00Z"));
        var earlier = createBookingRequest(customer1.getId(), Instant.parse("2026-12-06T23:00:00Z"));
        bookingService.acceptBookingByProvider(providerAccount.getId(), earlier.getId(), new AcceptBookingRequest());

        mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, bearer(customer1)).param("size", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bookings.items[0].id").value(earlier.getId()))
                .andExpect(jsonPath("$.data.bookings.totalElements").value(3))
                .andExpect(jsonPath("$.data.paymentsDue.length()").value(2));
        mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, bearer(customer1))
                        .param("view", "UPCOMING").param("keyword", "DIEN LANH").param("page", "1").param("size", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bookings.totalElements").value(2))
                .andExpect(jsonPath("$.data.bookings.items[0].id").value(later.getId()));
        mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, bearer(customer2)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bookings.totalElements").value(0))
                .andExpect(jsonPath("$.data.paymentsDue").isEmpty());

        now = completed.getBalanceDueAt().plusSeconds(1);
        mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, bearer(customer1)).param("status", "PENDING_DEPOSIT"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bookings.totalElements").value(0));
        mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, bearer(customer1)).param("view", "ENDED").param("status", "EXPIRED"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bookings.totalElements").value(2));
        mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, bearer(customer1)).param("keyword", "%"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bookings.totalElements").value(0))
                .andExpect(jsonPath("$.data.paymentsDue.length()").value(1))
                .andExpect(jsonPath("$.data.paymentsDue[0].bookingId").value(completed.getId()))
                .andExpect(jsonPath("$.data.paymentsDue[0].amountVnd").value(700000))
                .andExpect(jsonPath("$.data.paymentsDue[0].dueAt").value(completed.getBalanceDueAt().toString()));
        mvc.perform(get(path).header(HttpHeaders.AUTHORIZATION, bearer(customer1)).param("view", "DUE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bookings.totalElements").value(1))
                .andExpect(jsonPath("$.data.bookings.items[0].id").value(completed.getId()));
    }

    // =========================================================================
    // 1. Eligibility & security guards for kind = BALANCE
    // =========================================================================

    @Test
    void balanceEligibilityEnforcesCompletedStatusAppliedDepositOwnershipAndServerSideAmount() throws Exception {
        String token1 = bearer(customer1);
        String token2 = bearer(customer2);

        // 1a. PENDING_PROVIDER_CONFIRMATION -> 409 BOOKING_NOT_PAYABLE
        BookingDetailResponse pendingProvider = createBookingRequest(customer1.getId(), now.plus(Duration.ofHours(2)));
        postBalance(token1, pendingProvider.getId(), UUID.randomUUID())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_BOOKING_NOT_PAYABLE));

        // 1b. PENDING_DEPOSIT -> 409 BOOKING_NOT_PAYABLE
        bookingService.acceptBookingByProvider(
                providerAccount.getId(), pendingProvider.getId(), new AcceptBookingRequest()
        );
        postBalance(token1, pendingProvider.getId(), UUID.randomUUID())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_BOOKING_NOT_PAYABLE));

        // 1c. CONFIRMED (deposit applied, service not started) -> 409 BOOKING_NOT_PAYABLE
        UUID depositKey = UUID.randomUUID();
        PaymentResponse depositAttempt = createDepositAttempt(customer1.getId(), pendingProvider.getId(), depositKey);
        performIpn(signedIpn(depositAttempt.getMerchantReference(), "30000000", "00", "00", "14600001", "20261206150100"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));
        postBalance(token1, pendingProvider.getId(), UUID.randomUUID())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_BOOKING_NOT_PAYABLE));

        // 1d. IN_PROGRESS -> 409 BOOKING_NOT_PAYABLE
        now = pendingProvider.getStartsAt();
        bookingService.startServiceByProvider(providerAccount.getId(), pendingProvider.getId(), StartServiceRequest.builder().build());
        postBalance(bearer(customer1), pendingProvider.getId(), UUID.randomUUID())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_BOOKING_NOT_PAYABLE));

        // 1e. CANCELLED booking -> 409 BOOKING_NOT_PAYABLE
        BookingDetailResponse cancelledBooking = createBookingRequest(customer2.getId(), now.plus(Duration.ofHours(6)));
        bookingService.cancelBookingByCustomer(
                customer2.getId(), cancelledBooking.getId(), new CancelBookingRequest(cancelledBooking.getVersion(), "Doi lich")
        );
        postBalance(bearer(customer2), cancelledBooking.getId(), UUID.randomUUID())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_BOOKING_NOT_PAYABLE));

        // 1f. Complete pendingProvider -> now COMPLETED with applied deposit
        now = pendingProvider.getStartsAt().plus(Duration.ofHours(1));
        bookingService.completeServiceByProvider(providerAccount.getId(), pendingProvider.getId(), CompleteServiceRequest.builder().build());
        String freshToken1 = bearer(customer1);
        String freshToken2 = bearer(customer2);

        // 1g. Security checks on COMPLETED booking: missing Bearer+CSRF -> 403, invalid Bearer -> 401, PROVIDER -> 403, foreign customer -> 403, suspended -> 403
        mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", pendingProvider.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.BALANCE, UUID.randomUUID()))))
                .andExpect(status().isForbidden());

        mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", pendingProvider.getId())
                        .header(HttpHeaders.AUTHORIZATION, "Bearer invalid.jwt.token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.BALANCE, UUID.randomUUID()))))
                .andExpect(status().isUnauthorized());

        postBalance(bearer(providerAccount), pendingProvider.getId(), UUID.randomUUID())
                .andExpect(status().isForbidden());

        postBalance(freshToken2, pendingProvider.getId(), UUID.randomUUID())
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_PAYMENT_FORBIDDEN));

        // Suspended customer account MUST be blocked from creating BALANCE payment even with valid JWT
        customer1.setStatus(AccountStatus.SUSPENDED);
        customer1.setSuspendedAt(now);
        customer1.setSuspensionReason("Tai khoan tam khoa kiem thu");
        accountRepository.saveAndFlush(customer1);
        postBalance(freshToken1, pendingProvider.getId(), UUID.randomUUID())
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_PAYMENT_FORBIDDEN));
        customer1.setStatus(AccountStatus.ACTIVE);
        customer1.setSuspendedAt(null);
        customer1.setSuspensionReason(null);
        accountRepository.saveAndFlush(customer1);

        // Reusing DEPOSIT's clientRequestKey with kind=BALANCE -> 409 IDEMPOTENCY_KEY_CONFLICT
        postBalance(freshToken1, pendingProvider.getId(), depositKey)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_IDEMPOTENCY_KEY_CONFLICT));

        // 1h. Forged amount / returnUrl in JSON body MUST be ignored; server uses snapshot 700_000 & configured returnUrl
        UUID forgedBodyKey = UUID.randomUUID();
        String forgedPayload = """
                {
                  "kind": "BALANCE",
                  "clientRequestKey": "%s",
                  "expectedAmountVnd": 1000,
                  "amountVnd": 1000,
                  "returnUrl": "https://evil.example/steal"
                }
                """.formatted(forgedBodyKey);
        MvcResult createdRes = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", pendingProvider.getId())
                        .header(HttpHeaders.AUTHORIZATION, freshToken1)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(forgedPayload))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode data = json.readTree(createdRes.getResponse().getContentAsString()).get("data");
        assertThat(data.get("kind").asText()).isEqualTo("BALANCE");
        assertThat(data.get("expectedAmountVnd").asLong()).isEqualTo(700_000L);
        assertThat(data.get("status").asText()).isEqualTo("PENDING");
        assertThat(data.get("bookingStatus").asText()).isEqualTo("COMPLETED");
        Map<String, String> urlParams = parseQueryParams(data.get("paymentUrl").asText());
        assertThat(urlParams.get("vnp_Amount")).isEqualTo("70000000");
        assertThat(urlParams.get("vnp_ReturnUrl")).isEqualTo("http://localhost:8080/api/payments/vnpay/return");

        // 1i. COMPLETED booking WITHOUT an applied DEPOSIT (corrupted/non-applied deposit only) MUST reject BALANCE creation
        BookingDetailResponse noDepositBooking = createBookingRequest(customer2.getId(), now.plus(Duration.ofHours(10)));
        txTemplate.executeWithoutResult(status -> {
            Booking b = bookingRepository.findById(noDepositBooking.getId()).orElseThrow();
            b.setStatus(BookingStatus.COMPLETED);
            b.setCompletedAt(now);
            b.setBalanceDueAt(now.plus(Duration.ofHours(24)));
            bookingRepository.saveAndFlush(b);
        });
        postBalance(freshToken2, noDepositBooking.getId(), UUID.randomUUID())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_BOOKING_NOT_PAYABLE));
    }

    // =========================================================================
    // 2. Full in-term BALANCE lifecycle: idempotency, IPN settle, view & dashboard consistency
    // =========================================================================

    @Test
    void inTermBalancePaymentSettlesViaIpnKeepsBookingCompletedAndUpdatesViewsConsistently() throws Exception {
        BookingDetailResponse completed = createCompletedBookingWithAppliedDeposit(customer1.getId(), now.plus(Duration.ofHours(2)));
        String token1 = bearer(customer1);
        UUID balanceKey = UUID.randomUUID();

        // Before balance creation: dashboard shows 700_000 owed in term, BookingView shows depositPaid=true, balancePaid=false
        assertThat(adminDashboardRepository.sumCustomerOwedInTerm(now)).isEqualTo(700_000L);
        BookingViewDetailResponse viewBefore = bookingViewService.getForCustomer(customer1.getId(), completed.getId());
        assertThat(viewBefore.getPaymentSummary().getDepositPaid()).isTrue();
        assertThat(viewBefore.getPaymentSummary().getBalancePaid()).isFalse();
        assertThat(viewBefore.getPaymentSummary().getPaidAmountVnd()).isEqualTo(300_000L);
        assertThat(viewBefore.getPaymentSummary().getRefundDueVnd()).isEqualTo(0L);

        // 2a. Create BALANCE attempt -> 201 Created
        MvcResult createRes = postBalance(token1, completed.getId(), balanceKey)
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode created = json.readTree(createRes.getResponse().getContentAsString()).get("data");
        long balancePaymentId = created.get("id").asLong();
        String balanceRef = created.get("merchantReference").asText();
        Instant balanceExpiresAt = Instant.parse(created.get("expiresAt").asText());
        assertThat(created.get("expectedAmountVnd").asLong()).isEqualTo(700_000L);
        assertThat(created.get("paymentUrl").asText()).isNotBlank();

        // While BALANCE is PENDING: BookingView marks refundDueVnd unresolved (null) and balancePaid=false
        BookingViewDetailResponse viewPending = bookingViewService.getForCustomer(customer1.getId(), completed.getId());
        assertThat(viewPending.getPaymentSummary().getBalancePaid()).isFalse();
        assertThat(viewPending.getPaymentSummary().getRefundDueVnd()).isNull();

        // 2b. Idempotent replay with same key -> 200 OK with same id/ref/expiresAt and non-null URL
        now = now.plusSeconds(30);
        MvcResult replayRes = postBalance(token1, completed.getId(), balanceKey)
                .andExpect(status().isOk())
                .andReturn();
        JsonNode replayed = json.readTree(replayRes.getResponse().getContentAsString()).get("data");
        assertThat(replayed.get("id").asLong()).isEqualTo(balancePaymentId);
        assertThat(replayed.get("merchantReference").asText()).isEqualTo(balanceRef);
        assertThat(Instant.parse(replayed.get("expiresAt").asText())).isEqualTo(balanceExpiresAt);
        assertThat(replayed.get("paymentUrl").asText()).isNotBlank();

        // 2c. Different key while PENDING -> 409 PAYMENT_IN_PROGRESS + existingPaymentId
        postBalance(token1, completed.getId(), UUID.randomUUID())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_PAYMENT_IN_PROGRESS))
                .andExpect(jsonPath("$.existingPaymentId").value(balancePaymentId));

        // 2d. Verified VNPay IPN settles BALANCE -> SUCCEEDED + APPLIED; booking stays COMPLETED and NOT_READY for settlement
        performIpn(signedIpn(balanceRef, "70000000", "00", "00", "14600010", "20261206180200"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        mvc.perform(get("/api/v1/customer/payments/{paymentId}", balancePaymentId)
                        .header(HttpHeaders.AUTHORIZATION, token1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.kind").value("BALANCE"))
                .andExpect(jsonPath("$.data.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.data.allocationStatus").value("APPLIED"))
                .andExpect(jsonPath("$.data.receivedAmountVnd").value(700_000))
                .andExpect(jsonPath("$.data.refundDueVnd").value(0))
                .andExpect(jsonPath("$.data.refundReason").value(Matchers.nullValue()))
                .andExpect(jsonPath("$.data.bookingStatus").value("COMPLETED"));

        Booking reloadedBooking = bookingRepository.findById(completed.getId()).orElseThrow();
        assertThat(reloadedBooking.getStatus()).isEqualTo(BookingStatus.COMPLETED);
        assertThat(reloadedBooking.getSettlementStatus()).isEqualTo(SettlementStatus.DRAFT);
        assertThat(reloadedBooking.getSettledAt()).isNull();

        // BookingView & AdminDashboard now reflect 100% paid and 0 owed
        BookingViewDetailResponse viewPaid = bookingViewService.getForCustomer(customer1.getId(), completed.getId());
        assertThat(viewPaid.getPaymentSummary().getDepositPaid()).isTrue();
        assertThat(viewPaid.getPaymentSummary().getBalancePaid()).isTrue();
        assertThat(viewPaid.getPaymentSummary().getPaidAmountVnd()).isEqualTo(1_000_000L);
        assertThat(viewPaid.getPaymentSummary().getRefundDueVnd()).isEqualTo(0L);
        assertThat(adminDashboardRepository.sumCustomerOwedInTerm(now)).isEqualTo(0L);
        assertThat(adminDashboardRepository.sumCustomerOwedOverdue(now)).isEqualTo(0L);

        // 2e. Replay after SUCCEEDED returns 200 OK with paymentUrl=null; new attempt returns 409 BOOKING_NOT_PAYABLE
        MvcResult postPaidReplay = postBalance(token1, completed.getId(), balanceKey)
                .andExpect(status().isOk())
                .andReturn();
        assertThat(json.readTree(postPaidReplay.getResponse().getContentAsString()).get("data").get("paymentUrl").isNull())
                .isTrue();

        postBalance(token1, completed.getId(), UUID.randomUUID())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_BOOKING_NOT_PAYABLE));
    }

    // =========================================================================
    // 3. Overdue BALANCE (past balanceDueAt): remains payable, retries after FAILED, lifts MD09 block via QueryDR /sync
    // =========================================================================

    @Test
    void overdueBalanceAfterBalanceDueAtRemainsPayableAndLiftsMd09BlockUponAppliedSync() throws Exception {
        BookingDetailResponse completed = createCompletedBookingWithAppliedDeposit(customer1.getId(), now.plus(Duration.ofHours(2)));

        // Advance well past balanceDueAt (completedAt + 24h + 2h)
        now = completed.getBalanceDueAt().plus(Duration.ofHours(2));
        String token1 = bearer(customer1);
        Instant nextSlotStart = now.plus(Duration.ofHours(3));

        // MD09 block active: customer cannot book a new service while overdue balance is unpaid
        assertThat(bookingRepository.hasOverdueBalance(customer1.getId(), now)).isTrue();
        assertThat(adminDashboardRepository.sumCustomerOwedOverdue(now)).isEqualTo(700_000L);
        assertThatThrownBy(() -> createBookingRequest(customer1.getId(), nextSlotStart))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("70%");

        // Attempt 1 on overdue booking succeeds in creation (201 Created, expiresAt = now + 15m, NOT rejected)
        MvcResult create1 = postBalance(token1, completed.getId(), UUID.randomUUID())
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode data1 = json.readTree(create1.getResponse().getContentAsString()).get("data");
        long attempt1Id = data1.get("id").asLong();
        String attempt1Ref = data1.get("merchantReference").asText();
        assertThat(Instant.parse(data1.get("expiresAt").asText())).isEqualTo(now.plus(Duration.ofMinutes(15)));

        // Attempt 1 fails due to insufficient balance (rc=51, ts=02) -> FAILED, booking stays COMPLETED, MD09 block still active
        performIpn(signedIpn(attempt1Ref, "70000000", "51", "02", "0", "20261207200100"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        mvc.perform(get("/api/v1/customer/payments/{paymentId}", attempt1Id)
                        .header(HttpHeaders.AUTHORIZATION, token1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("FAILED"))
                .andExpect(jsonPath("$.data.bookingStatus").value("COMPLETED"))
                .andExpect(jsonPath("$.data.failureReason").value(
                        "Tài khoản không đủ số dư để thực hiện giao dịch (rc=51, ts=02)."));
        assertThat(bookingRepository.hasOverdueBalance(customer1.getId(), now)).isTrue();

        // Attempt 2 on same overdue booking -> settled via QueryDR /sync (rc=00, ts=00)
        MvcResult create2 = postBalance(token1, completed.getId(), UUID.randomUUID())
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode data2 = json.readTree(create2.getResponse().getContentAsString()).get("data");
        long attempt2Id = data2.get("id").asLong();
        String attempt2Ref = data2.get("merchantReference").asText();

        nextQueryDrBody.set(signedQueryDrJson(attempt2Ref, "00", "00", "70000000", "14600022", "20261207200500"));
        mvc.perform(post("/api/v1/customer/payments/{paymentId}/sync", attempt2Id)
                        .header(HttpHeaders.AUTHORIZATION, token1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.data.allocationStatus").value("APPLIED"))
                .andExpect(jsonPath("$.data.receivedAmountVnd").value(700_000))
                .andExpect(jsonPath("$.data.bookingStatus").value("COMPLETED"));

        // Overdue debt cleared -> MD09 block lifted immediately -> customer can book a new service!
        assertThat(bookingRepository.hasOverdueBalance(customer1.getId(), now)).isFalse();
        mvc.perform(get("/api/v1/customer/bookings/agenda").header(HttpHeaders.AUTHORIZATION, bearer(customer1))
                        .param("view", "DUE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paymentsDue").isEmpty())
                .andExpect(jsonPath("$.data.bookings.totalElements").value(0));
        assertThat(adminDashboardRepository.sumCustomerOwedOverdue(now)).isEqualTo(0L);
        BookingDetailResponse nextBooking = createBookingRequest(customer1.getId(), nextSlotStart);
        assertThat(nextBooking.getStatus()).isEqualTo(BookingStatus.PENDING_PROVIDER);
    }

    // =========================================================================
    // 4. BALANCE exception outcomes: AMOUNT_MISMATCH, DUPLICATE, INVALID_PHASE, UNKNOWN
    // =========================================================================

    @Test
    void balanceExceptionOutcomesRecordRealFundsAndNeverLoseMoneyOrBypassUnknown() throws Exception {
        // 4a. AMOUNT_MISMATCH on BALANCE -> IPN returns 04, SUCCEEDED + RETURN_REQUIRED, does NOT lift overdue block
        BookingDetailResponse bMismatch = createCompletedBookingWithAppliedDeposit(customer1.getId(), now.plus(Duration.ofHours(2)));
        now = bMismatch.getBalanceDueAt().plus(Duration.ofMinutes(30));
        String token1 = bearer(customer1);
        MvcResult mismatchCreate = postBalance(token1, bMismatch.getId(), UUID.randomUUID())
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode mismatchData = json.readTree(mismatchCreate.getResponse().getContentAsString()).get("data");
        performIpn(signedIpn(mismatchData.get("merchantReference").asText(), "65000000", "00", "00", "14600031", "20261207183500"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("04"));

        PaymentTransaction mismatchTx = paymentRepository.findById(mismatchData.get("id").asLong()).orElseThrow();
        assertThat(mismatchTx.getStatus()).isEqualTo(PaymentStatus.SUCCEEDED);
        assertThat(mismatchTx.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.RETURN_REQUIRED);
        assertThat(mismatchTx.getReceivedAmountVnd()).isEqualTo(650_000L);
        assertThat(mismatchTx.getRefundDueVnd()).isEqualTo(650_000L);
        assertThat(mismatchTx.getRefundReason()).isEqualTo(RefundReason.AMOUNT_MISMATCH);
        assertThat(bookingRepository.hasOverdueBalance(customer1.getId(), now)).isTrue();

        // 4b. DUPLICATE BALANCE: Attempt 1 FAILED -> Attempt 2 SUCCEEDED APPLIED -> delayed IPN for Attempt 1 upgrades to DUPLICATE RETURN_REQUIRED
        MvcResult dupA1 = postBalance(token1, bMismatch.getId(), UUID.randomUUID())
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode dupA1Data = json.readTree(dupA1.getResponse().getContentAsString()).get("data");
        performIpn(signedIpn(dupA1Data.get("merchantReference").asText(), "70000000", "24", "02", "0", "20261207183600"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        MvcResult dupA2 = postBalance(token1, bMismatch.getId(), UUID.randomUUID())
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode dupA2Data = json.readTree(dupA2.getResponse().getContentAsString()).get("data");
        performIpn(signedIpn(dupA2Data.get("merchantReference").asText(), "70000000", "00", "00", "14600032", "20261207183700"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        // Delayed succeeded IPN for Attempt 1 -> recorded safely as SUCCEEDED + RETURN_REQUIRED (DUPLICATE), never lost
        performIpn(signedIpn(dupA1Data.get("merchantReference").asText(), "70000000", "00", "00", "14600033", "20261207183800"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        PaymentTransaction dupTx1 = paymentRepository.findById(dupA1Data.get("id").asLong()).orElseThrow();
        PaymentTransaction dupTx2 = paymentRepository.findById(dupA2Data.get("id").asLong()).orElseThrow();
        assertThat(dupTx2.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.APPLIED);
        assertThat(dupTx1.getStatus()).isEqualTo(PaymentStatus.SUCCEEDED);
        assertThat(dupTx1.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.RETURN_REQUIRED);
        assertThat(dupTx1.getReceivedAmountVnd()).isEqualTo(700_000L);
        assertThat(dupTx1.getRefundDueVnd()).isEqualTo(700_000L);
        assertThat(dupTx1.getRefundReason()).isEqualTo(RefundReason.DUPLICATE);

        BookingViewDetailResponse viewSummary = bookingViewService.getForCustomer(customer1.getId(), bMismatch.getId());
        assertThat(viewSummary.getPaymentSummary().getBalancePaid()).isTrue();
        // Paid = 300k deposit + 650k mismatch + 700k applied balance + 700k duplicate balance = 2_350_000
        assertThat(viewSummary.getPaymentSummary().getPaidAmountVnd()).isEqualTo(2_350_000L);
        // Refund due = 650k mismatch + 700k duplicate = 1_350_000
        assertThat(viewSummary.getPaymentSummary().getRefundDueVnd()).isEqualTo(1_350_000L);

        // 4c. UNKNOWN on BALANCE blocks new BALANCE attempts (409 PAYMENT_IN_PROGRESS) and keeps allocationStatus == null
        BookingDetailResponse bUnknown = createCompletedBookingWithAppliedDeposit(customer2.getId(), now.plus(Duration.ofHours(3)));
        String token2 = bearer(customer2);
        MvcResult unkCreate = postBalance(token2, bUnknown.getId(), UUID.randomUUID())
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode unkData = json.readTree(unkCreate.getResponse().getContentAsString()).get("data");
        long unkPaymentId = unkData.get("id").asLong();

        performIpn(signedIpn(unkData.get("merchantReference").asText(), "70000000", "07", "07", "14600040", "20261208100000"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        PaymentTransaction unkTx = paymentRepository.findById(unkPaymentId).orElseThrow();
        assertThat(unkTx.getStatus()).isEqualTo(PaymentStatus.UNKNOWN);
        assertThat(unkTx.getAllocationStatus()).isNull();

        postBalance(token2, bUnknown.getId(), UUID.randomUUID())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(PaymentException.CODE_PAYMENT_IN_PROGRESS))
                .andExpect(jsonPath("$.existingPaymentId").value(unkPaymentId));

        // 4d. INVALID_PHASE: BALANCE IPN arriving when booking was moved away from COMPLETED (e.g. CANCELLED)
        //     MUST still record real collected money as SUCCEEDED + RETURN_REQUIRED (INVALID_PHASE)
        txTemplate.executeWithoutResult(status -> {
            Booking b = bookingRepository.findById(bUnknown.getId()).orElseThrow();
            b.setStatus(BookingStatus.CANCELLED);
            bookingRepository.saveAndFlush(b);
        });
        performIpn(signedIpn(unkData.get("merchantReference").asText(), "70000000", "00", "00", "14600040", "20261208100500"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        PaymentTransaction invalidPhaseTx = paymentRepository.findById(unkPaymentId).orElseThrow();
        assertThat(invalidPhaseTx.getStatus()).isEqualTo(PaymentStatus.SUCCEEDED);
        assertThat(invalidPhaseTx.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.RETURN_REQUIRED);
        assertThat(invalidPhaseTx.getReceivedAmountVnd()).isEqualTo(700_000L);
        assertThat(invalidPhaseTx.getRefundDueVnd()).isEqualTo(700_000L);
        assertThat(invalidPhaseTx.getRefundReason()).isEqualTo(RefundReason.INVALID_PHASE);
    }

    // =========================================================================
    // Helpers
    // =========================================================================

    private Account createActiveAccount(String email, AccountType type, String displayName) {
        emailIdentityRepository.saveAndFlush(new EmailIdentity(email, type));
        Account account = new Account();
        account.setEmail(email);
        account.setAccountType(type);
        account.setPasswordHash("$2a$10$testHashPlaceholderForPay06TestsOnly000000000000000000");
        account.setDisplayName(displayName);
        account.setPhone("0900000000");
        account.setStatus(AccountStatus.ACTIVE);
        account.setEmailVerifiedAt(now.minusSeconds(7200));
        return accountRepository.saveAndFlush(account);
    }

    private String bearer(Account account) {
        return "Bearer " + jwtTokenService.issueAccess(account).getTokenValue();
    }

    private BookingDetailResponse createBookingRequest(Long customerId, Instant startsAt) {
        CreateBookingRequest req = CreateBookingRequest.builder()
                .clientRequestKey(UUID.randomUUID())
                .providerId(providerAccount.getId())
                .serviceId(serviceOffering.getId())
                .startsAt(startsAt)
                .recipientName("Nguyen Van Test")
                .recipientPhone("0909998888")
                .addressLine("1 Dai Co Viet")
                .ward("Bach Khoa")
                .city("Ha Noi")
                .build();
        return bookingService.createBooking(customerId, req);
    }

    private BookingDetailResponse createCompletedBookingWithAppliedDeposit(Long customerId, Instant startsAt) throws Exception {
        BookingDetailResponse created = createBookingRequest(customerId, startsAt);
        bookingService.acceptBookingByProvider(providerAccount.getId(), created.getId(), new AcceptBookingRequest());
        PaymentResponse depositAttempt = createDepositAttempt(customerId, created.getId(), UUID.randomUUID());
        String txNo = String.valueOf(14610000L + created.getId());
        performIpn(signedIpn(depositAttempt.getMerchantReference(), "30000000", "00", "00", txNo, "20261206150500"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        now = startsAt;
        bookingService.startServiceByProvider(providerAccount.getId(), created.getId(), StartServiceRequest.builder().build());
        now = startsAt.plus(Duration.ofHours(1));
        return bookingService.completeServiceByProvider(providerAccount.getId(), created.getId(), CompleteServiceRequest.builder().build());
    }

    private PaymentResponse createDepositAttempt(Long customerId, Long bookingId, UUID key) {
        return customerPaymentService.createPaymentAttempt(
                customerId,
                bookingId,
                new CreatePaymentRequest(PaymentKind.DEPOSIT, key),
                "127.0.0.1"
        ).response();
    }

    private org.springframework.test.web.servlet.ResultActions postBalance(String bearerToken, Long bookingId, UUID key) throws Exception {
        return mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", bookingId)
                .header(HttpHeaders.AUTHORIZATION, bearerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.BALANCE, key))));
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
        params.put("vnp_TmnCode", TMN_CODE);
        params.put("vnp_TxnRef", txnRef);
        params.put("vnp_Amount", vnpAmount);
        params.put("vnp_OrderInfo", "Thanh toan don PAY06");
        params.put("vnp_ResponseCode", responseCode);
        params.put("vnp_TransactionStatus", transactionStatus);
        params.put("vnp_TransactionNo", transactionNo);
        params.put("vnp_BankCode", "NCB");
        params.put("vnp_CardType", "ATM");
        if (payDate != null) {
            params.put("vnp_PayDate", payDate);
        }
        params.put("vnp_SecureHash", VnpaySigner.signPayParams(params, HASH_SECRET));
        return params;
    }

    private org.springframework.test.web.servlet.ResultActions performIpn(Map<String, String> params) throws Exception {
        MockHttpServletRequestBuilder req = get("/api/payments/vnpay/ipn");
        params.forEach(req::param);
        return mvc.perform(req);
    }

    private static String signedQueryDrJson(
            String txnRef,
            String responseCode,
            String transactionStatus,
            String vnpAmount,
            String transactionNo,
            String payDate
    ) {
        Map<String, String> fields = new LinkedHashMap<>();
        fields.put("vnp_ResponseId", "RESP" + UUID.randomUUID().toString().replace("-", "").substring(0, 10));
        fields.put("vnp_Command", "querydr");
        fields.put("vnp_ResponseCode", responseCode);
        fields.put("vnp_Message", "Success");
        fields.put("vnp_TmnCode", TMN_CODE);
        fields.put("vnp_TxnRef", txnRef);
        fields.put("vnp_Amount", vnpAmount);
        fields.put("vnp_BankCode", "NCB");
        fields.put("vnp_PayDate", payDate);
        fields.put("vnp_TransactionNo", transactionNo);
        fields.put("vnp_TransactionType", "01");
        fields.put("vnp_TransactionStatus", transactionStatus);
        fields.put("vnp_OrderInfo", "Truy van PAY06");
        fields.put("vnp_SecureHash", VnpaySigner.signQueryDrResponse15(fields, HASH_SECRET));
        return STATIC_MAPPER.writeValueAsString(fields);
    }

    private static Map<String, String> parseQueryParams(String url) {
        String query = URI.create(url).getRawQuery();
        Map<String, String> result = new LinkedHashMap<>();
        if (query == null || query.isEmpty()) {
            return result;
        }
        for (String pair : query.split("&")) {
            int idx = pair.indexOf('=');
            if (idx > 0) {
                String key = URLDecoder.decode(pair.substring(0, idx), StandardCharsets.UTF_8);
                String val = URLDecoder.decode(pair.substring(idx + 1), StandardCharsets.UTF_8);
                result.put(key, val);
            }
        }
        return result;
    }
}
