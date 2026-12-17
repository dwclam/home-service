package com.homeservice.service;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.repository.EmailIdentityRepository;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.enums.SettlementStatus;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.catalog.entity.Category;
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
import com.homeservice.review.entity.Review;
import com.homeservice.review.enums.ReviewStatus;
import com.homeservice.review.repository.ReviewRepository;
import com.homeservice.service.repository.ServiceRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:nestify-service-social-proof;MODE=PostgreSQL;DB_CLOSE_DELAY=-1"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
@DisplayName("P1 - Kiểm thử điểm sao, số đơn hoàn thành, sắp xếp RATING_DESC/POPULAR_DESC & đánh giá công khai theo dịch vụ")
class ServiceSocialProofIntegrationTests {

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
    private BookingRepository bookingRepository;

    @Autowired
    private ReviewRepository reviewRepository;

    private ProviderProfile provider;
    private Account customer1;
    private Account customer2;
    private ServiceOffering highRatedService;
    private ServiceOffering popularService;
    private ServiceOffering newService;

    @BeforeEach
    void setUp() {
        reviewRepository.deleteAll();
        bookingRepository.deleteAll();
        serviceRepository.deleteAll();
        categoryRepository.deleteAll();
        providerProfileRepository.deleteAll();
        providerApplicationRepository.deleteAll();
        accountRepository.deleteAll();
        emailIdentityRepository.deleteAll();

        Account providerAcc = createActiveAccount("p1-provider@example.test", "Điện Lạnh Bách Khoa", AccountType.PROVIDER);
        customer1 = createActiveAccount("p1-cust1@example.test", "Trần Thu Hà", AccountType.CUSTOMER);
        customer2 = createActiveAccount("p1-cust2@example.test", "Lê Quang Minh", AccountType.CUSTOMER);

        ProviderApplication app = new ProviderApplication();
        app.setEmail(providerAcc.getEmail());
        app.setApplicantName("Nguyễn Minh Tuấn");
        app.setPhone("0912345678");
        app.setBusinessName("Điện Lạnh Bách Khoa");
        app.setCity("Hà Nội");
        app.setDescription("Chuyên điện lạnh và vệ sinh");
        app.setDocumentUrl("https://drive.google.com/drive/folders/demo");
        app.setStatus(ProviderApplicationStatus.APPROVED);
        app.setEmailVerifiedAt(Instant.now());
        app.setDecidedAt(Instant.now());
        app.setCredentialsEmailStatus(CredentialsEmailStatus.SENT);
        app = providerApplicationRepository.save(app);

        provider = new ProviderProfile();
        provider.setAccount(providerAcc);
        provider.setApplication(app);
        provider.setBusinessName("Điện Lạnh Bách Khoa");
        provider.setCity("Hà Nội");
        provider.setIsVisible(true);
        provider.setBankVerificationStatus(BankVerificationStatus.NOT_PROVIDED);
        provider = providerProfileRepository.save(provider);

        Category category = new Category();
        category.setName("Vệ sinh");
        category.setSlug("ve-sinh-p1-test");
        category.setSortOrder(1);
        category.setIsActive(true);
        category = categoryRepository.save(category);

        // Service 1: 1 đơn COMPLETED, 1 review VISIBLE 5 sao (+ 1 review HIDDEN 1 sao không được tính, + 1 đơn CANCELLED không tính)
        highRatedService = createService(category, "Vệ sinh điều hòa cao cấp", 300_000L, 90);
        Booking bHigh1 = createBooking(highRatedService, customer1, BookingStatus.COMPLETED);
        createReview(bHigh1, 5, "Làm cực kỳ sạch và đúng giờ!", ReviewStatus.VISIBLE);
        Booking bHigh2 = createBooking(highRatedService, customer2, BookingStatus.CANCELLED);
        createReview(bHigh2, 1, "Bình luận vi phạm đã bị ẩn", ReviewStatus.HIDDEN);

        // Service 2: 3 đơn COMPLETED, 2 review VISIBLE (4 sao + 3 sao => avg 3.5) -> phổ biến nhất nhưng sao thấp hơn Service 1
        popularService = createService(category, "Dọn nhà tiêu chuẩn", 200_000L, 120);
        Booking bPop1 = createBooking(popularService, customer1, BookingStatus.COMPLETED);
        Booking bPop2 = createBooking(popularService, customer2, BookingStatus.COMPLETED);
        createBooking(popularService, customer1, BookingStatus.COMPLETED);
        createReview(bPop1, 4, "Sạch sẽ, thái độ tốt", ReviewStatus.VISIBLE);
        createReview(bPop2, 3, "Tạm ổn, đến hơi trễ 10 phút", ReviewStatus.VISIBLE);

        // Service 3: 0 đơn, 0 review -> dịch vụ mới
        newService = createService(category, "Giặt thảm văn phòng", 450_000L, 150);
    }

