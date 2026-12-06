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
import com.homeservice.chat.dto.request.OpenProviderConversationRequest;
import com.homeservice.chat.dto.request.SendMessageRequest;
import com.homeservice.chat.dto.response.ConversationDetailResponse;
import com.homeservice.chat.dto.response.ConversationSummaryResponse;
import com.homeservice.chat.dto.response.MarkConversationReadResponse;
import com.homeservice.chat.dto.response.MessagePageResponse;
import com.homeservice.chat.dto.response.MessageResponse;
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
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

@SpringBootTest
@ActiveProfiles("test")
@DisplayName("UC 24 - Kiểm thử tích hợp CSDL (Chặng 1): NCC mở phòng, Hộp thư & Chi tiết Chat Khách–NCC")
class ProviderConversationIntegrationTest {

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
    private Account suspendedCustomer;
    private Account adminAccount;
    private ProviderProfile provider1;
    private ProviderProfile provider2;
    private ProviderProfile suspendedProvider;
    private ProviderProfile mustChangePwdProvider;
    private Booking bookingOfAWithProv1;
    private Booking bookingOfBWithProv2;

    @BeforeEach
    void setUp() {
        jdbcTemplate.execute("DELETE FROM admin_audit_logs");
        jdbcTemplate.execute("DELETE FROM messages");
        jdbcTemplate.execute("DELETE FROM conversations");
        jdbcTemplate.execute("DELETE FROM complaints");
        jdbcTemplate.execute("DELETE FROM booking_status_history");
        jdbcTemplate.execute("DELETE FROM payment_transactions");
        jdbcTemplate.execute("DELETE FROM bookings");

        customerA = createAccount("uc24.custA." + UUID.randomUUID() + "@nestify.vn", AccountType.CUSTOMER, "Nguyễn Văn An", "0912345601", AccountStatus.ACTIVE, false);
        customerB = createAccount("uc24.custB." + UUID.randomUUID() + "@nestify.vn", AccountType.CUSTOMER, "Lê Thị Bình", "0988776655", AccountStatus.ACTIVE, false);
        suspendedCustomer = createAccount("uc24.custSusp." + UUID.randomUUID() + "@nestify.vn", AccountType.CUSTOMER, "Khách Tạm Khóa", "0900112233", AccountStatus.SUSPENDED, false);
        adminAccount = createAccount("uc24.admin." + UUID.randomUUID() + "@nestify.vn", AccountType.ADMIN, "Admin Hệ Thống", "0999888777", AccountStatus.ACTIVE, false);

        provider1 = createProvider("uc24.prov1." + UUID.randomUUID() + "@nestify.vn", "Điện Lạnh Bách Khoa", true, AccountStatus.ACTIVE, false);
        provider2 = createProvider("uc24.prov2." + UUID.randomUUID() + "@nestify.vn", "Dọn Dẹp Sạch Đẹp", true, AccountStatus.ACTIVE, false);
        suspendedProvider = createProvider("uc24.provSusp." + UUID.randomUUID() + "@nestify.vn", "NCC Đang Khóa", true, AccountStatus.SUSPENDED, false);
        mustChangePwdProvider = createProvider("uc24.provPwd." + UUID.randomUUID() + "@nestify.vn", "NCC Chưa Đổi MK", true, AccountStatus.ACTIVE, true);

        Category category = new Category();
        category.setName("Điện Nước UC24");
        category.setSlug("dien-nuoc-uc24-" + UUID.randomUUID());
        category.setIsActive(true);
        category = categoryRepository.save(category);

        ServiceOffering svc1 = createService(provider1, category, "Vệ sinh máy lạnh");
        ServiceOffering svc2 = createService(provider2, category, "Tổng vệ sinh căn hộ");

        bookingOfAWithProv1 = createBooking("BK-UC24-101-" + UUID.randomUUID().toString().substring(0, 6), customerA, provider1, svc1);
        bookingOfBWithProv2 = createBooking("BK-UC24-102-" + UUID.randomUUID().toString().substring(0, 6), customerB, provider2, svc2);
    }

