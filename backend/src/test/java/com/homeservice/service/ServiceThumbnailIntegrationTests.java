package com.homeservice.service;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.repository.EmailIdentityRepository;
import com.homeservice.auth.service.JwtTokenService;
import com.homeservice.catalog.entity.Category;
import com.homeservice.catalog.entity.ServiceImage;
import com.homeservice.catalog.entity.ServiceOffering;
import com.homeservice.catalog.enums.ServiceStatus;
import com.homeservice.catalog.repository.CategoryRepository;
import com.homeservice.provider.entity.ProviderApplication;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.BankVerificationStatus;
import com.homeservice.provider.enums.CredentialsEmailStatus;
import com.homeservice.provider.enums.ProviderApplicationStatus;
import com.homeservice.provider.repository.ProviderApplicationRepository;
import com.homeservice.provider.repository.ProviderProfileRepository;
import com.homeservice.service.repository.ServiceImageRepository;
import com.homeservice.service.repository.ServiceRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;

import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:nestify-service-thumbnail;MODE=PostgreSQL;DB_CLOSE_DELAY=-1"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ServiceThumbnailIntegrationTests {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private AccountRepository accountRepository;

    @Autowired
    private EmailIdentityRepository emailIdentityRepository;

    @Autowired
    private ProviderApplicationRepository providerApplicationRepository;

    @Autowired
    private ProviderProfileRepository providerProfileRepository;

    @Autowired
    private CategoryRepository categoryRepository;

    @Autowired
    private ServiceRepository serviceRepository;

    @Autowired
    private ServiceImageRepository serviceImageRepository;

    @Autowired
    private JwtTokenService jwtTokenService;

    private Account providerAccount;
    private Account customerAccount;
    private ServiceOffering serviceWithImages;
    private ServiceOffering serviceWithoutImages;

    @BeforeEach
    void setUp() {
        serviceImageRepository.deleteAll();
        serviceRepository.deleteAll();
        categoryRepository.deleteAll();
        providerProfileRepository.deleteAll();
        providerApplicationRepository.deleteAll();
        accountRepository.deleteAll();
        emailIdentityRepository.deleteAll();

        providerAccount = createActiveAccount("thumb-provider@example.test", AccountType.PROVIDER);
        customerAccount = createActiveAccount("thumb-customer@example.test", AccountType.CUSTOMER);

        ProviderApplication app = new ProviderApplication();
        app.setEmail(providerAccount.getEmail());
        app.setApplicantName("Nguyễn Minh Tuấn");
        app.setPhone("0912345678");
        app.setBusinessName("Điện Lạnh Bách Khoa");
        app.setCity("Hà Nội");
        app.setDescription("Bảo dưỡng điều hòa");
        app.setDocumentUrl("https://drive.google.com/drive/folders/demo");
        app.setStatus(ProviderApplicationStatus.APPROVED);
        app.setEmailVerifiedAt(Instant.now());
        app.setDecidedAt(Instant.now());
        app.setCredentialsEmailStatus(CredentialsEmailStatus.SENT);
        app = providerApplicationRepository.save(app);

        ProviderProfile profile = new ProviderProfile();
        profile.setAccount(providerAccount);
        profile.setApplication(app);
        profile.setBusinessName("Điện Lạnh Bách Khoa");
        profile.setCity("Hà Nội");
        profile.setIsVisible(true);
        profile.setBankVerificationStatus(BankVerificationStatus.NOT_PROVIDED);
        profile = providerProfileRepository.save(profile);

        Category category = new Category();
        category.setName("Điện lạnh");
        category.setSlug("dien-lanh-thumb-test");
        category.setSortOrder(1);
        category.setIsActive(true);
        category = categoryRepository.save(category);

        serviceWithoutImages = new ServiceOffering();
        serviceWithoutImages.setProvider(profile);
        serviceWithoutImages.setCategory(category);
        serviceWithoutImages.setTitle("Sửa máy giặt tại nhà");
        serviceWithoutImages.setDescription("Kiểm tra và sửa máy giặt tận nơi.");
        serviceWithoutImages.setBasePriceVnd(150_000L);
        serviceWithoutImages.setDurationMinutes(60);
        serviceWithoutImages.setStatus(ServiceStatus.PUBLISHED);
        serviceWithoutImages = serviceRepository.save(serviceWithoutImages);

        serviceWithImages = new ServiceOffering();
        serviceWithImages.setProvider(profile);
        serviceWithImages.setCategory(category);
        serviceWithImages.setTitle("Vệ sinh điều hòa treo tường");
        serviceWithImages.setDescription("Vệ sinh dàn nóng, dàn lạnh chuyên nghiệp.");
        serviceWithImages.setBasePriceVnd(250_000L);
        serviceWithImages.setDurationMinutes(90);
        serviceWithImages.setStatus(ServiceStatus.PUBLISHED);
        serviceWithImages = serviceRepository.save(serviceWithImages);

        // Insert higher sortOrder first to verify lowest sortOrder is always chosen as thumbnailUrl
        ServiceImage secondImg = new ServiceImage();
        secondImg.setService(serviceWithImages);
        secondImg.setImageUrl("/api/uploads/22222222-2222-2222-2222-222222222222.png");
        secondImg.setAltText("Ảnh thứ hai");
        secondImg.setSortOrder(2);
        serviceImageRepository.save(secondImg);

        ServiceImage firstImg = new ServiceImage();
        firstImg.setService(serviceWithImages);
        firstImg.setImageUrl("/api/uploads/11111111-1111-1111-1111-111111111111.jpg");
        firstImg.setAltText("Ảnh bìa chính");
        firstImg.setSortOrder(0);
        serviceImageRepository.save(firstImg);
    }

    @Test
    void customerSearchReturnsFirstOrderedImageAsThumbnailAndNullWhenNoImages() throws Exception {
        String customerJwt = jwtTokenService.issueAccess(customerAccount).getTokenValue();

        mvc.perform(get("/api/customer/services")
                        .param("sort", "PRICE_ASC")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerJwt))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.items.length()").value(2))
                // 150_000 VND service has no images -> thumbnailUrl is null
                .andExpect(jsonPath("$.data.items[0].id").value(serviceWithoutImages.getId()))
                .andExpect(jsonPath("$.data.items[0].thumbnailUrl").value(nullValue()))
                // 250_000 VND service has 2 images -> thumbnailUrl is sortOrder = 0
                .andExpect(jsonPath("$.data.items[1].id").value(serviceWithImages.getId()))
                .andExpect(jsonPath("$.data.items[1].thumbnailUrl")
                        .value("/api/uploads/11111111-1111-1111-1111-111111111111.jpg"));
    }

    @Test
    void providerServicesListAlsoIncludesThumbnailAndOrderedImages() throws Exception {
        String providerJwt = jwtTokenService.issueAccess(providerAccount).getTokenValue();

        mvc.perform(get("/api/provider/services")
                        .param("sort", "basePriceVnd,desc")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerJwt))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.items[0].id").value(serviceWithImages.getId()))
                .andExpect(jsonPath("$.data.items[0].thumbnailUrl")
                        .value("/api/uploads/11111111-1111-1111-1111-111111111111.jpg"))
                .andExpect(jsonPath("$.data.items[0].images.length()").value(2))
                .andExpect(jsonPath("$.data.items[0].images[0].imageUrl")
                        .value("/api/uploads/11111111-1111-1111-1111-111111111111.jpg"))
                .andExpect(jsonPath("$.data.items[0].images[1].imageUrl")
                        .value("/api/uploads/22222222-2222-2222-2222-222222222222.png"))
                .andExpect(jsonPath("$.data.items[1].id").value(serviceWithoutImages.getId()))
                .andExpect(jsonPath("$.data.items[1].thumbnailUrl").value(nullValue()))
                .andExpect(jsonPath("$.data.items[1].images.length()").value(0));
    }

    private Account createActiveAccount(String email, AccountType type) {
        EmailIdentity identity = new EmailIdentity();
        identity.setEmail(email);
        identity.setAccountType(type);
        emailIdentityRepository.save(identity);

        Account account = new Account();
        account.setEmail(email);
        account.setAccountType(type);
        account.setPasswordHash("hashed-password");
        account.setDisplayName("Test " + type.name());
        account.setStatus(AccountStatus.ACTIVE);
        account.setEmailVerifiedAt(Instant.now());
        account.setMustChangePassword(false);
        return accountRepository.save(account);
    }
}