    @Test
    @DisplayName("Sắp xếp RATING_DESC, POPULAR_DESC & lọc minRating=4 hoạt động chính xác và chỉ tính review VISIBLE + đơn COMPLETED")
    void searchSupportsSocialProofAggregationSortingAndMinRatingFilter() throws Exception {
        // RATING_DESC: highRatedService (5.0) -> popularService (3.5) -> newService (null)
        mvc.perform(get("/api/public/services").param("sort", "RATING_DESC"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items", hasSize(3)))
                .andExpect(jsonPath("$.data.items[0].id").value(highRatedService.getId()))
                .andExpect(jsonPath("$.data.items[0].averageRating").value(5.0))
                .andExpect(jsonPath("$.data.items[0].reviewCount").value(1))
                .andExpect(jsonPath("$.data.items[0].completedBookingCount").value(1))
                .andExpect(jsonPath("$.data.items[1].id").value(popularService.getId()))
                .andExpect(jsonPath("$.data.items[1].averageRating").value(3.5))
                .andExpect(jsonPath("$.data.items[1].reviewCount").value(2))
                .andExpect(jsonPath("$.data.items[1].completedBookingCount").value(3))
                .andExpect(jsonPath("$.data.items[2].id").value(newService.getId()))
                .andExpect(jsonPath("$.data.items[2].averageRating").value(nullValue()))
                .andExpect(jsonPath("$.data.items[2].reviewCount").value(0))
                .andExpect(jsonPath("$.data.items[2].completedBookingCount").value(0));

        // POPULAR_DESC: popularService (3 completed) -> highRatedService (1 completed) -> newService (0)
        mvc.perform(get("/api/public/services").param("sort", "POPULAR_DESC"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].id").value(popularService.getId()))
                .andExpect(jsonPath("$.data.items[1].id").value(highRatedService.getId()))
                .andExpect(jsonPath("$.data.items[2].id").value(newService.getId()));

        // minRating=4: chỉ trả về highRatedService (5.0 >= 4)
        mvc.perform(get("/api/public/services").param("minRating", "4"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items", hasSize(1)))
                .andExpect(jsonPath("$.data.items[0].id").value(highRatedService.getId()));
    }

    @Test
    @DisplayName("Chi tiết dịch vụ trả về ratingBreakdown và GET /api/public/services/{id}/reviews chỉ trả review VISIBLE + lọc theo sao")
    void detailAndPublicReviewsReturnVisibleReviewsOnly() throws Exception {
        // Detail của popularService
        mvc.perform(get("/api/public/services/" + popularService.getId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.averageRating").value(3.5))
                .andExpect(jsonPath("$.data.reviewCount").value(2))
                .andExpect(jsonPath("$.data.completedBookingCount").value(3))
                .andExpect(jsonPath("$.data.ratingBreakdown.4").value(1))
                .andExpect(jsonPath("$.data.ratingBreakdown.3").value(1))
                .andExpect(jsonPath("$.data.ratingBreakdown.5").value(0));

        // Public reviews của highRatedService: chỉ trả về 1 review VISIBLE (loại bỏ review HIDDEN)
        mvc.perform(get("/api/public/services/" + highRatedService.getId() + "/reviews"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items", hasSize(1)))
                .andExpect(jsonPath("$.data.items[0].rating").value(5))
                .andExpect(jsonPath("$.data.items[0].customerName").value("Trần Thu Hà"))
                .andExpect(jsonPath("$.data.items[0].comment").value("Làm cực kỳ sạch và đúng giờ!"));

        // Lọc theo rating=4 trên popularService
        mvc.perform(get("/api/public/services/" + popularService.getId() + "/reviews")
                        .param("rating", "4"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items", hasSize(1)))
                .andExpect(jsonPath("$.data.items[0].rating").value(4));
    }

    private Account createActiveAccount(String email, String displayName, AccountType type) {
        emailIdentityRepository.save(new EmailIdentity(email, type));
        Account account = new Account();
        account.setEmail(email);
        account.setAccountType(type);
        account.setPasswordHash("$2a$10$7EqJtq98hPqEX7fNZaFWoOHi6M1Q6nB8A9z1qS0vM1p1R1z2Q3w4e");
        account.setDisplayName(displayName);
        account.setPhone("0900000001");
        account.setStatus(AccountStatus.ACTIVE);
        account.setEmailVerifiedAt(Instant.now());
        account.setMustChangePassword(false);
        return accountRepository.save(account);
    }

    private ServiceOffering createService(Category category, String title, long price, int duration) {
        ServiceOffering s = new ServiceOffering();
        s.setProvider(provider);
        s.setCategory(category);
        s.setTitle(title);
        s.setDescription("Mô tả cho " + title);
        s.setBasePriceVnd(price);
        s.setDurationMinutes(duration);
        s.setStatus(ServiceStatus.PUBLISHED);
        return serviceRepository.save(s);
    }

    private Booking createBooking(ServiceOffering service, Account customer, BookingStatus status) {
        Instant start = Instant.now().minus(2, ChronoUnit.DAYS);
        Instant end = start.plus(service.getDurationMinutes(), ChronoUnit.MINUTES);
        Booking b = new Booking();
        b.setBookingCode("BK-P1-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase());
        b.setClientRequestKey(UUID.randomUUID());
        b.setCustomer(customer);
        b.setProvider(provider);
        b.setService(service);
        b.setServiceTitleSnapshot(service.getTitle());
        b.setDurationMinutesSnapshot(service.getDurationMinutes());
        b.setRecipientName(customer.getDisplayName());
        b.setRecipientPhone("0901234567");
        b.setAddressLine("15 Lê Thanh Nghị");
        b.setWard("Bách Khoa");
        b.setCity("Hà Nội");
        b.setStartsAt(start);
        b.setEndsAt(end);
        b.setRequestExpiresAt(start.minus(1, ChronoUnit.HOURS));
        b.setStatus(status);
        b.setTotalAmountVnd(service.getBasePriceVnd());
        b.setDepositPercent(30);
        b.setDepositAmountVnd(service.getBasePriceVnd() * 30 / 100);
        b.setBalanceAmountVnd(service.getBasePriceVnd() - b.getDepositAmountVnd());
        b.setPlatformFeePercent(20);
        b.setSettlementStatus(SettlementStatus.DRAFT);
        return bookingRepository.save(b);
    }

    private void createReview(Booking booking, int rating, String comment, ReviewStatus status) {
        Review r = new Review();
        r.setBooking(booking);
        r.setRating(rating);
        r.setComment(comment);
        r.setStatus(status);
        reviewRepository.save(r);
    }
}