    @Test
    @DisplayName("DB Test 1: NCC mở hội thoại trực tiếp bằng customerId (không cần bookingId) -> lưu đúng DB & dùng chung phòng duy nhất với phía Khách")
    void shouldOpenConversationByCustomerIdWithoutBookingAndShareSingleRoomWithCustomer() {
        // 1. NCC 1 mở phòng chat với Khách B mà KHÔNG hề có đơn đặt lịch nào giữa 2 bên
        ConversationDetailResponse openedByProvider = providerChatService.openProviderConversation(
                provider1.getAccountId(),
                OpenProviderConversationRequest.builder().customerId(customerB.getId()).build()
        );

        assertThat(openedByProvider.getId()).isNotNull();
        assertThat(openedByProvider.isCreated()).isTrue();
        assertThat(openedByProvider.getType()).isEqualTo(ConversationType.PROVIDER);
        assertThat(openedByProvider.isCanSendMessage()).isTrue();
        assertThat(openedByProvider.getCounterpart().getAccountId()).isEqualTo(customerB.getId());
        assertThat(openedByProvider.getCounterpart().getAccountType()).isEqualTo(AccountType.CUSTOMER);
        assertThat(openedByProvider.getCounterpart().getDisplayName()).isEqualTo("Lê Thị Bình");
        assertThat(openedByProvider.getCounterpart().getPhone()).isEqualTo("0988776655");
        assertThat(openedByProvider.getCounterpart().getBusinessName()).isNull();

        // Kiểm tra TRỰC TIẾP bảng conversations bằng SQL
        Map<String, Object> dbRow = jdbcTemplate.queryForMap(
                "SELECT type, customer_id, provider_id, complaint_id FROM conversations WHERE id = ?",
                openedByProvider.getId()
        );
        assertThat(dbRow.get("TYPE")).isEqualTo("PROVIDER");
        assertThat(((Number) dbRow.get("CUSTOMER_ID")).longValue()).isEqualTo(customerB.getId());
        assertThat(((Number) dbRow.get("PROVIDER_ID")).longValue()).isEqualTo(provider1.getAccountId());
        assertThat(dbRow.get("COMPLAINT_ID")).isNull();

        // 2. NCC gọi lại lần 2 -> idempotent (created = false)
        ConversationDetailResponse secondCall = providerChatService.openProviderConversation(
                provider1.getAccountId(),
                OpenProviderConversationRequest.builder().customerId(customerB.getId()).build()
        );
        assertThat(secondCall.getId()).isEqualTo(openedByProvider.getId());
        assertThat(secondCall.isCreated()).isFalse();

        // 3. Khách B mở hội thoại chiều ngược lại (UC 13) -> trả về ĐÚNG cùng 1 phòng chat duy nhất!
        ConversationDetailResponse openedByCustomer = providerChatService.openCustomerConversation(
                customerB.getId(),
                OpenCustomerConversationRequest.builder().providerId(provider1.getAccountId()).build()
        );
        assertThat(openedByCustomer.getId()).isEqualTo(openedByProvider.getId());
        assertThat(openedByCustomer.isCreated()).isFalse();

        Integer totalCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM conversations WHERE customer_id = ? AND provider_id = ? AND type = 'PROVIDER'",
                Integer.class,
                customerB.getId(),
                provider1.getAccountId()
        );
        assertThat(totalCount).isEqualTo(1);
    }

    @Test
    @DisplayName("DB Test 2: NCC mở hội thoại chỉ bằng bookingId -> tự suy ra khách; chặn thiếu tham số, IDOR đơn, sai cặp, sai role và ProviderAccountGuard (403)")
    void shouldInferCustomerFromBookingAndEnforceSecurityGuardsInDatabase() {
        // 1. Chỉ truyền bookingId (customerId = null) -> tự suy ra customerA
        ConversationDetailResponse openedFromBooking = providerChatService.openProviderConversation(
                provider1.getAccountId(),
                OpenProviderConversationRequest.builder().bookingId(bookingOfAWithProv1.getId()).build()
        );
        assertThat(openedFromBooking.isCreated()).isTrue();
        assertThat(openedFromBooking.getCounterpart().getAccountId()).isEqualTo(customerA.getId());
        assertThat(openedFromBooking.getCounterpart().getDisplayName()).isEqualTo("Nguyễn Văn An");

        // 2. Thiếu cả customerId lẫn bookingId -> 400 BusinessException
        assertThrows(BusinessException.class, () -> providerChatService.openProviderConversation(
                provider1.getAccountId(), new OpenProviderConversationRequest()));

        // 3. Truyền bookingId thuộc NCC khác (provider2) -> 403 AccessDeniedException
        assertThrows(AccessDeniedException.class, () -> providerChatService.openProviderConversation(
                provider1.getAccountId(),
                OpenProviderConversationRequest.builder().bookingId(bookingOfBWithProv2.getId()).build()));

        // 4. Truyền đồng thời bookingId (thuộc customerA) nhưng customerId là customerB -> 400 BusinessException
        assertThrows(BusinessException.class, () -> providerChatService.openProviderConversation(
                provider1.getAccountId(),
                OpenProviderConversationRequest.builder()
                        .customerId(customerB.getId())
                        .bookingId(bookingOfAWithProv1.getId())
                        .build()));

        // 5. Truyền customerId nhưng tài khoản là ADMIN/PROVIDER -> 400 BusinessException
        assertThrows(BusinessException.class, () -> providerChatService.openProviderConversation(
                provider1.getAccountId(),
                OpenProviderConversationRequest.builder().customerId(adminAccount.getId()).build()));

        // 6. Khách đang SUSPENDED khi chưa có hội thoại cũ -> chặn tạo mới 400 BusinessException
        assertThrows(BusinessException.class, () -> providerChatService.openProviderConversation(
                provider1.getAccountId(),
                OpenProviderConversationRequest.builder().customerId(suspendedCustomer.getId()).build()));

        // 7. NCC bị SUSPENDED hoặc mustChangePassword = true -> ProviderAccountGuard chặn 403 trên cả 3 API
        assertThrows(AccessDeniedException.class, () -> providerChatService.openProviderConversation(
                suspendedProvider.getAccountId(),
                OpenProviderConversationRequest.builder().customerId(customerA.getId()).build()));
        assertThrows(AccessDeniedException.class, () -> providerChatService.getProviderConversations(
                mustChangePwdProvider.getAccountId(), new ConversationSearchFilter()));
        assertThrows(AccessDeniedException.class, () -> providerChatService.getProviderConversationDetail(
                suspendedProvider.getAccountId(), openedFromBooking.getId()));
    }

    @Test
    @DisplayName("DB Test 3: Hộp thư NCC (API #8) sắp xếp updatedAt DESC, tìm theo tên & SĐT khách, lọc unreadOnly, không lộ phòng NCC khác hay SUPPORT")
    void shouldFilterSearchAndSortProviderInboxAccurately() {
        // Phòng 1: provider1 <-> customerA (cũ hơn, không có tin chưa đọc từ khách)
        Conversation convWithA = createConversationEntity(customerA, provider1, Instant.now().minusSeconds(120));
        saveMessage(convWithA, provider1.getAccount(), "Anh gửi báo giá nhé", null); // tin do chính NCC gửi -> unreadCount của NCC = 0!

        // Phòng 2: provider1 <-> customerB (mới hơn, có 2 tin chưa đọc từ khách B)
        Conversation convWithB = createConversationEntity(customerB, provider1, Instant.now().minusSeconds(10));
        saveMessage(convWithB, customerB, "Anh ơi dọn nhà thứ 7 còn lịch không?", null);
        saveMessage(convWithB, customerB, "Nhà em ở Cầu Giấy ạ", null);

        // Phòng của provider2 (không được lộ sang hộp thư provider1)
        createConversationEntity(customerA, provider2, Instant.now());

        // Phòng SUPPORT của customerA (tuyệt đối không được lộ vào hộp thư PROVIDER)
        CustomerComplaintDetailResponse complaint = complaintService.createComplaintByCustomer(
                customerA.getId(),
                CreateComplaintRequest.builder()
                        .bookingId(bookingOfAWithProv1.getId())
                        .category(ComplaintCategory.SERVICE)
                        .subject("Hỏi về hóa đơn dịch vụ")
                        .description("Nhờ hệ thống xuất thông tin chi tiết đơn hàng giúp tôi.")
                        .build()
        );

        // 1. Lấy toàn bộ hộp thư của provider1 -> 2 phòng theo thứ tự [convWithB, convWithA]
        PageResponse<ConversationSummaryResponse> allPage = providerChatService.getProviderConversations(
                provider1.getAccountId(), new ConversationSearchFilter()
        );
        assertThat(allPage.getTotalElements()).isEqualTo(2);
        assertThat(allPage.getItems()).extracting(ConversationSummaryResponse::getId)
                .containsExactly(convWithB.getId(), convWithA.getId());
        assertThat(allPage.getItems().get(0).getUnreadCount()).isEqualTo(2L);
        assertThat(allPage.getItems().get(0).getLastMessagePreview()).isEqualTo("Nhà em ở Cầu Giấy ạ");
        assertThat(allPage.getItems().get(1).getUnreadCount()).isZero();

        // 2. Tìm kiếm keyword theo SĐT khách ("091234") -> chỉ khớp customerA
        PageResponse<ConversationSummaryResponse> byPhone = providerChatService.getProviderConversations(
                provider1.getAccountId(),
                ConversationSearchFilter.builder().keyword("091234").build()
        );
        assertThat(byPhone.getItems()).hasSize(1);
        assertThat(byPhone.getItems().get(0).getId()).isEqualTo(convWithA.getId());

        // 3. Tìm kiếm keyword theo tên khách ("thị bình") -> chỉ khớp customerB
        PageResponse<ConversationSummaryResponse> byName = providerChatService.getProviderConversations(
                provider1.getAccountId(),
                ConversationSearchFilter.builder().keyword("thị bình").build()
        );
        assertThat(byName.getItems()).hasSize(1);
        assertThat(byName.getItems().get(0).getId()).isEqualTo(convWithB.getId());

        // 4. Lọc unreadOnly = true -> chỉ trả convWithB (vì convWithA chỉ có tin của chính NCC gửi)
        PageResponse<ConversationSummaryResponse> unreadOnly = providerChatService.getProviderConversations(
                provider1.getAccountId(),
                ConversationSearchFilter.builder().unreadOnly(true).build()
        );
        assertThat(unreadOnly.getItems()).extracting(ConversationSummaryResponse::getId)
                .containsExactly(convWithB.getId());

        // 5. Phòng SUPPORT không bao giờ truy cập được từ API #9 (trả 404)
        assertThrows(ResourceNotFoundException.class, () -> providerChatService.getProviderConversationDetail(
                provider1.getAccountId(), complaint.getConversationId()));
    }

    @Test
    @DisplayName("DB Test 4: Chi tiết hội thoại NCC (API #9) & Mở lại phòng cũ khi khách sau đó bị SUSPENDED -> cho đọc lịch sử nhưng canSendMessage=false; chặn IDOR NCC khác")
    void shouldAllowReadingExistingConversationWhenCustomerSuspendedAndBlockIdor() {
        ConversationDetailResponse created = providerChatService.openProviderConversation(
                provider1.getAccountId(),
                OpenProviderConversationRequest.builder().customerId(customerA.getId()).build()
        );
        Conversation convEntity = conversationRepository.findById(created.getId()).orElseThrow();
        saveMessage(convEntity, customerA, "Tin nhắn trước khi tài khoản khách bị khóa", null);

        // Sau đó khách A bị khóa tài khoản (thỏa CK_ACCOUNTS_SUSPENDED_DETAILS)
        customerA.setStatus(AccountStatus.SUSPENDED);
        customerA.setSuspendedAt(Instant.now());
        customerA.setSuspensionReason("Vi phạm quy chế đặt lịch");
        accountRepository.saveAndFlush(customerA);

        // 1. NCC xem chi tiết API #9 -> vẫn đọc được lịch sử, unreadCount = 1, nhưng canSendMessage = false
        ConversationDetailResponse detail = providerChatService.getProviderConversationDetail(
                provider1.getAccountId(), created.getId()
        );
        assertThat(detail.getId()).isEqualTo(created.getId());
        assertThat(detail.getUnreadCount()).isEqualTo(1L);
        assertThat(detail.isCanSendMessage()).isFalse();
        assertThat(detail.getCannotSendReason()).contains("khách hàng hiện không còn hoạt động");

        // 2. NCC gọi API #7 mở lại phòng cũ -> vẫn trả về phòng cũ (created = false, canSendMessage = false)
        ConversationDetailResponse reopened = providerChatService.openProviderConversation(
                provider1.getAccountId(),
                OpenProviderConversationRequest.builder().customerId(customerA.getId()).build()
        );
        assertThat(reopened.getId()).isEqualTo(created.getId());
        assertThat(reopened.isCreated()).isFalse();
        assertThat(reopened.isCanSendMessage()).isFalse();

        // 3. NCC 2 cố xem phòng chat của NCC 1 -> 403 AccessDeniedException (chặn IDOR)
        assertThrows(AccessDeniedException.class, () -> providerChatService.getProviderConversationDetail(
                provider2.getAccountId(), created.getId()));
    }

    @Test
    @DisplayName("DB Test 5: Lịch sử tin nhắn phía NCC (API #10) - Phân trang cursor beforeId, polling afterId, thứ tự id ASC, chặn trùng cursor, IDOR & SUPPORT")
    void shouldPaginateAndPollProviderMessagesAccuratelyInDatabase() {
        Conversation conv = createConversationEntity(customerA, provider1, Instant.now().minusSeconds(60));
        Message m1 = saveMessageReturn(conv, customerA, bookingOfAWithProv1, "Tin 1: Hỏi lịch sửa điều hòa", null);
        Message m2 = saveMessageReturn(conv, provider1.getAccount(), null, "Tin 2: Bên anh còn lịch sáng mai", null);
        Message m3 = saveMessageReturn(conv, customerA, null, "Tin 3: Vậy chốt 9h sáng mai nhé", null);
        Message m4 = saveMessageReturn(conv, provider1.getAccount(), bookingOfAWithProv1, "Tin 4: Dạ đã xác nhận đơn ạ", null);

        // 1. Tải 2 tin mới nhất -> [m3, m4] theo id ASC, hasMore = true, nextBeforeId = m3.id
        MessagePageResponse latestPage = providerChatService.getProviderMessages(
                provider1.getAccountId(), conv.getId(), null, null, 2
        );
        assertThat(latestPage.isCanSendMessage()).isTrue();
        assertThat(latestPage.isHasMore()).isTrue();
        assertThat(latestPage.getNextBeforeId()).isEqualTo(m3.getId());
        assertThat(latestPage.getLastMessageId()).isEqualTo(m4.getId());
        assertThat(latestPage.getItems()).extracting(MessageResponse::getId)
                .containsExactly(m3.getId(), m4.getId());
        assertThat(latestPage.getItems().get(1).getBookingCode()).isEqualTo(bookingOfAWithProv1.getBookingCode());

        // 2. Tải ngược bằng beforeId = m3.id -> [m1, m2], hasMore = false
        MessagePageResponse olderPage = providerChatService.getProviderMessages(
                provider1.getAccountId(), conv.getId(), m3.getId(), null, 2
        );
        assertThat(olderPage.isHasMore()).isFalse();
        assertThat(olderPage.getNextBeforeId()).isNull();
        assertThat(olderPage.getItems()).extracting(MessageResponse::getId)
                .containsExactly(m1.getId(), m2.getId());

        // 3. Polling tin mới hơn afterId = m2.id -> [m3, m4]
        MessagePageResponse polledPage = providerChatService.getProviderMessages(
                provider1.getAccountId(), conv.getId(), null, m2.getId(), 10
        );
        assertThat(polledPage.getItems()).extracting(MessageResponse::getId)
                .containsExactly(m3.getId(), m4.getId());
        assertThat(polledPage.getLastMessageId()).isEqualTo(m4.getId());

        // 4. Chặn truyền đồng thời beforeId & afterId (400), chặn IDOR NCC khác (403) và NCC bị khóa (403)
        assertThrows(BusinessException.class, () -> providerChatService.getProviderMessages(
                provider1.getAccountId(), conv.getId(), m3.getId(), m1.getId(), 10));
        assertThrows(AccessDeniedException.class, () -> providerChatService.getProviderMessages(
                provider2.getAccountId(), conv.getId(), null, null, 10));
        assertThrows(AccessDeniedException.class, () -> providerChatService.getProviderMessages(
                suspendedProvider.getAccountId(), conv.getId(), null, null, 10));
    }

    @Test
    @DisplayName("DB Test 6: NCC gửi tin nhắn (API #11) kèm bookingId -> lưu đúng bảng messages, cập nhật conversations.updated_at, tăng unread phía Khách & chặn sai cặp/khách khóa")
    void shouldPersistProviderMessageUpdateConversationTimestampAndValidateBookingPair() {
        Instant initialTime = Instant.now().minusSeconds(300);
        Conversation conv = createConversationEntity(customerA, provider1, initialTime);

        // 1. NCC 1 gửi tin đính kèm đơn đúng cặp (customerA, provider1)
        MessageResponse sent = providerChatService.sendProviderMessage(
                provider1.getAccountId(),
                conv.getId(),
                SendMessageRequest.builder()
                        .body("  Anh đã chuẩn bị đủ vật tư bảo dưỡng máy lạnh rồi nhé!  ")
                        .bookingId(bookingOfAWithProv1.getId())
                        .build()
        );

        assertThat(sent.getId()).isNotNull();
        assertThat(sent.getSenderId()).isEqualTo(provider1.getAccountId());
        assertThat(sent.getSenderType()).isEqualTo(AccountType.PROVIDER);
        assertThat(sent.getBookingId()).isEqualTo(bookingOfAWithProv1.getId());
        assertThat(sent.getBookingCode()).isEqualTo(bookingOfAWithProv1.getBookingCode());
        assertThat(sent.getBody()).isEqualTo("Anh đã chuẩn bị đủ vật tư bảo dưỡng máy lạnh rồi nhé!");
        assertThat(sent.getReadAt()).isNull();

        // Xác minh TRỰC TIẾP bảng messages & conversations bằng SQL
        Map<String, Object> msgRow = jdbcTemplate.queryForMap(
                "SELECT conversation_id, sender_id, booking_id, body, read_at FROM messages WHERE id = ?",
                sent.getId()
        );
        assertThat(((Number) msgRow.get("CONVERSATION_ID")).longValue()).isEqualTo(conv.getId());
        assertThat(((Number) msgRow.get("SENDER_ID")).longValue()).isEqualTo(provider1.getAccountId());
        assertThat(((Number) msgRow.get("BOOKING_ID")).longValue()).isEqualTo(bookingOfAWithProv1.getId());
        assertThat(msgRow.get("BODY")).isEqualTo("Anh đã chuẩn bị đủ vật tư bảo dưỡng máy lạnh rồi nhé!");
        assertThat(msgRow.get("READ_AT")).isNull();

        Object updatedRaw = jdbcTemplate.queryForObject(
                "SELECT updated_at FROM conversations WHERE id = ?",
                Object.class,
                conv.getId()
        );
        assertThat(toInstant(updatedRaw)).isAfter(initialTime);

        // Kiểm tra chéo: Khách A thấy unreadCount = 1, trong khi NCC 1 thấy unreadCount = 0
        assertThat(providerChatService.getCustomerConversationDetail(customerA.getId(), conv.getId()).getUnreadCount())
                .isEqualTo(1L);
        assertThat(providerChatService.getProviderConversationDetail(provider1.getAccountId(), conv.getId()).getUnreadCount())
                .isZero();

        // 2. Chặn đính kèm đơn thuộc NCC khác (403) hoặc đơn thuộc chính NCC 1 nhưng của khách khác (400)
        assertThrows(AccessDeniedException.class, () -> providerChatService.sendProviderMessage(
                provider1.getAccountId(),
                conv.getId(),
                SendMessageRequest.builder().body("Sai NCC").bookingId(bookingOfBWithProv2.getId()).build()
        ));

        Category cat = categoryRepository.findAll().get(0);
        ServiceOffering svc = createService(provider1, cat, "Sửa tủ lạnh");
        Booking bookingOfBWithProv1 = createBooking("BK-UC24-103-" + UUID.randomUUID().toString().substring(0, 6), customerB, provider1, svc);
        assertThrows(BusinessException.class, () -> providerChatService.sendProviderMessage(
                provider1.getAccountId(),
                conv.getId(),
                SendMessageRequest.builder().body("Sai khách").bookingId(bookingOfBWithProv1.getId()).build()
        ));

        // 3. Khi khách A bị SUSPENDED -> chặn NCC gửi thêm tin mới (400 BusinessException)
        customerA.setStatus(AccountStatus.SUSPENDED);
        customerA.setSuspendedAt(Instant.now());
        customerA.setSuspensionReason("Khóa tài khoản khách");
        accountRepository.saveAndFlush(customerA);

        assertThrows(BusinessException.class, () -> providerChatService.sendProviderMessage(
                provider1.getAccountId(),
                conv.getId(),
                SendMessageRequest.builder().body("Gửi khi khách đã khóa").build()
        ));
    }

    @Test
    @DisplayName("DB Test 7: NCC đánh dấu đã đọc (API #12) -> thỏa read_at >= created_at trên SQL, không chạm tin của chính NCC, idempotent & hoạt động cả khi khách SUSPENDED")
    void shouldMarkCustomerMessagesAsReadByProviderSatisfyingConstraintInDatabase() {
        Conversation conv = createConversationEntity(customerA, provider1, Instant.now().minusSeconds(60));

        // 2 tin chưa đọc từ Khách A (trong đó 1 tin giả lập created_at hơi trôi về tương lai để test CASE WHEN read_at >= created_at)
        Message custMsg1 = saveMessageWithCreatedAt(conv, customerA, "Tin khách 1", Instant.now().minusSeconds(30));
        Message custMsg2 = saveMessageWithCreatedAt(conv, customerA, "Tin khách 2", Instant.now().plusSeconds(120));
        // 1 tin do chính NCC gửi mà khách chưa đọc -> tuyệt đối KHÔNG được tự đánh dấu đã đọc khi NCC gọi /read!
        Message provOwnMsg = saveMessageWithCreatedAt(conv, provider1.getAccount(), "Tin của chính NCC", Instant.now().minusSeconds(10));

        // Kể cả khi khách A sau đó bị SUSPENDED, NCC vẫn clear được unread trên hộp thư của mình
        customerA.setStatus(AccountStatus.SUSPENDED);
        customerA.setSuspendedAt(Instant.now());
        customerA.setSuspensionReason("Khóa khách để test clear unread");
        accountRepository.saveAndFlush(customerA);

        MarkConversationReadResponse firstRead = providerChatService.markProviderConversationRead(
                provider1.getAccountId(), conv.getId()
        );
        assertThat(firstRead.getConversationId()).isEqualTo(conv.getId());
        assertThat(firstRead.getMarkedCount()).isEqualTo(2);
        assertThat(firstRead.getReadAt()).isNotNull();

        // Kiểm tra TRỰC TIẾP trên bảng messages qua SQL: read_at >= created_at và tin của chính NCC vẫn NULL
        for (Long msgId : List.of(custMsg1.getId(), custMsg2.getId())) {
            Map<String, Object> row = jdbcTemplate.queryForMap(
                    "SELECT created_at, read_at FROM messages WHERE id = ?", msgId
            );
            Instant createdAt = toInstant(row.get("CREATED_AT"));
            Instant readAt = toInstant(row.get("READ_AT"));
            assertThat(readAt).isNotNull();
            assertThat(readAt).isAfterOrEqualTo(createdAt);
        }

        Map<String, Object> ownRow = jdbcTemplate.queryForMap(
                "SELECT read_at FROM messages WHERE id = ?", provOwnMsg.getId()
        );
        assertThat(ownRow.get("READ_AT")).isNull();

        // UnreadCount của NCC đã về 0
        assertThat(providerChatService.getProviderConversationDetail(provider1.getAccountId(), conv.getId()).getUnreadCount())
                .isZero();

        // Gọi lại lần 2 -> idempotent (markedCount = 0)
        MarkConversationReadResponse secondRead = providerChatService.markProviderConversationRead(
                provider1.getAccountId(), conv.getId()
        );
        assertThat(secondRead.getMarkedCount()).isZero();

        // Chặn IDOR NCC khác (403) và NCC bị khóa (403)
        assertThrows(AccessDeniedException.class, () -> providerChatService.markProviderConversationRead(
                provider2.getAccountId(), conv.getId()));
        assertThrows(AccessDeniedException.class, () -> providerChatService.markProviderConversationRead(
                suspendedProvider.getAccountId(), conv.getId()));
    }

    private Instant toInstant(Object raw) {
        if (raw == null) {
            return null;
        }
        if (raw instanceof Instant instant) {
            return instant;
        }
        if (raw instanceof java.time.OffsetDateTime odt) {
            return odt.toInstant();
        }
        if (raw instanceof java.sql.Timestamp ts) {
            return ts.toInstant();
        }
        return Instant.parse(String.valueOf(raw));
    }

    private Message saveMessageReturn(Conversation conv, Account sender, Booking booking, String body, Instant readAt) {
        Message m = new Message();
        m.setConversation(conv);
        m.setSender(sender);
        m.setBooking(booking);
        m.setBody(body);
        m.setReadAt(readAt);
        m.setCreatedAt(Instant.now());
        return messageRepository.saveAndFlush(m);
    }

    private Message saveMessageWithCreatedAt(Conversation conv, Account sender, String body, Instant createdAt) {
        Message m = new Message();
        m.setConversation(conv);
        m.setSender(sender);
        m.setBody(body);
        m.setReadAt(null);
        m.setCreatedAt(createdAt);
        return messageRepository.saveAndFlush(m);
    }

    private Conversation createConversationEntity(Account customer, ProviderProfile provider, Instant timestamp) {
        Conversation c = new Conversation();
        c.setType(ConversationType.PROVIDER);
        c.setCustomer(customer);
        c.setProvider(provider);
        c.setCreatedAt(timestamp);
        c.setUpdatedAt(timestamp);
        return conversationRepository.saveAndFlush(c);
    }

    private void saveMessage(Conversation conv, Account sender, String body, Instant readAt) {
        Message m = new Message();
        m.setConversation(conv);
        m.setSender(sender);
        m.setBody(body);
        m.setReadAt(readAt);
        m.setCreatedAt(Instant.now());
        messageRepository.saveAndFlush(m);
    }

    private Account createAccount(
            String email,
            AccountType type,
            String displayName,
            String phone,
            AccountStatus status,
            boolean mustChangePassword
    ) {
        EmailIdentity identity = emailIdentityRepository.save(new EmailIdentity(email, type));
        Account account = new Account();
        account.setEmail(email);
        account.setEmailIdentity(identity);
        account.setAccountType(type);
        account.setStatus(status);
        account.setPasswordHash("{noop}Password123!");
        account.setDisplayName(displayName);
        account.setPhone(phone);
        account.setEmailVerifiedAt(Instant.now());
        account.setMustChangePassword(mustChangePassword);
        if (status == AccountStatus.SUSPENDED) {
            account.setSuspendedAt(Instant.now());
            account.setSuspensionReason("Tạm khóa phục vụ kiểm thử UC 24");
        }
        return accountRepository.saveAndFlush(account);
    }

    private ProviderProfile createProvider(
            String email,
            String businessName,
            boolean visible,
            AccountStatus status,
            boolean mustChangePassword
    ) {
        String phone = "09" + String.format("%08d", Math.abs(email.hashCode() % 100000000));
        Account acc = createAccount(email, AccountType.PROVIDER, businessName, phone, status, mustChangePassword);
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
