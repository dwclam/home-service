package com.homeservice.chat.service;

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
import com.homeservice.catalog.repository.ServiceOfferingRepository;
import com.homeservice.chat.dto.request.ConversationSearchFilter;
import com.homeservice.chat.dto.request.OpenCustomerConversationRequest;
import com.homeservice.chat.dto.response.ConversationDetailResponse;
import com.homeservice.chat.dto.response.ConversationSummaryResponse;
import com.homeservice.chat.entity.Conversation;
import com.homeservice.chat.entity.Message;
import com.homeservice.chat.enums.ConversationType;
import com.homeservice.chat.repository.ConversationRepository;
import com.homeservice.chat.repository.MessageRepository;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.provider.entity.ProviderApplication;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.ProviderApplicationStatus;
import com.homeservice.provider.repository.ProviderApplicationRepository;
import com.homeservice.provider.repository.ProviderProfileRepository;
import com.homeservice.support.dto.request.CreateComplaintRequest;
import com.homeservice.support.dto.response.CustomerComplaintDetailResponse;
import com.homeservice.support.enums.ComplaintCategory;
import com.homeservice.support.service.ComplaintService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.ActiveProfiles;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

@SpringBootTest
@ActiveProfiles("test")
@DisplayName("UC 13 - Kiểm thử tích hợp CSDL: Mở phòng, Hộp thư & Chi tiết Chat Khách–NCC")
class CustomerConversationIntegrationTest {

    @Autowired
    private ProviderChatService providerChatService;

    @Autowired
    private ComplaintService complaintService;

    @Autowired
    private ConversationRepository conversationRepository;

    @Autowired
    private MessageRepository messageRepository;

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
    private ServiceOfferingRepository serviceOfferingRepository;

    @Autowired
    private BookingRepository bookingRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private Account customerA;
    private Account customerB;
    private ProviderProfile provider1; // ACTIVE, isVisible = true
    private ProviderProfile provider2; // ACTIVE, isVisible = true
    private ProviderProfile hiddenProvider; // ACTIVE, isVisible = false
    private ProviderProfile suspendedProvider; // SUSPENDED
    private Booking bookingOfAWithProv2;
    private Booking bookingOfAWithHiddenProv;

    @BeforeEach
    void setUp() {
        jdbcTemplate.execute("DELETE FROM admin_audit_logs");
        jdbcTemplate.execute("DELETE FROM messages");
        jdbcTemplate.execute("DELETE FROM conversations");
        jdbcTemplate.execute("DELETE FROM complaints");
        jdbcTemplate.execute("DELETE FROM booking_status_history");
        jdbcTemplate.execute("DELETE FROM payment_transactions");
        jdbcTemplate.execute("DELETE FROM bookings");

        customerA = createAccount("custA." + UUID.randomUUID() + "@nestify.vn", AccountType.CUSTOMER, "Nguyễn Văn A", AccountStatus.ACTIVE);
        customerB = createAccount("custB." + UUID.randomUUID() + "@nestify.vn", AccountType.CUSTOMER, "Trần Thị B", AccountStatus.ACTIVE);

        provider1 = createProvider("prov1." + UUID.randomUUID() + "@nestify.vn", "Điện Lạnh Bách Khoa", true, AccountStatus.ACTIVE);
        provider2 = createProvider("prov2." + UUID.randomUUID() + "@nestify.vn", "Dọn Dẹp An Tâm", true, AccountStatus.ACTIVE);
        hiddenProvider = createProvider("provHidden." + UUID.randomUUID() + "@nestify.vn", "Thợ Điện Nước Ẩn", false, AccountStatus.ACTIVE);
        suspendedProvider = createProvider("provSusp." + UUID.randomUUID() + "@nestify.vn", "Cơ Sở Tạm Khóa", true, AccountStatus.SUSPENDED);

        Category category = new Category();
        category.setName("Điện Lạnh");
        category.setSlug("dien-lanh-" + UUID.randomUUID());
        category.setIsActive(true);
        category = categoryRepository.save(category);

        ServiceOffering svc2 = createService(provider2, category, "Dọn dẹp nhà cửa");
        ServiceOffering svcHidden = createService(hiddenProvider, category, "Sửa đường ống nước");

        bookingOfAWithProv2 = createBooking("BK-CHAT-101-" + UUID.randomUUID().toString().substring(0, 6), customerA, provider2, svc2);
        bookingOfAWithHiddenProv = createBooking("BK-CHAT-102-" + UUID.randomUUID().toString().substring(0, 6), customerA, hiddenProvider, svcHidden);
    }

