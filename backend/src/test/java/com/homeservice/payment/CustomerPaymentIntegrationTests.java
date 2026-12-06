package com.homeservice.payment;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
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
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundReason;
import com.homeservice.payment.exception.PaymentException;
import com.homeservice.payment.gateway.vnpay.VnpaySigner;
import com.homeservice.payment.gateway.vnpay.VnpayTimeUtil;
import com.homeservice.payment.repository.GatewayEventRepository;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.service.CustomerPaymentService;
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
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.URLDecoder;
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
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.mockito.Mockito.when;

/**
 * PAY-04 verification suite (MockMvc + H2 MODE=PostgreSQL + controlled Clock):
 * - POST /api/v1/customer/bookings/{bookingId}/payments (201 new, 200 idempotent replay, 409 conflicts)
 * - GET /api/v1/customer/payments/{paymentId} (read-only verified fields, strict ownership, no secret leakage)
 * - Role/ownership/suspended-account authorization checks
 * - Pre-accept deposit rejection, exact deadline lazy expiration, forged amount/returnUrl immunity
 * - Concurrent same-key and different-key deposit creation races
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:nestify-pay04-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=15000",
        "app.payment.enabled=true",
        "app.payment.vnpay.environment=sandbox",
        "app.payment.vnpay.tmn-code=PAY04TMN",
        "app.payment.vnpay.hash-secret=PAY04SAMPLESECRETKEY1234567890ABCDEF",
        "app.payment.vnpay.pay-url=https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html",
        "app.payment.vnpay.query-url=https://sandbox.vnpaytest.vn/merchant_webapi/api/transaction",
        "app.payment.vnpay.return-url=http://localhost:8080/api/payments/vnpay/return",
        "app.payment.vnpay.frontend-result-url=http://localhost:5173/payments/result"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CustomerPaymentIntegrationTests {

    private static final String SAMPLE_SECRET = "PAY04SAMPLESECRETKEY1234567890ABCDEF";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JwtTokenService jwtTokenService;
    @Autowired BookingService bookingService;
    @Autowired CustomerPaymentService customerPaymentService;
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
        now = Instant.parse("2026-12-05T08:00:00Z");
        when(clock.instant()).thenAnswer(inv -> now);
        when(clock.getZone()).thenReturn(ZoneOffset.UTC);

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

        customer1 = createActiveAccount("pay04-c1@nestify.test", AccountType.CUSTOMER, "Khach 1");
        customer2 = createActiveAccount("pay04-c2@nestify.test", AccountType.CUSTOMER, "Khach 2");
        adminAccount = createActiveAccount("pay04-admin@nestify.test", AccountType.ADMIN, "Admin");
        providerAccount = createActiveAccount("pay04-provider@nestify.test", AccountType.PROVIDER, "Tho Dien");

        ProviderApplication app = new ProviderApplication();
        app.setEmail(providerAccount.getEmail());
        app.setApplicantName("Tho Dien");
        app.setPhone("0904000001");
        app.setBusinessName("Dien Lanh PAY04");
        app.setCity("Ha Noi");
        app.setDescription("Mo ta PAY04");
        app.setDocumentUrl("https://docs.nestify.test/pay04.pdf");
        app.setStatus(ProviderApplicationStatus.APPROVED);
        app.setEmailVerifiedAt(now.minusSeconds(3600));
        app.setDecidedByAdmin(adminAccount);
        app.setDecidedAt(now.minusSeconds(1800));
        app = providerApplicationRepository.saveAndFlush(app);

        ProviderProfile profile = new ProviderProfile();
        profile.setAccount(providerAccount);
        profile.setApplication(app);
        profile.setBusinessName("Dien Lanh PAY04");
        profile.setCity("Ha Noi");
        profile.setAddress("So 1 Dai Co Viet");
        profile.setIsVisible(true);
        provider = providerProfileRepository.saveAndFlush(profile);

        Category category = new Category();
        category.setName("Dien lanh");
        category.setSlug("dien-lanh-pay04");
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
        avail.setEndsAt(now.plus(Duration.ofDays(5)));
        avail.setState(AvailabilityState.AVAILABLE);
        availabilityRepository.saveAndFlush(avail);
    }

    // =========================================================================
    // 1. Happy path create (201), idempotent replay (200), fixed expiry & no auto-confirm
    // =========================================================================

    @Test
    void createDepositReturns201SignedUrlReplays200WithoutExtendingExpiryAndNeverConfirmsBooking() throws Exception {
        BookingDetailResponse booking = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
        Instant originalDepositDueAt = booking.getDepositDueAt();
        String token = bearer(customer1);
        UUID key1 = UUID.randomUUID();

        // Advance clock by 2 minutes + sub-second nanos to verify whole-second truncation (A2)
        now = now.plus(Duration.ofMinutes(2)).plusNanos(999_999_700L);

        // First POST -> 201 Created
        MvcResult firstRes = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, key1))))
                .andExpect(status().isCreated())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andReturn();

        JsonNode data1 = json.readTree(firstRes.getResponse().getContentAsString()).get("data");
        long paymentId = data1.get("id").asLong();
        String merchantRef = data1.get("merchantReference").asText();
        String paymentUrl1 = data1.get("paymentUrl").asText();
        Instant expiresAt1 = Instant.parse(data1.get("expiresAt").asText());
        Instant createdAt1 = Instant.parse(data1.get("createdAt").asText());
        Instant updatedAt1 = Instant.parse(data1.get("updatedAt").asText());

        assertThat(data1.get("bookingId").asLong()).isEqualTo(booking.getId());
        assertThat(data1.get("bookingStatus").asText()).isEqualTo("PENDING_DEPOSIT");
        assertThat(data1.get("kind").asText()).isEqualTo("DEPOSIT");
        assertThat(data1.get("processor").asText()).isEqualTo("VNPAY");
        assertThat(data1.get("environment").asText()).isEqualTo("sandbox");
        assertThat(data1.get("expectedAmountVnd").asLong()).isEqualTo(300_000L);
        assertThat(data1.get("receivedAmountVnd").isNull()).isTrue();
        assertThat(data1.get("status").asText()).isEqualTo("PENDING");
        assertThat(data1.get("refundDueVnd").isNull()).isTrue();
        assertThat(createdAt1).isEqualTo(VnpayTimeUtil.truncateToSeconds(now));
        assertThat(updatedAt1).isEqualTo(createdAt1);
        assertThat(createdAt1.getNano()).isEqualTo(0);
        assertThat(expiresAt1.getNano()).isEqualTo(0);
        assertThat(expiresAt1).isBeforeOrEqualTo(originalDepositDueAt);

        // Verify signed VNPay URL parameters and signature
        Map<String, String> urlParams = parseQueryParams(paymentUrl1);
        assertThat(urlParams.get("vnp_TxnRef")).isEqualTo(merchantRef);
        assertThat(urlParams.get("vnp_Amount")).isEqualTo("30000000");
        assertThat(urlParams.get("vnp_ReturnUrl")).isEqualTo("http://localhost:8080/api/payments/vnpay/return");
        assertThat(VnpaySigner.verifyPayParams(urlParams, SAMPLE_SECRET)).isTrue();

        // Booking MUST remain PENDING_DEPOSIT (creating URL NEVER confirms booking)
        Booking bookingAfterCreate = bookingRepository.findById(booking.getId()).orElseThrow();
        assertThat(bookingAfterCreate.getStatus()).isEqualTo(BookingStatus.PENDING_DEPOSIT);
        assertThat(bookingAfterCreate.getDepositDueAt()).isEqualTo(originalDepositDueAt);

        // Replay SAME clientRequestKey 3 minutes later -> 200 OK with same attempt & fixed expiry
        now = now.plus(Duration.ofMinutes(3));
        MvcResult replayRes = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, key1))))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode data2 = json.readTree(replayRes.getResponse().getContentAsString()).get("data");
        assertThat(data2.get("id").asLong()).isEqualTo(paymentId);
        assertThat(data2.get("merchantReference").asText()).isEqualTo(merchantRef);
        assertThat(Instant.parse(data2.get("expiresAt").asText())).isEqualTo(expiresAt1);
        assertThat(data2.get("paymentUrl").asText()).isNotBlank();
        assertThat(bookingRepository.findById(booking.getId()).orElseThrow().getDepositDueAt())
                .isEqualTo(originalDepositDueAt);

        // Same clientRequestKey with DIFFERENT kind -> 409 IDEMPOTENCY_KEY_CONFLICT
        MvcResult conflictKindRes = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.BALANCE, key1))))
                .andExpect(status().isConflict())
                .andReturn();
        assertThat(json.readTree(conflictKindRes.getResponse().getContentAsString()).get("code").asText())
                .isEqualTo(PaymentException.CODE_IDEMPOTENCY_KEY_CONFLICT);

        // Different clientRequestKey while PENDING attempt exists -> 409 PAYMENT_IN_PROGRESS + existingPaymentId
        MvcResult inProgressRes = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                .andExpect(status().isConflict())
                .andReturn();
        JsonNode inProgressErr = json.readTree(inProgressRes.getResponse().getContentAsString());
        assertThat(inProgressErr.get("code").asText()).isEqualTo(PaymentException.CODE_PAYMENT_IN_PROGRESS);
        assertThat(inProgressErr.get("existingPaymentId").asLong()).isEqualTo(paymentId);
        assertThat(paymentRepository.findByBookingId(booking.getId())).hasSize(1);
    }

    // =========================================================================
    // 2. Replay on expired/failed/unknown attempts & read-only GET behavior
    // =========================================================================

    @Test
    void expiredOrConcludedAttemptsReturnNullUrlAndGetNeverMutatesOrFabricatesMoney() throws Exception {
        BookingDetailResponse booking = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
        String token = bearer(customer1);
        UUID key1 = UUID.randomUUID();

        // Create attempt 1
        MvcResult create1 = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, key1))))
                .andExpect(status().isCreated())
                .andReturn();
        long paymentId1 = json.readTree(create1.getResponse().getContentAsString()).get("data").get("id").asLong();

        // Mark attempt 1 as UNKNOWN -> replay returns 200 with paymentUrl=null; different key returns 409 PAYMENT_IN_PROGRESS
        tx.executeWithoutResult(status -> {
            PaymentTransaction p = paymentRepository.findById(paymentId1).orElseThrow();
            p.setStatus(PaymentStatus.UNKNOWN);
            paymentRepository.saveAndFlush(p);
        });
        MvcResult replayUnknown = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, key1))))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode unknownData = json.readTree(replayUnknown.getResponse().getContentAsString()).get("data");
        assertThat(unknownData.get("status").asText()).isEqualTo("UNKNOWN");
        assertThat(unknownData.get("paymentUrl").isNull()).isTrue();

        MvcResult blockedByUnknown = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                .andExpect(status().isConflict())
                .andReturn();
        assertThat(json.readTree(blockedByUnknown.getResponse().getContentAsString()).get("existingPaymentId").asLong())
                .isEqualTo(paymentId1);

        // Once attempt 1 is confirmed FAILED (non-paid), replay still returns paymentUrl=null, and a NEW key creates attempt 2
        tx.executeWithoutResult(status -> {
            PaymentTransaction p = paymentRepository.findById(paymentId1).orElseThrow();
            p.setStatus(PaymentStatus.FAILED);
            p.setFailureReason("Khach huy tai cong VNPay");
            paymentRepository.saveAndFlush(p);
        });
        MvcResult replayFailed = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, key1))))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(json.readTree(replayFailed.getResponse().getContentAsString()).get("data").get("paymentUrl").isNull()).isTrue();

        UUID key2 = UUID.randomUUID();
        MvcResult create2 = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, key2))))
                .andExpect(status().isCreated())
                .andReturn();
        long paymentId2 = json.readTree(create2.getResponse().getContentAsString()).get("data").get("id").asLong();
        assertThat(paymentId2).isNotEqualTo(paymentId1);

        // Advance clock PAST depositDueAt (re-issue access JWT since test access-ttl is 15m) ->
        // GET MUST NOT flip paymentId2 from PENDING to FAILED or fabricate receivedAmountVnd
        now = booking.getDepositDueAt().plusSeconds(10);
        String refreshedToken = bearer(customer1);
        MvcResult getAfterExpiry = mvc.perform(get("/api/v1/customer/payments/{paymentId}", paymentId2)
                        .header(HttpHeaders.AUTHORIZATION, refreshedToken))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andReturn();
        JsonNode detailData = json.readTree(getAfterExpiry.getResponse().getContentAsString()).get("data");
        assertThat(detailData.get("id").asLong()).isEqualTo(paymentId2);
        assertThat(detailData.get("expectedAmountVnd").asLong()).isEqualTo(300_000L);
        assertThat(detailData.get("receivedAmountVnd").isNull()).isTrue();
        assertThat(detailData.get("status").asText()).isEqualTo("PENDING");
        assertThat(detailData.has("paymentUrl")).isFalse();
        assertThat(detailData.has("clientRequestKey")).isFalse();

        // Replay key2 after deadline -> 200 OK with paymentUrl=null, booking lazily EXPIRED, payment still PENDING (unconfirmed)
        MvcResult replayExpired = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, refreshedToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, key2))))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode expiredData = json.readTree(replayExpired.getResponse().getContentAsString()).get("data");
        assertThat(expiredData.get("paymentUrl").isNull()).isTrue();
        assertThat(expiredData.get("status").asText()).isEqualTo("PENDING");
        assertThat(expiredData.get("bookingStatus").asText()).isEqualTo("EXPIRED");

        // Verified SUCCEEDED payment detail accurately reports receivedAmountVnd and refundDueVnd
        tx.executeWithoutResult(status -> {
            PaymentTransaction p = paymentRepository.findById(paymentId2).orElseThrow();
            p.setStatus(PaymentStatus.SUCCEEDED);
            p.setReceivedAmountVnd(300_000L);
            p.setSucceededAt(now);
            p.setAllocationStatus(PaymentAllocationStatus.RETURN_REQUIRED);
            p.setRefundDueVnd(300_000L);
            p.setRefundReason(RefundReason.LATE_AFTER_EXPIRY);
            paymentRepository.saveAndFlush(p);
        });
        MvcResult getSucceeded = mvc.perform(get("/api/v1/customer/payments/{paymentId}", paymentId2)
                        .header(HttpHeaders.AUTHORIZATION, refreshedToken))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode succeededData = json.readTree(getSucceeded.getResponse().getContentAsString()).get("data");
        assertThat(succeededData.get("receivedAmountVnd").asLong()).isEqualTo(300_000L);
        assertThat(succeededData.get("allocationStatus").asText()).isEqualTo("RETURN_REQUIRED");
        assertThat(succeededData.get("refundDueVnd").asLong()).isEqualTo(300_000L);
        assertThat(succeededData.get("refundReason").asText()).isEqualTo("LATE_AFTER_EXPIRY");
    }

    // =========================================================================
    // 3. Authorization (wrong owner, wrong role, suspended account) & forged payload
    // =========================================================================

    @Test
    void authorizationRejectsWrongOwnerWrongRoleAndSuspendedCustomerAndIgnoresForgedAmount() throws Exception {
        BookingDetailResponse booking = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
        UUID validKey = UUID.randomUUID();

        // Forged amount & forged returnUrl in raw JSON body are ignored; server uses booking snapshot (300,000 VND)
        String forgedJson = """
                {
                  "kind": "DEPOSIT",
                  "clientRequestKey": "%s",
                  "amount": 1000,
                  "expectedAmountVnd": 1000,
                  "vnp_Amount": 100000,
                  "returnUrl": "https://evil.example/hijack"
                }
                """.formatted(validKey);
        MvcResult forgedRes = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(forgedJson))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode forgedData = json.readTree(forgedRes.getResponse().getContentAsString()).get("data");
        long paymentId = forgedData.get("id").asLong();
        assertThat(forgedData.get("expectedAmountVnd").asLong()).isEqualTo(300_000L);
        Map<String, String> params = parseQueryParams(forgedData.get("paymentUrl").asText());
        assertThat(params.get("vnp_Amount")).isEqualTo("30000000");
        assertThat(params.get("vnp_ReturnUrl")).isEqualTo("http://localhost:8080/api/payments/vnpay/return");

        // Another customer -> 403 on both POST and GET
        mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer2))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/customer/payments/{paymentId}", paymentId)
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer2)))
                .andExpect(status().isForbidden());

        // PROVIDER & ADMIN roles -> 403 on both POST and GET
        for (Account nonCustomer : List.of(providerAccount, adminAccount)) {
            mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                            .header(HttpHeaders.AUTHORIZATION, bearer(nonCustomer))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                    .andExpect(status().isForbidden());
            mvc.perform(get("/api/v1/customer/payments/{paymentId}", paymentId)
                            .header(HttpHeaders.AUTHORIZATION, bearer(nonCustomer)))
                    .andExpect(status().isForbidden());
        }

        // Unauthenticated GET -> 401
        mvc.perform(get("/api/v1/customer/payments/{paymentId}", paymentId))
                .andExpect(status().isUnauthorized());

        // Non-existent paymentId -> 404
        mvc.perform(get("/api/v1/customer/payments/{paymentId}", 999999L)
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1)))
                .andExpect(status().isNotFound());

        // Suspended customer with still-valid JWT -> 403 on both POST and GET
        String unexpiredCustomerToken = bearer(customer1);
        tx.executeWithoutResult(status -> {
            Account acc = accountRepository.findById(customer1.getId()).orElseThrow();
            acc.setStatus(AccountStatus.SUSPENDED);
            acc.setSuspendedAt(now);
            acc.setSuspensionReason("Vi pham chinh sach");
            accountRepository.saveAndFlush(acc);
        });
        mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, unexpiredCustomerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/customer/payments/{paymentId}", paymentId)
                        .header(HttpHeaders.AUTHORIZATION, unexpiredCustomerToken))
                .andExpect(status().isForbidden());
    }

    // =========================================================================
    // 4. Phase eligibility, exact deadline lazy expiration & validation
    // =========================================================================

    @Test
    void rejectsDepositBeforeProviderAcceptsAndLazilyExpiresAtExactDeadline() throws Exception {
        String token = bearer(customer1);

        // Deposit before provider accepts (PENDING_PROVIDER) -> 409 BOOKING_NOT_PAYABLE
        BookingDetailResponse pendingProvider = createBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
        MvcResult earlyRes = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", pendingProvider.getId())
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                .andExpect(status().isConflict())
                .andReturn();
        assertThat(json.readTree(earlyRes.getResponse().getContentAsString()).get("code").asText())
                .isEqualTo(PaymentException.CODE_BOOKING_NOT_PAYABLE);

        // Deposit AT exact depositDueAt (re-issue access JWT after advancing clock 15m) ->
        // 409 BOOKING_EXPIRED AND commits EXPIRED in DB
        BookingDetailResponse pendingDeposit = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(7)));
        now = pendingDeposit.getDepositDueAt();
        String refreshedToken = bearer(customer1);
        MvcResult exactRes = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", pendingDeposit.getId())
                        .header(HttpHeaders.AUTHORIZATION, refreshedToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                .andExpect(status().isConflict())
                .andReturn();
        assertThat(json.readTree(exactRes.getResponse().getContentAsString()).get("code").asText())
                .isEqualTo(PaymentException.CODE_BOOKING_EXPIRED);
        assertThat(bookingRepository.findById(pendingDeposit.getId()).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.EXPIRED);
        assertThat(paymentRepository.findByBookingId(pendingDeposit.getId())).isEmpty();

        // Missing fields -> 400 VALIDATION_ERROR
        mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", pendingProvider.getId())
                        .header(HttpHeaders.AUTHORIZATION, refreshedToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest());
    }

    // =========================================================================
    // 5. Concurrency: simultaneous same-key & different-key requests
    // =========================================================================

    @Test
    void concurrentRequestsWithSameAndDifferentClientKeysCreateStrictlyOneAttempt() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(4);
        try {
            // 5a. 4 concurrent threads with SAME clientRequestKey -> 1 created (201), 3 replayed (200), same payment ID
            BookingDetailResponse bSame = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(5)));
            UUID sharedKey = UUID.randomUUID();

            CountDownLatch ready1 = new CountDownLatch(4);
            CountDownLatch go1 = new CountDownLatch(1);
            List<Future<CustomerPaymentService.CreatePaymentOutcome>> sameFutures = new ArrayList<>();
            for (int i = 0; i < 4; i++) {
                sameFutures.add(pool.submit(() -> {
                    ready1.countDown();
                    go1.await(5, TimeUnit.SECONDS);
                    return customerPaymentService.createPaymentAttempt(
                            customer1.getId(),
                            bSame.getId(),
                            new CreatePaymentRequest(PaymentKind.DEPOSIT, sharedKey),
                            "127.0.0.1"
                    );
                }));
            }
            assertThat(ready1.await(5, TimeUnit.SECONDS)).isTrue();
            go1.countDown();

            int createdCount = 0;
            int replayedCount = 0;
            List<Long> ids = new ArrayList<>();
            for (Future<CustomerPaymentService.CreatePaymentOutcome> f : sameFutures) {
                CustomerPaymentService.CreatePaymentOutcome out = f.get(15, TimeUnit.SECONDS);
                if (out.created()) createdCount++;
                else replayedCount++;
                ids.add(out.response().getId());
            }
            assertThat(createdCount).isEqualTo(1);
            assertThat(replayedCount).isEqualTo(3);
            assertThat(Set.copyOf(ids)).hasSize(1);
            assertThat(paymentRepository.findByBookingId(bSame.getId())).hasSize(1);

            // 5b. 4 concurrent threads with DIFFERENT clientRequestKeys -> 1 succeeds, 3 get 409 PAYMENT_IN_PROGRESS with winner ID
            BookingDetailResponse bDiff = createPendingDepositBooking(customer2.getId(), now.plus(Duration.ofHours(9)));
            CountDownLatch ready2 = new CountDownLatch(4);
            CountDownLatch go2 = new CountDownLatch(1);
            AtomicInteger winnerCount = new AtomicInteger();
            AtomicInteger conflictCount = new AtomicInteger();
            List<Long> observedIds = Collections.synchronizedList(new ArrayList<>());

            List<Future<?>> diffFutures = new ArrayList<>();
            for (int i = 0; i < 4; i++) {
                diffFutures.add(pool.submit(() -> {
                    ready2.countDown();
                    try {
                        go2.await(5, TimeUnit.SECONDS);
                        CustomerPaymentService.CreatePaymentOutcome out = customerPaymentService.createPaymentAttempt(
                                customer2.getId(),
                                bDiff.getId(),
                                new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()),
                                "127.0.0.1"
                        );
                        winnerCount.incrementAndGet();
                        observedIds.add(out.response().getId());
                    } catch (PaymentException ex) {
                        assertThat(ex.getCode()).isEqualTo(PaymentException.CODE_PAYMENT_IN_PROGRESS);
                        assertThat(ex.getExistingPaymentId()).isNotNull();
                        conflictCount.incrementAndGet();
                        observedIds.add(ex.getExistingPaymentId());
                    } catch (InterruptedException ex) {
                        Thread.currentThread().interrupt();
                        throw new RuntimeException(ex);
                    }
                }));
            }
            assertThat(ready2.await(5, TimeUnit.SECONDS)).isTrue();
            go2.countDown();
            for (Future<?> f : diffFutures) {
                f.get(15, TimeUnit.SECONDS);
            }

            assertThat(winnerCount.get()).isEqualTo(1);
            assertThat(conflictCount.get()).isEqualTo(3);
            assertThat(Set.copyOf(observedIds)).hasSize(1);
            assertThat(paymentRepository.findByBookingId(bDiff.getId())).hasSize(1);
        } finally {
            pool.shutdownNow();
        }
    }

    // =========================================================================
    // 6. Review-fix edge cases: sub-second deadline, spoofed XFF, invalid IDs,
    //    already-applied deposit, unverified customer
    // =========================================================================

    @Test
    void subSecondRemainingBeforeDepositDueAtReturns409NotPayableWithoutExpiringBooking() throws Exception {
        BookingDetailResponse booking = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
        Instant subSecondDueAt = Instant.parse("2026-12-05T08:15:00.800Z");
        tx.executeWithoutResult(status -> {
            Booking entity = bookingRepository.findById(booking.getId()).orElseThrow();
            entity.setDepositDueAt(subSecondDueAt);
            bookingRepository.saveAndFlush(entity);
        });

        // 0.6s remaining before depositDueAt -> rawNow < depositDueAt, but whole-second truncation leaves 0s window
        now = Instant.parse("2026-12-05T08:15:00.200Z");
        String refreshedToken = bearer(customer1);

        MvcResult res = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, refreshedToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                .andExpect(status().isConflict())
                .andReturn();

        assertThat(json.readTree(res.getResponse().getContentAsString()).get("code").asText())
                .isEqualTo(PaymentException.CODE_BOOKING_NOT_PAYABLE);
        assertThat(paymentRepository.findByBookingId(booking.getId())).isEmpty();
        assertThat(bookingRepository.findById(booking.getId()).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.PENDING_DEPOSIT);
    }

    @Test
    void forgedXForwardedForHeaderDoesNotOverrideVnpIpAddrWhenForwardHeadersDisabled() throws Exception {
        BookingDetailResponse booking = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));

        MvcResult res = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, bearer(customer1))
                        .header("X-Forwarded-For", "203.0.113.99, 198.51.100.7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                .andExpect(status().isCreated())
                .andReturn();

        String paymentUrl = json.readTree(res.getResponse().getContentAsString()).get("data").get("paymentUrl").asText();
        Map<String, String> params = parseQueryParams(paymentUrl);
        assertThat(params.get("vnp_IpAddr")).isEqualTo("127.0.0.1");
        assertThat(params.get("vnp_IpAddr")).isNotEqualTo("203.0.113.99");
    }

    @Test
    void rejectsNonExistentOrNonPositiveIdsAlreadyAppliedDepositAndUnverifiedCustomer() throws Exception {
        String token = bearer(customer1);

        // Non-existent and <= 0 bookingId -> 404 NOT_FOUND
        for (long invalidBookingId : new long[]{999999L, 0L, -1L}) {
            MvcResult res = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", invalidBookingId)
                            .header(HttpHeaders.AUTHORIZATION, token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                    .andExpect(status().isNotFound())
                    .andReturn();
            assertThat(json.readTree(res.getResponse().getContentAsString()).get("code").asText())
                    .isEqualTo("NOT_FOUND");
        }

        // <= 0 paymentId -> 404 PAYMENT_NOT_FOUND
        for (long invalidPaymentId : new long[]{0L, -1L}) {
            MvcResult res = mvc.perform(get("/api/v1/customer/payments/{paymentId}", invalidPaymentId)
                            .header(HttpHeaders.AUTHORIZATION, token))
                    .andExpect(status().isNotFound())
                    .andReturn();
            assertThat(json.readTree(res.getResponse().getContentAsString()).get("code").asText())
                    .isEqualTo(PaymentException.CODE_PAYMENT_NOT_FOUND);
        }

        // Booking with existing DEPOSIT SUCCEEDED + APPLIED payment -> new clientRequestKey returns 409 BOOKING_NOT_PAYABLE
        BookingDetailResponse booking = createPendingDepositBooking(customer1.getId(), now.plus(Duration.ofHours(4)));
        assertThat(bookingRepository.findCustomerIdById(booking.getId())).contains(customer1.getId());
        assertThat(bookingRepository.findCustomerIdById(999999L)).isEmpty();

        Long appliedPaymentId = tx.execute(status -> {
            Booking entity = bookingRepository.findById(booking.getId()).orElseThrow();
            PaymentTransaction paid = new PaymentTransaction();
            paid.setBooking(entity);
            paid.setKind(PaymentKind.DEPOSIT);
            paid.setProcessor("VNPAY");
            paid.setMerchantReference("NP-APPLIED-" + booking.getId());
            paid.setClientRequestKey(UUID.randomUUID());
            paid.setExpectedAmountVnd(entity.getDepositAmountVnd());
            paid.setReceivedAmountVnd(entity.getDepositAmountVnd());
            paid.setStatus(PaymentStatus.SUCCEEDED);
            paid.setAllocationStatus(PaymentAllocationStatus.APPLIED);
            paid.setRefundDueVnd(0L);
            paid.setSucceededAt(now);
            paid.setCreatedAt(now);
            paid.setUpdatedAt(now);
            return paymentRepository.saveAndFlush(paid).getId();
        });

        MvcResult alreadyPaidRes = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                .andExpect(status().isConflict())
                .andReturn();
        assertThat(json.readTree(alreadyPaidRes.getResponse().getContentAsString()).get("code").asText())
                .isEqualTo(PaymentException.CODE_BOOKING_NOT_PAYABLE);
        assertThat(paymentRepository.findByBookingId(booking.getId())).hasSize(1);

        // Customer without verified email (PENDING_EMAIL, emailVerifiedAt == null) -> 403 PAYMENT_FORBIDDEN
        Account unverifiedCustomer = createPendingEmailCustomer("pay04-unverified@nestify.test", "Khach Chua Xac Thuc");
        String unverifiedToken = bearer(unverifiedCustomer);
        MvcResult unverifiedPost = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", booking.getId())
                        .header(HttpHeaders.AUTHORIZATION, unverifiedToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                .andExpect(status().isForbidden())
                .andReturn();
        assertThat(json.readTree(unverifiedPost.getResponse().getContentAsString()).get("code").asText())
                .isEqualTo(PaymentException.CODE_PAYMENT_FORBIDDEN);

        MvcResult unverifiedGet = mvc.perform(get("/api/v1/customer/payments/{paymentId}", appliedPaymentId)
                        .header(HttpHeaders.AUTHORIZATION, unverifiedToken))
                .andExpect(status().isForbidden())
                .andReturn();
        assertThat(json.readTree(unverifiedGet.getResponse().getContentAsString()).get("code").asText())
                .isEqualTo(PaymentException.CODE_PAYMENT_FORBIDDEN);
    }

    // =========================================================================
    // Helpers
    // =========================================================================

    private Account createActiveAccount(String email, AccountType type, String displayName) {
        emailIdentityRepository.saveAndFlush(new EmailIdentity(email, type));
        Account account = new Account();
        account.setEmail(email);
        account.setAccountType(type);
        account.setPasswordHash("$2a$10$testHashPlaceholderForPay04TestsOnly000000000000000000");
        account.setDisplayName(displayName);
        account.setPhone("0900000000");
        account.setStatus(AccountStatus.ACTIVE);
        account.setEmailVerifiedAt(now.minusSeconds(7200));
        return accountRepository.saveAndFlush(account);
    }

    private Account createPendingEmailCustomer(String email, String displayName) {
        emailIdentityRepository.saveAndFlush(new EmailIdentity(email, AccountType.CUSTOMER));
        Account account = new Account();
        account.setEmail(email);
        account.setAccountType(AccountType.CUSTOMER);
        account.setPasswordHash("$2a$10$testHashPlaceholderForPay04TestsOnly000000000000000000");
        account.setDisplayName(displayName);
        account.setPhone("0900000001");
        account.setStatus(AccountStatus.PENDING_EMAIL);
        account.setEmailVerifiedAt(null);
        return accountRepository.saveAndFlush(account);
    }

    private String bearer(Account account) {
        return "Bearer " + jwtTokenService.issueAccess(account).getTokenValue();
    }

    private BookingDetailResponse createBooking(Long customerId, Instant startsAt) {
        CreateBookingRequest req = CreateBookingRequest.builder()
                .clientRequestKey(UUID.randomUUID())
                .providerId(provider.getAccountId())
                .serviceId(service.getId())
                .startsAt(startsAt)
                .recipientName("Khach PAY04")
                .recipientPhone("0912345678")
                .addressLine("So 10 Ta Quang Buu")
                .city("Ha Noi")
                .build();
        return bookingService.createBooking(customerId, req);
    }

    private BookingDetailResponse createPendingDepositBooking(Long customerId, Instant startsAt) {
        BookingDetailResponse created = createBooking(customerId, startsAt);
        return bookingService.acceptBookingByProvider(
                provider.getAccountId(),
                created.getId(),
                AcceptBookingRequest.builder().version(created.getVersion()).build()
        );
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
