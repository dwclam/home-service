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
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.exception.PaymentException;
import com.homeservice.payment.repository.GatewayEventRepository;
import com.homeservice.payment.repository.PaymentTransactionRepository;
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

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Verifies FIX-07.4 behavior when {@code app.payment.enabled=false}:
 * POST payment creation returns 503 PAYMENT_GATEWAY_DISABLED while read-only GET detail stays 200 OK.
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:nestify-pay04-disabled-test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=15000",
        "app.payment.enabled=false"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CustomerPaymentDisabledGatewayTests {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JwtTokenService jwtTokenService;
    @Autowired BookingService bookingService;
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
    private Account customer;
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

        customer = createActiveAccount("pay04-dis-c@nestify.test", AccountType.CUSTOMER, "Khach Dis");
        Account admin = createActiveAccount("pay04-dis-a@nestify.test", AccountType.ADMIN, "Admin Dis");
        Account providerAccount = createActiveAccount("pay04-dis-p@nestify.test", AccountType.PROVIDER, "NCC Dis");

        ProviderApplication app = new ProviderApplication();
        app.setEmail(providerAccount.getEmail());
        app.setApplicantName("NCC Dis");
        app.setPhone("0904000099");
        app.setBusinessName("Dich Vu Dis");
        app.setCity("Ha Noi");
        app.setDescription("Mo ta Dis");
        app.setDocumentUrl("https://docs.nestify.test/dis.pdf");
        app.setStatus(ProviderApplicationStatus.APPROVED);
        app.setEmailVerifiedAt(now.minusSeconds(3600));
        app.setDecidedByAdmin(admin);
        app.setDecidedAt(now.minusSeconds(1800));
        app = providerApplicationRepository.saveAndFlush(app);

        ProviderProfile profile = new ProviderProfile();
        profile.setAccount(providerAccount);
        profile.setApplication(app);
        profile.setBusinessName("Dich Vu Dis");
        profile.setCity("Ha Noi");
        profile.setAddress("So 1 Dai Co Viet");
        profile.setIsVisible(true);
        provider = providerProfileRepository.saveAndFlush(profile);

        Category category = new Category();
        category.setName("Dien lanh Dis");
        category.setSlug("dien-lanh-dis");
        category.setIsActive(true);
        category = categoryRepository.saveAndFlush(category);

        ServiceOffering svc = new ServiceOffering();
        svc.setCategory(category);
        svc.setProvider(provider);
        svc.setTitle("Bao duong dieu hoa Dis");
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
    void whenGatewayDisabledPostReturns503WhileGetDetailStillReturns200() throws Exception {
        CreateBookingRequest createReq = CreateBookingRequest.builder()
                .clientRequestKey(UUID.randomUUID())
                .providerId(provider.getAccountId())
                .serviceId(service.getId())
                .startsAt(now.plus(Duration.ofHours(4)))
                .recipientName("Khach Dis")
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

        Long existingPaymentId = tx.execute(status -> {
            Booking booking = bookingRepository.findById(pendingDeposit.getId()).orElseThrow();
            PaymentTransaction p = new PaymentTransaction();
            p.setBooking(booking);
            p.setKind(PaymentKind.DEPOSIT);
            p.setProcessor("VNPAY");
            p.setMerchantReference("NP-DISABLED-EXISTING-1");
            p.setClientRequestKey(UUID.randomUUID());
            p.setExpectedAmountVnd(booking.getDepositAmountVnd());
            p.setStatus(PaymentStatus.PENDING);
            p.setExpiresAt(now.plus(Duration.ofMinutes(15)));
            p.setCreatedAt(now);
            p.setUpdatedAt(now);
            return paymentRepository.saveAndFlush(p).getId();
        });

        String token = "Bearer " + jwtTokenService.issueAccess(customer).getTokenValue();

        // POST returns 503 PAYMENT_GATEWAY_DISABLED
        MvcResult postRes = mvc.perform(post("/api/v1/customer/bookings/{bookingId}/payments", pendingDeposit.getId())
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()))))
                .andExpect(status().isServiceUnavailable())
                .andReturn();
        assertThat(json.readTree(postRes.getResponse().getContentAsString()).get("code").asText())
                .isEqualTo(PaymentException.CODE_PAYMENT_GATEWAY_DISABLED);

        // GET read-only payment detail still returns 200 OK
        MvcResult getRes = mvc.perform(get("/api/v1/customer/payments/{paymentId}", existingPaymentId)
                        .header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode data = json.readTree(getRes.getResponse().getContentAsString()).get("data");
        assertThat(data.get("id").asLong()).isEqualTo(existingPaymentId);
        assertThat(data.get("status").asText()).isEqualTo("PENDING");
        assertThat(data.get("expectedAmountVnd").asLong()).isEqualTo(300_000L);

        // POST /sync returns 503 PAYMENT_GATEWAY_DISABLED
        MvcResult syncRes = mvc.perform(post("/api/v1/customer/payments/{paymentId}/sync", existingPaymentId)
                        .header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isServiceUnavailable())
                .andReturn();
        assertThat(json.readTree(syncRes.getResponse().getContentAsString()).get("code").asText())
                .isEqualTo(PaymentException.CODE_PAYMENT_GATEWAY_DISABLED);

        // Public IPN returns 99 Unknown error (never fakes 00), while Return URL redirects safely to FE
        mvc.perform(get("/api/payments/vnpay/ipn").param("vnp_TxnRef", "NP-DISABLED-EXISTING-1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.RspCode").value("99"));

        mvc.perform(get("/api/payments/vnpay/return")
                        .param("vnp_TxnRef", "NP-DISABLED-EXISTING-1")
                        .param("vnp_ResponseCode", "00"))
                .andExpect(status().isFound())
                .andExpect(header().string(HttpHeaders.LOCATION,
                        "http://localhost:5173/payments/result?merchantReference=NP-DISABLED-EXISTING-1&returnStatus=unverified"));
    }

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
}