    @Test
    @DisplayName("DB Test 1: Mở hội thoại mới không cần bookingId -> lưu đúng bảng conversations và gọi lại lần 2 không tạo trùng")
    void shouldPersistSingleProviderConversationIdempotentlyInDatabase() {
        // Lần 1: tạo mới
        ConversationDetailResponse first = providerChatService.openCustomerConversation(
                customerA.getId(),
                OpenCustomerConversationRequest.builder().providerId(provider1.getAccountId()).build()
        );
        assertThat(first.getId()).isNotNull();
        assertThat(first.isCreated()).isTrue();
        assertThat(first.getType()).isEqualTo(ConversationType.PROVIDER);
        assertThat(first.isCanSendMessage()).isTrue();
        assertThat(first.getCounterpart().getBusinessName()).isEqualTo("Điện Lạnh Bách Khoa");

        // Verify TRỰC TIẾP bảng conversations qua SQL
        Map<String, Object> row = jdbcTemplate.queryForMap(
                "SELECT type, customer_id, provider_id, complaint_id FROM conversations WHERE id = ?",
                first.getId()
        );
        assertThat(row.get("type")).isEqualTo("PROVIDER");
        assertThat(((Number) row.get("customer_id")).longValue()).isEqualTo(customerA.getId());
        assertThat(((Number) row.get("provider_id")).longValue()).isEqualTo(provider1.getAccountId());
        assertThat(row.get("complaint_id")).isNull();

        // Lần 2: gọi lại đúng cặp -> idempotent, created = false, DB vẫn đúng 1 dòng
        ConversationDetailResponse second = providerChatService.openCustomerConversation(
                customerA.getId(),
                OpenCustomerConversationRequest.builder().providerId(provider1.getAccountId()).build()
        );
        assertThat(second.getId()).isEqualTo(first.getId());
        assertThat(second.isCreated()).isFalse();

        Integer countInDb = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM conversations WHERE type = 'PROVIDER' AND customer_id = ? AND provider_id = ?",
                Integer.class,
                customerA.getId(),
                provider1.getAccountId()
        );
        assertThat(countInDb).isEqualTo(1);
    }

    @Test
    @DisplayName("DB Test 2: Danh sách hộp thư lọc keyword/unreadOnly, đếm unreadCount chính xác và tách biệt tuyệt đối với phòng SUPPORT")
    void shouldListConversationsWithUnreadCountsAndIsolateFromSupportConversations() {
        // 1. Tạo 1 khiếu nại (sinh ra phòng SUPPORT trong cùng bảng conversations)
        CustomerComplaintDetailResponse complaint = complaintService.createComplaintByCustomer(
                customerA.getId(),
                CreateComplaintRequest.builder()
                        .category(ComplaintCategory.OTHER)
                        .subject("Hỏi về chính sách bảo hành")
                        .description("Tôi muốn hỏi thêm về chính sách bảo hành dịch vụ trên Nestify.")
                        .build()
        );
        Long supportConvId = complaint.getConversationId();

        // 2. Tạo 2 phòng chat PROVIDER cho customerA với provider1 & provider2
        ConversationDetailResponse conv1Res = providerChatService.openCustomerConversation(
                customerA.getId(),
                OpenCustomerConversationRequest.builder().providerId(provider1.getAccountId()).build()
        );
        ConversationDetailResponse conv2Res = providerChatService.openCustomerConversation(
                customerA.getId(),
                OpenCustomerConversationRequest.builder()
                        .providerId(provider2.getAccountId())
                        .bookingId(bookingOfAWithProv2.getId())
                        .build()
        );

        Conversation conv1 = conversationRepository.findById(conv1Res.getId()).orElseThrow();
        Conversation conv2 = conversationRepository.findById(conv2Res.getId()).orElseThrow();

        // Chèn tin nhắn vào DB:
        // conv1 có 2 tin chưa đọc từ provider1 (readAt = null) + 1 tin do customerA gửi
        saveMessage(conv1, customerA, null, "Chào shop, bên mình có làm cuối tuần không?", null);
        saveMessage(conv1, provider1.getAccount(), null, "Dạ có ạ, bên em làm cả T7 & CN.", null);
        saveMessage(conv1, provider1.getAccount(), null, "Anh cần đặt mấy giờ để em giữ lịch ạ?", null);

        // conv2 có 1 tin từ provider2 đã được đọc (readAt != null)
        saveMessage(conv2, provider2.getAccount(), bookingOfAWithProv2, "Bên em đã nhận đơn dọn dẹp của anh.", Instant.now());

        // Chỉnh updated_at bằng SQL để kiểm tra thứ tự sắp xếp updatedAt DESC
        jdbcTemplate.update("UPDATE conversations SET updated_at = ? WHERE id = ?",
                java.sql.Timestamp.from(Instant.parse("2026-12-03T10:00:00Z")), conv1.getId());
        jdbcTemplate.update("UPDATE conversations SET updated_at = ? WHERE id = ?",
                java.sql.Timestamp.from(Instant.parse("2026-12-03T11:00:00Z")), conv2.getId());

        // Kiểm tra hộp thư không lọc: chỉ trả 2 phòng PROVIDER (KHÔNG lẫn supportConvId), conv2 lên đầu vì mới hơn
        PageResponse<ConversationSummaryResponse> allPage = providerChatService.getCustomerConversations(
                customerA.getId(), ConversationSearchFilter.builder().build()
        );
        assertThat(allPage.getTotalElements()).isEqualTo(2);
        assertThat(allPage.getItems()).extracting(ConversationSummaryResponse::getId)
                .containsExactly(conv2.getId(), conv1.getId());
        assertThat(allPage.getItems().get(0).getUnreadCount()).isZero();
        assertThat(allPage.getItems().get(1).getUnreadCount()).isEqualTo(2L);
        assertThat(allPage.getItems().get(1).getLastMessagePreview())
                .isEqualTo("Anh cần đặt mấy giờ để em giữ lịch ạ?");

        // Lọc keyword = "bách khoa" (không phân biệt hoa/thường) -> chỉ trả conv1
        PageResponse<ConversationSummaryResponse> byKeyword = providerChatService.getCustomerConversations(
                customerA.getId(), ConversationSearchFilter.builder().keyword("bách khoa").build()
        );
        assertThat(byKeyword.getItems()).extracting(ConversationSummaryResponse::getId)
                .containsExactly(conv1.getId());

        // Lọc unreadOnly = true -> chỉ trả conv1 (2 tin chưa đọc)
        PageResponse<ConversationSummaryResponse> unreadOnly = providerChatService.getCustomerConversations(
                customerA.getId(), ConversationSearchFilter.builder().unreadOnly(true).build()
        );
        assertThat(unreadOnly.getItems()).extracting(ConversationSummaryResponse::getId)
                .containsExactly(conv1.getId());

        // Cố mở chi tiết phòng SUPPORT qua API PROVIDER -> 404 ResourceNotFoundException
        assertThrows(ResourceNotFoundException.class,
                () -> providerChatService.getCustomerConversationDetail(customerA.getId(), supportConvId));
    }

    @Test
    @DisplayName("DB Test 3: Kiểm tra NCC ẩn/SUSPENDED, IDOR & rollback sạch trên CSDL thật")
    void shouldEnforceVisibilitySuspendedAndIdorRulesInDatabase() {
        // 1. NCC ẩn (isVisible = false): customerB chưa từng đặt đơn -> bị chặn 400 & DB không sinh dòng
        assertThrows(BusinessException.class, () -> providerChatService.openCustomerConversation(
                customerB.getId(),
                OpenCustomerConversationRequest.builder().providerId(hiddenProvider.getAccountId()).build()
        ));
        Integer hiddenForBCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM conversations WHERE customer_id = ? AND provider_id = ?",
                Integer.class, customerB.getId(), hiddenProvider.getAccountId()
        );
        assertThat(hiddenForBCount).isZero();

        // customerA đã có booking với hiddenProvider -> mở thành công & DB có đúng 1 dòng
        ConversationDetailResponse hiddenForA = providerChatService.openCustomerConversation(
                customerA.getId(),
                OpenCustomerConversationRequest.builder().providerId(hiddenProvider.getAccountId()).build()
        );
        assertThat(hiddenForA.isCreated()).isTrue();
        assertThat(hiddenForA.isCanSendMessage()).isTrue();

        // 2. NCC bị SUSPENDED: mở phòng mới bị chặn 400 & DB có 0 dòng
        assertThrows(BusinessException.class, () -> providerChatService.openCustomerConversation(
                customerA.getId(),
                OpenCustomerConversationRequest.builder().providerId(suspendedProvider.getAccountId()).build()
        ));
        Integer suspCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM conversations WHERE provider_id = ?",
                Integer.class, suspendedProvider.getAccountId()
        );
        assertThat(suspCount).isZero();

        // 3. Nếu đã có phòng từ trước với provider1, sau đó provider1 bị SUSPENDED -> khách vẫn mở/xem được với canSendMessage = false
        ConversationDetailResponse conv1 = providerChatService.openCustomerConversation(
                customerA.getId(),
                OpenCustomerConversationRequest.builder().providerId(provider1.getAccountId()).build()
        );
        Account p1Acc = accountRepository.findById(provider1.getAccountId()).orElseThrow();
        p1Acc.setStatus(AccountStatus.SUSPENDED);
        p1Acc.setSuspendedAt(Instant.now());
        p1Acc.setSuspensionReason("Tạm khóa test chat");
        accountRepository.saveAndFlush(p1Acc);

        ConversationDetailResponse detailAfterSuspend = providerChatService.getCustomerConversationDetail(
                customerA.getId(), conv1.getId()
        );
        assertThat(detailAfterSuspend.isCanSendMessage()).isFalse();
        assertThat(detailAfterSuspend.getCannotSendReason()).isNotBlank();

        // 4. IDOR: customerB cố xem phòng của customerA hoặc mở bằng booking của customerA -> 403
        assertThrows(AccessDeniedException.class,
                () -> providerChatService.getCustomerConversationDetail(customerB.getId(), conv1.getId()));
        assertThrows(AccessDeniedException.class, () -> providerChatService.openCustomerConversation(
                customerB.getId(),
                OpenCustomerConversationRequest.builder()
                        .providerId(provider2.getAccountId())
                        .bookingId(bookingOfAWithProv2.getId())
                        .build()
        ));

        // 5. Truyền bookingId thuộc provider2 nhưng mở với provider1 -> 400 BusinessException
        assertThrows(BusinessException.class, () -> providerChatService.openCustomerConversation(
                customerA.getId(),
                OpenCustomerConversationRequest.builder()
                        .providerId(provider1.getAccountId())
                        .bookingId(bookingOfAWithProv2.getId())
                        .build()
        ));
    }

    private void saveMessage(Conversation conv, Account sender, Booking booking, String body, Instant readAt) {
        Message m = new Message();
        m.setConversation(conv);
        m.setSender(sender);
        m.setBooking(booking);
        m.setBody(body);
        m.setReadAt(readAt);
        m.setCreatedAt(Instant.now());
        messageRepository.saveAndFlush(m);
    }

    private Account createAccount(String email, AccountType type, String displayName, AccountStatus status) {
        EmailIdentity identity = emailIdentityRepository.save(new EmailIdentity(email, type));
        Account account = new Account();
        account.setEmail(email);
        account.setEmailIdentity(identity);
        account.setAccountType(type);
        account.setStatus(status);
        account.setPasswordHash("{noop}Password123!");
        account.setDisplayName(displayName);
        account.setPhone("09" + String.format("%08d", Math.abs(email.hashCode() % 100000000)));
        account.setEmailVerifiedAt(Instant.now());
        account.setMustChangePassword(false);
        if (status == AccountStatus.SUSPENDED) {
            account.setSuspendedAt(Instant.now());
            account.setSuspensionReason("Tạm khóa phục vụ kiểm thử");
        }
        return accountRepository.saveAndFlush(account);
    }

    private ProviderProfile createProvider(String email, String businessName, boolean visible, AccountStatus status) {
        Account acc = createAccount(email, AccountType.PROVIDER, businessName, status);
        ProviderApplication app = new ProviderApplication();
        app.setEmail(email);
        app.setApplicantName(businessName);
        app.setPhone(acc.getPhone());
        app.setBusinessName(businessName);
        app.setCity("Hà Nội");
        app.setDescription("Dịch vụ chuyên nghiệp");
        app.setDocumentUrl("https://example.com/cert.pdf");
        app.setStatus(ProviderApplicationStatus.APPROVED);
        app = providerApplicationRepository.saveAndFlush(app);

        ProviderProfile profile = new ProviderProfile();
        profile.setAccount(acc);
        profile.setApplication(app);
        profile.setBusinessName(businessName);
        profile.setCity("Hà Nội");
        profile.setIsVisible(visible);
        return providerProfileRepository.saveAndFlush(profile);
    }

    private ServiceOffering createService(ProviderProfile provider, Category category, String title) {
        ServiceOffering svc = new ServiceOffering();
        svc.setProvider(provider);
        svc.setCategory(category);
        svc.setTitle(title);
        svc.setDescription("Mô tả dịch vụ");
        svc.setStatus(ServiceStatus.PUBLISHED);
        svc.setBasePriceVnd(250000L);
        svc.setDurationMinutes(60);
        return serviceOfferingRepository.saveAndFlush(svc);
    }

    private Booking createBooking(String code, Account customer, ProviderProfile provider, ServiceOffering service) {
        Instant startsAt = Instant.now().plus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        Booking b = new Booking();
        b.setBookingCode(code);
        b.setClientRequestKey(UUID.randomUUID());
        b.setCustomer(customer);
        b.setProvider(provider);
        b.setService(service);
        b.setServiceTitleSnapshot(service.getTitle());
        b.setDurationMinutesSnapshot(service.getDurationMinutes());
        b.setRecipientName(customer.getDisplayName());
        b.setRecipientPhone(customer.getPhone());
        b.setAddressLine("Số 1 Đại Cồ Việt");
        b.setCity("Hà Nội");
        b.setStartsAt(startsAt);
        b.setEndsAt(startsAt.plus(1, ChronoUnit.HOURS));
        b.setRequestExpiresAt(Instant.now().plus(1, ChronoUnit.HOURS));
        b.setStatus(BookingStatus.CONFIRMED);
        b.setSettlementStatus(SettlementStatus.DRAFT);
        b.setTotalAmountVnd(250000L);
        b.setDepositPercent(30);
        b.setDepositAmountVnd(75000L);
        b.setBalanceAmountVnd(175000L);
        b.setPlatformFeePercent(20);
        b.setCancelCutoffMinutes(30);
        b.setEarlyRefundPercent(50);
        b.setLateRefundPercent(0);
        b.setProviderRefundPercent(100);
        b.setSystemRefundPercent(100);
        return bookingRepository.saveAndFlush(b);
    }
}
