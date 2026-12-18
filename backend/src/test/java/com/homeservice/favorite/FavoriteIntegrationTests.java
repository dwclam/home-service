package com.homeservice.favorite;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.repository.EmailIdentityRepository;
import com.homeservice.auth.service.JwtTokenService;
import com.homeservice.catalog.entity.Category;
import com.homeservice.catalog.entity.ServiceOffering;
import com.homeservice.catalog.enums.ServiceStatus;
import com.homeservice.catalog.repository.CategoryRepository;
import com.homeservice.catalog.repository.ServiceOfferingRepository;
import com.homeservice.favorite.repository.CustomerFavoriteProviderRepository;
import com.homeservice.favorite.repository.CustomerFavoriteServiceRepository;
import com.homeservice.provider.entity.ProviderApplication;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.ProviderApplicationStatus;
import com.homeservice.provider.repository.ProviderApplicationRepository;
import com.homeservice.provider.repository.ProviderProfileRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class FavoriteIntegrationTests {

    @Autowired private MockMvc mockMvc;
    @Autowired private AccountRepository accountRepository;
    @Autowired private EmailIdentityRepository emailIdentityRepository;
    @Autowired private ProviderApplicationRepository providerApplicationRepository;
    @Autowired private ProviderProfileRepository providerProfileRepository;
    @Autowired private CategoryRepository categoryRepository;
    @Autowired private ServiceOfferingRepository serviceOfferingRepository;
    @Autowired private CustomerFavoriteServiceRepository favoriteServiceRepository;
    @Autowired private CustomerFavoriteProviderRepository favoriteProviderRepository;
    @Autowired private JwtTokenService jwtTokenService;

    private Account customerA;
    private Account customerB;
    private Account providerAccount;
    private ProviderProfile providerProfile;
    private ServiceOffering service;
    private String tokenA;
    private String tokenB;
    private String tokenProvider;

    @BeforeEach
    void setUp() {
        favoriteServiceRepository.deleteAll();
        favoriteProviderRepository.deleteAll();

        customerA = createAccount("fav-a-" + UUID.randomUUID() + "@test.local", AccountType.CUSTOMER, "Khách A");
        customerB = createAccount("fav-b-" + UUID.randomUUID() + "@test.local", AccountType.CUSTOMER, "Khách B");
        providerAccount = createAccount("fav-p-" + UUID.randomUUID() + "@test.local", AccountType.PROVIDER, "Thợ Điện Lạnh");

        ProviderApplication app = new ProviderApplication();
        app.setEmail(providerAccount.getEmail());
        app.setApplicantName("Nguyễn Minh Tuấn");
        app.setPhone("0909000111");
        app.setBusinessName("Điện Lạnh Minh Tuấn");
        app.setCity("Hà Nội");
        app.setDescription("Sửa chữa điện lạnh dân dụng");
        app.setDocumentUrl("/api/uploads/doc.pdf");
        app.setStatus(ProviderApplicationStatus.APPROVED);
        app = providerApplicationRepository.saveAndFlush(app);

        providerProfile = new ProviderProfile();
        providerProfile.setAccount(providerAccount);
        providerProfile.setApplication(app);
        providerProfile.setBusinessName("Điện Lạnh Minh Tuấn");
        providerProfile.setCity("Hà Nội");
        providerProfile.setAddress("15 Lê Thanh Nghị");
        providerProfile.setBio("Hơn 10 năm kinh nghiệm điện lạnh");
        providerProfile.setIsVisible(true);
        providerProfile = providerProfileRepository.saveAndFlush(providerProfile);

        Category category = new Category();
        category.setName("Điện lạnh " + UUID.randomUUID().toString().substring(0, 6));
        category.setSlug("dien-lanh-" + UUID.randomUUID().toString().substring(0, 8));
        category.setIsActive(true);
        category = categoryRepository.saveAndFlush(category);

        service = new ServiceOffering();
        service.setProvider(providerProfile);
        service.setCategory(category);
        service.setTitle("Vệ sinh điều hòa tiêu chuẩn");
        service.setDescription("Vệ sinh dàn lạnh, dàn nóng và kiểm tra gas");
        service.setBasePriceVnd(350_000L);
        service.setDurationMinutes(90);
        service.setStatus(ServiceStatus.PUBLISHED);
        service = serviceOfferingRepository.saveAndFlush(service);

        tokenA = "Bearer " + jwtTokenService.issueAccess(customerA).getTokenValue();
        tokenB = "Bearer " + jwtTokenService.issueAccess(customerB).getTokenValue();
        tokenProvider = "Bearer " + jwtTokenService.issueAccess(providerAccount).getTokenValue();
    }

    @Test
    void customerFavoritesServicesAndProvidersAreIdempotentAndIsolated() throws Exception {
        mockMvc.perform(post("/api/v1/customer/favorites/services/{id}", service.getId())
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/customer/favorites/services/{id}", service.getId())
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/customer/favorites/providers/{id}", providerProfile.getAccountId())
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/customer/favorites/ids")
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.serviceIds[0]").value(service.getId()))
                .andExpect(jsonPath("$.data.providerIds[0]").value(providerProfile.getAccountId()));

        mockMvc.perform(get("/api/v1/customer/favorites/services")
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].title").value("Vệ sinh điều hòa tiêu chuẩn"))
                .andExpect(jsonPath("$.data[0].available").value(true));

        mockMvc.perform(get("/api/v1/customer/favorites/providers")
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].businessName").value("Điện Lạnh Minh Tuấn"))
                .andExpect(jsonPath("$.data[0].activeServiceCount").value(1))
                .andExpect(jsonPath("$.data[0].available").value(true));

        mockMvc.perform(get("/api/v1/customer/favorites/ids")
                        .header(HttpHeaders.AUTHORIZATION, tokenB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.serviceIds.length()").value(0))
                .andExpect(jsonPath("$.data.providerIds.length()").value(0));

        mockMvc.perform(get("/api/v1/customer/favorites/ids")
                        .header(HttpHeaders.AUTHORIZATION, tokenProvider))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/v1/customer/favorites/services/{id}", service.getId())
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isOk());
        mockMvc.perform(delete("/api/v1/customer/favorites/providers/{id}", providerProfile.getAccountId())
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/customer/favorites/ids")
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.serviceIds.length()").value(0))
                .andExpect(jsonPath("$.data.providerIds.length()").value(0));
    }

    private Account createAccount(String email, AccountType type, String name) {
        EmailIdentity identity = emailIdentityRepository.saveAndFlush(new EmailIdentity(email, type));
        Account acc = new Account();
        acc.setEmail(email);
        acc.setEmailIdentity(identity);
        acc.setPasswordHash("test-hash");
        acc.setDisplayName(name);
        acc.setPhone("0901234567");
        acc.setAccountType(type);
        acc.setStatus(AccountStatus.ACTIVE);
        acc.setEmailVerifiedAt(Instant.now());
        acc.setMustChangePassword(false);
        return accountRepository.saveAndFlush(acc);
    }
}
