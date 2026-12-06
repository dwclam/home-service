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
import com.homeservice.booking.entity.BookingStatusHistory;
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
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.gateway.vnpay.VnpaySigner;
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
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Verifies PAY-05 atomic rollback and post-commit ACK guarantee:
 * if saving BookingStatusHistory fails during IPN reconciliation, the entire transaction
 * (GatewayEvent + PaymentTransaction + Booking) rolls back cleanly and IPN returns RspCode=99
 * (NEVER 00), allowing a clean retry to succeed once the DB recovers.
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:nestify-pay05-rollback-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=15000",
        "app.payment.enabled=true",
        "app.payment.vnpay.environment=sandbox",
        "app.payment.vnpay.tmn-code=PAY05RBTMN",
        "app.payment.vnpay.hash-secret=PAY05RBSECRETKEY1234567890ABCDEFGHIJ",
        "app.payment.vnpay.pay-url=https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html",
        "app.payment.vnpay.query-url=https://sandbox.vnpaytest.vn/merchant_webapi/api/transaction",
        "app.payment.vnpay.return-url=http://localhost:8080/api/payments/vnpay/return",
        "app.payment.vnpay.frontend-result-url=http://localhost:5173/payments/result"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PaymentIpnRollbackIntegrationTests {

    private static final String SAMPLE_TMN = "PAY05RBTMN";
    private static final String SAMPLE_SECRET = "PAY05RBSECRETKEY1234567890ABCDEFGHIJ";

    @Autowired MockMvc mvc;
    @Autowired BookingService bookingService;
    @Autowired CustomerPaymentService customerPaymentService;
    @Autowired BookingRepository bookingRepository;
    @Autowired PaymentTransactionRepository paymentRepository;
    @Autowired GatewayEventRepository gatewayEventRepository;
    @Autowired ProviderAvailabilityRepository availabilityRepository;
    @Autowired ServiceOfferingRepository serviceRepository;
    @Autowired CategoryRepository categoryRepository;
    @Autowired ProviderProfileRepository providerProfileRepository;
    @Autowired ProviderApplicationRepository providerApplicationRepository;
    @Autowired AccountRepository accountRepository;
    @Autowired EmailIdentityRepository emailIdentityRepository;

    @MockitoSpyBean BookingStatusHistoryRepository historyRepository;
    @MockitoBean Clock clock;
    @MockitoBean JavaMailSender mailSender;

    private Instant now;
    private Account customer;
    private ProviderProfile provider;
    private ServiceOffering service;

    @BeforeEach
    void setUp() {
        reset(historyRepository);
        now = Instant.parse("2026-12-06T08:00:00Z");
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

        customer = createActiveAccount("pay05-rb-c@nestify.test", AccountType.CUSTOMER, "Khach RB");
        Account admin = createActiveAccount("pay05-rb-a@nestify.test", AccountType.ADMIN, "Admin RB");
        Account providerAccount = createActiveAccount("pay05-rb-p@nestify.test", AccountType.PROVIDER, "NCC RB");

        ProviderApplication app = new ProviderApplication();
        app.setEmail(providerAccount.getEmail());
        app.setApplicantName("NCC RB");
        app.setPhone("0905000099");
        app.setBusinessName("Dich Vu RB");
        app.setCity("Ha Noi");
        app.setDescription("Mo ta RB");
        app.setDocumentUrl("https://docs.nestify.test/rb.pdf");
        app.setStatus(ProviderApplicationStatus.APPROVED);
        app.setEmailVerifiedAt(now.minusSeconds(3600));
        app.setDecidedByAdmin(admin);
        app.setDecidedAt(now.minusSeconds(1800));
        app = providerApplicationRepository.saveAndFlush(app);

        ProviderProfile profile = new ProviderProfile();
        profile.setAccount(providerAccount);
        profile.setApplication(app);
        profile.setBusinessName("Dich Vu RB");
        profile.setCity("Ha Noi");
        profile.setAddress("So 1 Dai Co Viet");
        profile.setIsVisible(true);
        provider = providerProfileRepository.saveAndFlush(profile);

        Category category = new Category();
        category.setName("Dien lanh RB");
        category.setSlug("dien-lanh-rb");
        category.setIsActive(true);
        category = categoryRepository.saveAndFlush(category);

        ServiceOffering svc = new ServiceOffering();
        svc.setCategory(category);
        svc.setProvider(provider);
        svc.setTitle("Bao duong dieu hoa RB");
        svc.setDescription("Mo ta");
        svc.setBasePriceVnd(1_000_000L);
        svc.setDurationMinutes(60);
        svc.setStatus(ServiceStatus.PUBLISHED);
        service = serviceRepository.saveAndFlush(svc);

        ProviderAvailability avail = new ProviderAvailability();
        avail.setProvider(provider);
        avail.setStartsAt(now.plus(Duration.ofHours(1)));
        avail.setEndsAt(now.plus(Duration.ofDays(3)));
        avail.setState(AvailabilityState.AVAILABLE);
        availabilityRepository.saveAndFlush(avail);
    }

    @Test
    void historySaveFailureRollsBackEntireIpnTransactionReturns99AndAllowsCleanRetry() throws Exception {
        CreateBookingRequest createReq = CreateBookingRequest.builder()
                .clientRequestKey(UUID.randomUUID())
                .providerId(provider.getAccountId())
                .serviceId(service.getId())
                .startsAt(now.plus(Duration.ofHours(4)))
                .recipientName("Khach RB")
                .recipientPhone("0912345678")
                .addressLine("So 10 Ta Quang Buu")
                .city("Ha Noi")
                .build();
        BookingDetailResponse created = bookingService.createBooking(customer.getId(), createReq);
        BookingDetailResponse pendingDeposit = bookingService.acceptBookingByProvider(
                provider.getAccountId(),
                created.getId(),
                AcceptBookingRequest.builder().version(created.getVersion()).build()
        );
        PaymentResponse payment = customerPaymentService.createPaymentAttempt(
                customer.getId(),
                pendingDeposit.getId(),
                new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()),
                "127.0.0.1"
        ).response();

        Map<String, String> ipn = new LinkedHashMap<>();
        ipn.put("vnp_TmnCode", SAMPLE_TMN);
        ipn.put("vnp_Amount", "30000000");
        ipn.put("vnp_BankCode", "NCB");
        ipn.put("vnp_CardType", "ATM");
        ipn.put("vnp_OrderInfo", "Thanh toan coc don");
        ipn.put("vnp_PayDate", "20261206150100");
        ipn.put("vnp_ResponseCode", "00");
        ipn.put("vnp_TransactionNo", "14990001");
        ipn.put("vnp_TransactionStatus", "00");
        ipn.put("vnp_TxnRef", payment.getMerchantReference());
        ipn.put("vnp_SecureHash", VnpaySigner.signPayParams(ipn, SAMPLE_SECRET));

        // Force DB failure when writing CONFIRMED BookingStatusHistory inside IPN transaction
        doThrow(new DataAccessResourceFailureException("Simulated DB failure on history write"))
                .when(historyRepository).saveAndFlush(any(BookingStatusHistory.class));

        MockHttpServletRequestBuilder req1 = get("/api/payments/vnpay/ipn");
        ipn.forEach(req1::param);
        mvc.perform(req1)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("99"));

        // Verify 100% atomic rollback: Booking, PaymentTransaction, and GatewayEvent all rolled back
        assertThat(bookingRepository.findById(pendingDeposit.getId()).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.PENDING_DEPOSIT);
        PaymentTransaction afterRollback = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(afterRollback.getStatus()).isEqualTo(PaymentStatus.PENDING);
        assertThat(afterRollback.getReceivedAmountVnd()).isNull();
        assertThat(gatewayEventRepository.findAll()).isEmpty();

        // Clear fault and replay exact same IPN -> commits cleanly and returns 00 Confirm Success
        reset(historyRepository);
        MockHttpServletRequestBuilder req2 = get("/api/payments/vnpay/ipn");
        ipn.forEach(req2::param);
        mvc.perform(req2)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("00"));

        assertThat(bookingRepository.findById(pendingDeposit.getId()).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.CONFIRMED);
        PaymentTransaction afterRetry = paymentRepository.findById(payment.getId()).orElseThrow();
        assertThat(afterRetry.getStatus()).isEqualTo(PaymentStatus.SUCCEEDED);
        assertThat(afterRetry.getAllocationStatus()).isEqualTo(PaymentAllocationStatus.APPLIED);
        assertThat(afterRetry.getReceivedAmountVnd()).isEqualTo(300_000L);
        assertThat(gatewayEventRepository.findAll()).hasSize(1);
    }

    private Account createActiveAccount(String email, AccountType type, String displayName) {
        emailIdentityRepository.saveAndFlush(new EmailIdentity(email, type));
        Account account = new Account();
        account.setEmail(email);
        account.setAccountType(type);
        account.setPasswordHash("$2a$10$testHashPlaceholderForPay05RbTestsOnly000000000000000000");
        account.setDisplayName(displayName);
        account.setPhone("0900000000");
        account.setStatus(AccountStatus.ACTIVE);
        account.setEmailVerifiedAt(now.minusSeconds(7200));
        return accountRepository.saveAndFlush(account);
    }
}
