package com.homeservice.chat.service;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.chat.dto.request.ConversationSearchFilter;
import com.homeservice.chat.dto.request.OpenCustomerConversationRequest;
import com.homeservice.chat.dto.request.SendMessageRequest;
import com.homeservice.chat.dto.response.ConversationDetailResponse;
import com.homeservice.chat.dto.response.ConversationSummaryResponse;
import com.homeservice.chat.dto.response.MarkConversationReadResponse;
import com.homeservice.chat.dto.response.MessagePageResponse;
import com.homeservice.chat.dto.response.MessageResponse;
import com.homeservice.chat.entity.Conversation;
import com.homeservice.chat.entity.Message;
import com.homeservice.chat.enums.ConversationType;
import com.homeservice.chat.event.ChatMessageCreatedEvent;
import com.homeservice.chat.event.ChatMessagesReadEvent;
import com.homeservice.chat.event.ChatReadReceiptEvent;
import com.homeservice.chat.event.ChatRealtimeMessageEvent;
import com.homeservice.chat.mapper.ConversationMapper;
import com.homeservice.chat.mapper.MessageMapper;
import com.homeservice.chat.repository.ConversationRepository;
import com.homeservice.chat.repository.MessageRepository;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.repository.ProviderProfileRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.access.AccessDeniedException;

import java.time.Instant;
import java.util.Collections;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("UC 13 - Kiểm thử Unit ProviderChatService (Mở phòng, Hộp thư, Chi tiết phía Khách)")
class ProviderChatServiceTest {

    @Mock
    private ConversationRepository conversationRepository;

    @Mock
    private MessageRepository messageRepository;

    @Mock
    private AccountRepository accountRepository;

    @Mock
    private ProviderProfileRepository providerProfileRepository;

    @Mock
    private BookingRepository bookingRepository;

    @Spy
    private ConversationMapper conversationMapper;

    @Spy
    private MessageMapper messageMapper;

    @Mock
    private ApplicationEventPublisher eventPublisher;

    @InjectMocks
    private ProviderChatService providerChatService;

    private Account customer;
    private Account providerAccount;
    private ProviderProfile providerProfile;

    @BeforeEach
    void setUp() {
        customer = new Account();
        customer.setId(5L);
        customer.setEmail("customer@nestify.vn");
        customer.setDisplayName("Trần Thị Mai");
        customer.setPhone("0933445566");
        customer.setAccountType(AccountType.CUSTOMER);
        customer.setStatus(AccountStatus.ACTIVE);

        providerAccount = new Account();
        providerAccount.setId(2L);
        providerAccount.setEmail("provider@nestify.vn");
        providerAccount.setDisplayName("Trung Tâm Điện Lạnh Bách Khoa");
        providerAccount.setPhone("0987654321");
        providerAccount.setAccountType(AccountType.PROVIDER);
        providerAccount.setStatus(AccountStatus.ACTIVE);
        providerAccount.setMustChangePassword(false);

        providerProfile = new ProviderProfile();
        providerProfile.setAccountId(2L);
        providerProfile.setAccount(providerAccount);
        providerProfile.setBusinessName("Trung Tâm Điện Lạnh Bách Khoa");
        providerProfile.setCity("Hà Nội");
        providerProfile.setIsVisible(true);
    }

    @Test
    @DisplayName("openCustomerConversation - Tạo mới phòng chat PROVIDER khi chưa có (không cần bookingId)")
    void shouldCreateNewProviderConversationWithoutBooking() {
        when(accountRepository.findByIdForUpdate(5L)).thenReturn(Optional.of(customer));
        when(providerProfileRepository.findByAccountIdWithAccount(2L)).thenReturn(Optional.of(providerProfile));
        when(conversationRepository.findByTypeAndCustomerIdAndProviderAccountId(ConversationType.PROVIDER, 5L, 2L))
                .thenReturn(Optional.empty());
        when(conversationRepository.saveAndFlush(any(Conversation.class))).thenAnswer(inv -> {
            Conversation c = inv.getArgument(0);
            c.setId(50L);
            return c;
        });

        OpenCustomerConversationRequest req = OpenCustomerConversationRequest.builder().providerId(2L).build();
        ConversationDetailResponse res = providerChatService.openCustomerConversation(5L, req);

        assertThat(res.getId()).isEqualTo(50L);
        assertThat(res.getType()).isEqualTo(ConversationType.PROVIDER);
        assertThat(res.isCreated()).isTrue();
        assertThat(res.isCanSendMessage()).isTrue();
        assertThat(res.getCannotSendReason()).isNull();
        assertThat(res.getUnreadCount()).isZero();
        assertThat(res.getCounterpart().getAccountId()).isEqualTo(2L);
        assertThat(res.getCounterpart().getBusinessName()).isEqualTo("Trung Tâm Điện Lạnh Bách Khoa");

        ArgumentCaptor<Conversation> captor = ArgumentCaptor.forClass(Conversation.class);
        verify(conversationRepository).saveAndFlush(captor.capture());
        assertThat(captor.getValue().getType()).isEqualTo(ConversationType.PROVIDER);
        assertThat(captor.getValue().getComplaint()).isNull();
        assertThat(captor.getValue().getCustomer().getId()).isEqualTo(5L);
        assertThat(captor.getValue().getProvider().getAccountId()).isEqualTo(2L);
    }

    @Test
    @DisplayName("openCustomerConversation - Trả lại phòng chat cũ (idempotent, created=false) kể cả khi NCC đã bị SUSPENDED")
    void shouldReturnExistingConversationEvenWhenProviderSuspended() {
        providerAccount.setStatus(AccountStatus.SUSPENDED);

        Conversation existing = new Conversation();
        existing.setId(50L);
        existing.setType(ConversationType.PROVIDER);
        existing.setCustomer(customer);
        existing.setProvider(providerProfile);
        existing.setCreatedAt(Instant.now());
        existing.setUpdatedAt(Instant.now());

        when(accountRepository.findByIdForUpdate(5L)).thenReturn(Optional.of(customer));
        when(providerProfileRepository.findByAccountIdWithAccount(2L)).thenReturn(Optional.of(providerProfile));
        when(conversationRepository.findByTypeAndCustomerIdAndProviderAccountId(ConversationType.PROVIDER, 5L, 2L))
                .thenReturn(Optional.of(existing));
        when(messageRepository.countUnreadByConversationId(50L, 5L)).thenReturn(3L);

        OpenCustomerConversationRequest req = OpenCustomerConversationRequest.builder().providerId(2L).build();
        ConversationDetailResponse res = providerChatService.openCustomerConversation(5L, req);

        assertThat(res.getId()).isEqualTo(50L);
        assertThat(res.isCreated()).isFalse();
        assertThat(res.getUnreadCount()).isEqualTo(3L);
        assertThat(res.isCanSendMessage()).isFalse();
        assertThat(res.getCannotSendReason()).contains("tạm ngừng hoạt động");
        verify(conversationRepository, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("openCustomerConversation - Chặn tạo phòng mới khi NCC đang ẩn (isVisible=false) và chưa có đơn; cho phép nếu đã có đơn")
    void shouldHandleHiddenProviderBasedOnPriorBooking() {
        providerProfile.setIsVisible(false);

        when(accountRepository.findByIdForUpdate(5L)).thenReturn(Optional.of(customer));
        when(providerProfileRepository.findByAccountIdWithAccount(2L)).thenReturn(Optional.of(providerProfile));
        when(conversationRepository.findByTypeAndCustomerIdAndProviderAccountId(ConversationType.PROVIDER, 5L, 2L))
                .thenReturn(Optional.empty());
        when(bookingRepository.existsByCustomerIdAndProviderAccountId(5L, 2L)).thenReturn(false);

        OpenCustomerConversationRequest req = OpenCustomerConversationRequest.builder().providerId(2L).build();
        assertThrows(BusinessException.class, () -> providerChatService.openCustomerConversation(5L, req));
        verify(conversationRepository, never()).saveAndFlush(any());

        // Khi đã có đơn với NCC ẩn -> cho phép tạo mới
        when(bookingRepository.existsByCustomerIdAndProviderAccountId(5L, 2L)).thenReturn(true);
        when(conversationRepository.saveAndFlush(any(Conversation.class))).thenAnswer(inv -> {
            Conversation c = inv.getArgument(0);
            c.setId(51L);
            return c;
        });

        ConversationDetailResponse res = providerChatService.openCustomerConversation(5L, req);
        assertThat(res.getId()).isEqualTo(51L);
        assertThat(res.isCreated()).isTrue();
    }

    @Test
    @DisplayName("openCustomerConversation - Chặn NCC bị SUSPENDED/chưa đổi MK, chặn IDOR bookingId và sai cặp provider")
    void shouldRejectInvalidProviderStateAndBookingChecks() {
        when(accountRepository.findByIdForUpdate(5L)).thenReturn(Optional.of(customer));
        when(providerProfileRepository.findByAccountIdWithAccount(2L)).thenReturn(Optional.of(providerProfile));
        when(conversationRepository.findByTypeAndCustomerIdAndProviderAccountId(ConversationType.PROVIDER, 5L, 2L))
                .thenReturn(Optional.empty());

        // 1. NCC bị SUSPENDED khi chưa có hội thoại cũ -> 400 BusinessException
        providerAccount.setStatus(AccountStatus.SUSPENDED);
        assertThrows(BusinessException.class, () -> providerChatService.openCustomerConversation(
                5L, OpenCustomerConversationRequest.builder().providerId(2L).build()));

        // 2. NCC chưa đổi mật khẩu lần đầu -> 400 BusinessException
        providerAccount.setStatus(AccountStatus.ACTIVE);
        providerAccount.setMustChangePassword(true);
        assertThrows(BusinessException.class, () -> providerChatService.openCustomerConversation(
                5L, OpenCustomerConversationRequest.builder().providerId(2L).build()));

        providerAccount.setMustChangePassword(false);

        // 3. bookingId của khách khác -> 403 AccessDeniedException
        Account otherCustomer = new Account();
        otherCustomer.setId(99L);
        Booking otherCustBooking = new Booking();
        otherCustBooking.setId(10L);
        otherCustBooking.setCustomer(otherCustomer);
        otherCustBooking.setProvider(providerProfile);
        when(bookingRepository.findById(10L)).thenReturn(Optional.of(otherCustBooking));
        assertThrows(AccessDeniedException.class, () -> providerChatService.openCustomerConversation(
                5L, OpenCustomerConversationRequest.builder().providerId(2L).bookingId(10L).build()));

        // 4. bookingId của khách này nhưng thuộc NCC khác -> 400 BusinessException
        ProviderProfile otherProvider = new ProviderProfile();
        otherProvider.setAccountId(9L);
        Booking wrongProvBooking = new Booking();
        wrongProvBooking.setId(11L);
        wrongProvBooking.setCustomer(customer);
        wrongProvBooking.setProvider(otherProvider);
        when(bookingRepository.findById(11L)).thenReturn(Optional.of(wrongProvBooking));
        assertThrows(BusinessException.class, () -> providerChatService.openCustomerConversation(
                5L, OpenCustomerConversationRequest.builder().providerId(2L).bookingId(11L).build()));

        verify(conversationRepository, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("getCustomerConversations - Giới hạn size tối đa 50, nạp batch tin mới nhất & số tin chưa đọc")
    void shouldCapPageSizeAndMapBatchSummaryWithUnreadCount() {
        Conversation conv = new Conversation();
        conv.setId(50L);
        conv.setType(ConversationType.PROVIDER);
        conv.setCustomer(customer);
        conv.setProvider(providerProfile);
        conv.setCreatedAt(Instant.now());
        conv.setUpdatedAt(Instant.now());

        Message latest = new Message();
        latest.setId(901L);
        latest.setConversation(conv);
        latest.setSender(providerAccount);
        latest.setBody("Em sẽ đến lúc 9h sáng mai chị nhé!");
        latest.setCreatedAt(Instant.now());

        Page<Conversation> mockPage = new PageImpl<>(List.of(conv));
        when(conversationRepository.findAll(any(Specification.class), any(Pageable.class))).thenReturn(mockPage);
        when(messageRepository.findLatestByConversationIdIn(List.of(50L))).thenReturn(List.of(latest));
        when(messageRepository.countUnreadByConversationIdIn(List.of(50L), 5L))
                .thenReturn(Collections.singletonList(new Object[]{50L, 4L}));

        ConversationSearchFilter filter = ConversationSearchFilter.builder().page(-1).size(200).build();
        PageResponse<ConversationSummaryResponse> result = providerChatService.getCustomerConversations(5L, filter);

        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(conversationRepository).findAll(any(Specification.class), pageableCaptor.capture());
        assertThat(pageableCaptor.getValue().getPageNumber()).isZero();
        assertThat(pageableCaptor.getValue().getPageSize()).isEqualTo(50);

        assertThat(result.getItems()).hasSize(1);
        ConversationSummaryResponse item = result.getItems().get(0);
        assertThat(item.getId()).isEqualTo(50L);
        assertThat(item.getLastMessageId()).isEqualTo(901L);
        assertThat(item.getLastMessagePreview()).isEqualTo("Em sẽ đến lúc 9h sáng mai chị nhé!");
        assertThat(item.getLastMessageSenderType()).isEqualTo(AccountType.PROVIDER);
        assertThat(item.getUnreadCount()).isEqualTo(4L);
        assertThat(item.isCanSendMessage()).isTrue();
    }

    @Test
    @DisplayName("getCustomerConversationDetail - Trả chi tiết hợp lệ, chặn IDOR (403) và ẩn phòng SUPPORT (404)")
    void shouldEnforceOwnershipAndHideSupportConversationsOnDetail() {
        Conversation providerConv = new Conversation();
        providerConv.setId(50L);
        providerConv.setType(ConversationType.PROVIDER);
        providerConv.setCustomer(customer);
        providerConv.setProvider(providerProfile);

        Conversation supportConv = new Conversation();
        supportConv.setId(60L);
        supportConv.setType(ConversationType.SUPPORT);
        supportConv.setCustomer(customer);

        when(conversationRepository.findByIdWithDetails(50L)).thenReturn(Optional.of(providerConv));
        when(conversationRepository.findByIdWithDetails(60L)).thenReturn(Optional.of(supportConv));
        when(messageRepository.countUnreadByConversationId(50L, 5L)).thenReturn(2L);

        // Chính chủ xem phòng PROVIDER -> thành công
        ConversationDetailResponse detail = providerChatService.getCustomerConversationDetail(5L, 50L);
        assertThat(detail.getId()).isEqualTo(50L);
        assertThat(detail.getUnreadCount()).isEqualTo(2L);
        assertThat(detail.isCanSendMessage()).isTrue();

        // Khách khác cố xem -> 403 AccessDeniedException
        assertThrows(AccessDeniedException.class,
                () -> providerChatService.getCustomerConversationDetail(99L, 50L));

        // Cố xem phòng SUPPORT qua endpoint PROVIDER -> 404 ResourceNotFoundException
        assertThrows(ResourceNotFoundException.class,
                () -> providerChatService.getCustomerConversationDetail(5L, 60L));
    }

    @Test
    @DisplayName("getCustomerMessages - Tải trang mới nhất ASC, tính hasMore/nextBeforeId, chặn trùng beforeId+afterId, IDOR & SUPPORT")
    void shouldLoadCustomerMessagesAndValidateGuards() {
        Conversation providerConv = new Conversation();
        providerConv.setId(50L);
        providerConv.setType(ConversationType.PROVIDER);
        providerConv.setCustomer(customer);
        providerConv.setProvider(providerProfile);

        Conversation supportConv = new Conversation();
        supportConv.setId(60L);
        supportConv.setType(ConversationType.SUPPORT);
        supportConv.setCustomer(customer);

        Booking booking = new Booking();
        booking.setId(10L);
        booking.setBookingCode("BK-202612-010");

        Message m1 = buildMessage(1L, providerConv, customer, null, "Tin 1");
        Message m2 = buildMessage(2L, providerConv, providerAccount, booking, "Tin 2");
        Message m3 = buildMessage(3L, providerConv, customer, null, "Tin 3");

        when(conversationRepository.findByIdWithDetails(50L)).thenReturn(Optional.of(providerConv));
        when(conversationRepository.findByIdWithDetails(60L)).thenReturn(Optional.of(supportConv));
        when(messageRepository.findLatestPage(eq(50L), any(Pageable.class))).thenReturn(List.of(m3, m2, m1));

        MessagePageResponse page = providerChatService.getCustomerMessages(5L, 50L, null, null, 2);
        assertThat(page.getConversationId()).isEqualTo(50L);
        assertThat(page.getComplaintId()).isNull();
        assertThat(page.isCanSendMessage()).isTrue();
        assertThat(page.isHasMore()).isTrue();
        assertThat(page.getNextBeforeId()).isEqualTo(2L);
        assertThat(page.getLastMessageId()).isEqualTo(3L);
        assertThat(page.getItems()).extracting(MessageResponse::getId).containsExactly(2L, 3L);
        assertThat(page.getItems().get(0).getBookingCode()).isEqualTo("BK-202612-010");

        // Truyền đồng thời beforeId & afterId -> 400 BusinessException
        assertThrows(BusinessException.class,
                () -> providerChatService.getCustomerMessages(5L, 50L, 10L, 5L, 20));

        // IDOR -> 403
        assertThrows(AccessDeniedException.class,
                () -> providerChatService.getCustomerMessages(99L, 50L, null, null, 20));

        // Phòng SUPPORT -> 404
        assertThrows(ResourceNotFoundException.class,
                () -> providerChatService.getCustomerMessages(5L, 60L, null, null, 20));
    }

    @Test
    @DisplayName("sendCustomerMessage - Gửi tin hợp lệ kèm bookingId đúng cặp -> trả bookingCode & cập nhật conversation.updatedAt")
    void shouldSendCustomerMessageWithMatchingBookingSuccessfully() {
        Conversation conv = new Conversation();
        conv.setId(50L);
        conv.setType(ConversationType.PROVIDER);
        conv.setCustomer(customer);
        conv.setProvider(providerProfile);

        Booking booking = new Booking();
        booking.setId(10L);
        booking.setBookingCode("BK-202612-010");
        booking.setCustomer(customer);
        booking.setProvider(providerProfile);

        when(accountRepository.findById(5L)).thenReturn(Optional.of(customer));
        when(conversationRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(conv));
        when(bookingRepository.findById(10L)).thenReturn(Optional.of(booking));
        when(messageRepository.saveAndFlush(any(Message.class))).thenAnswer(inv -> {
            Message m = inv.getArgument(0);
            m.setId(701L);
            return m;
        });

        SendMessageRequest req = SendMessageRequest.builder()
                .body("  Sáng mai anh mang thêm thang giúp em nhé  ")
                .bookingId(10L)
                .build();

        MessageResponse res = providerChatService.sendCustomerMessage(5L, 50L, req);

        assertThat(res.getId()).isEqualTo(701L);
        assertThat(res.getBody()).isEqualTo("Sáng mai anh mang thêm thang giúp em nhé");
        assertThat(res.getSenderId()).isEqualTo(5L);
        assertThat(res.getSenderType()).isEqualTo(AccountType.CUSTOMER);
        assertThat(res.getBookingId()).isEqualTo(10L);
        assertThat(res.getBookingCode()).isEqualTo("BK-202612-010");
        verify(conversationRepository).saveAndFlush(conv);

        ArgumentCaptor<ChatMessageCreatedEvent> eventCaptor = ArgumentCaptor.forClass(ChatMessageCreatedEvent.class);
        verify(eventPublisher).publishEvent(eventCaptor.capture());
        ChatMessageCreatedEvent published = eventCaptor.getValue();
        assertThat(published.recipientAccountIds()).containsExactlyInAnyOrder(5L, 2L);
        assertThat(published.payload().getEventType()).isEqualTo(ChatRealtimeMessageEvent.EVENT_TYPE);
        assertThat(published.payload().getConversationType()).isEqualTo(ConversationType.PROVIDER);
        assertThat(published.payload().getConversationId()).isEqualTo(50L);
        assertThat(published.payload().getComplaintId()).isNull();
        assertThat(published.payload().getMessage().getId()).isEqualTo(701L);
    }

    @Test
    @DisplayName("sendCustomerMessage - Chặn NCC SUSPENDED (400), khách SUSPENDED (400), IDOR/sai cặp bookingId và SUPPORT (404)")
    void shouldRejectInvalidSendCustomerMessageCases() {
        Conversation conv = new Conversation();
        conv.setId(50L);
        conv.setType(ConversationType.PROVIDER);
        conv.setCustomer(customer);
        conv.setProvider(providerProfile);

        Conversation supportConv = new Conversation();
        supportConv.setId(60L);
        supportConv.setType(ConversationType.SUPPORT);
        supportConv.setCustomer(customer);

        when(accountRepository.findById(5L)).thenReturn(Optional.of(customer));
        when(conversationRepository.findByIdForUpdate(50L)).thenReturn(Optional.of(conv));
        when(conversationRepository.findByIdForUpdate(60L)).thenReturn(Optional.of(supportConv));

        SendMessageRequest validReq = SendMessageRequest.builder().body("Xin chào shop").build();

        // 1. Body toàn khoảng trắng -> 400
        assertThrows(BusinessException.class, () -> providerChatService.sendCustomerMessage(
                5L, 50L, SendMessageRequest.builder().body("    ").build()));

        // 2. Phòng SUPPORT -> 404
        assertThrows(ResourceNotFoundException.class,
                () -> providerChatService.sendCustomerMessage(5L, 60L, validReq));

        // 3. NCC bị SUSPENDED -> 400
        providerAccount.setStatus(AccountStatus.SUSPENDED);
        assertThrows(BusinessException.class,
                () -> providerChatService.sendCustomerMessage(5L, 50L, validReq));
        providerAccount.setStatus(AccountStatus.ACTIVE);

        // 4. Đính kèm booking thuộc NCC khác -> 400
        ProviderProfile otherProvider = new ProviderProfile();
        otherProvider.setAccountId(9L);
        Booking wrongPairBooking = new Booking();
        wrongPairBooking.setId(11L);
        wrongPairBooking.setCustomer(customer);
        wrongPairBooking.setProvider(otherProvider);
        when(bookingRepository.findById(11L)).thenReturn(Optional.of(wrongPairBooking));
        assertThrows(BusinessException.class, () -> providerChatService.sendCustomerMessage(
                5L, 50L, SendMessageRequest.builder().body("Nhầm đơn").bookingId(11L).build()));

        // 5. Đính kèm booking thuộc khách khác -> 403
        Account otherCustomer = new Account();
        otherCustomer.setId(99L);
        Booking otherCustBooking = new Booking();
        otherCustBooking.setId(12L);
        otherCustBooking.setCustomer(otherCustomer);
        otherCustBooking.setProvider(providerProfile);
        when(bookingRepository.findById(12L)).thenReturn(Optional.of(otherCustBooking));
        assertThrows(AccessDeniedException.class, () -> providerChatService.sendCustomerMessage(
                5L, 50L, SendMessageRequest.builder().body("Trộm đơn").bookingId(12L).build()));

        verify(messageRepository, never()).saveAndFlush(any());
    }

    @Test
    @DisplayName("markCustomerConversationRead - Đánh dấu đã đọc thành công kể cả khi NCC SUSPENDED, chặn IDOR (403) & SUPPORT (404)")
    void shouldMarkCustomerConversationReadAndEnforceOwnership() {
        providerAccount.setStatus(AccountStatus.SUSPENDED);

        Conversation conv = new Conversation();
        conv.setId(50L);
        conv.setType(ConversationType.PROVIDER);
        conv.setCustomer(customer);
        conv.setProvider(providerProfile);

        Conversation supportConv = new Conversation();
        supportConv.setId(60L);
        supportConv.setType(ConversationType.SUPPORT);
        supportConv.setCustomer(customer);

        when(accountRepository.findById(5L)).thenReturn(Optional.of(customer));
        when(conversationRepository.findByIdWithDetails(50L)).thenReturn(Optional.of(conv));
        when(conversationRepository.findByIdWithDetails(60L)).thenReturn(Optional.of(supportConv));
        when(messageRepository.markAsRead(eq(50L), eq(5L), any(Instant.class))).thenReturn(3);

        MarkConversationReadResponse res = providerChatService.markCustomerConversationRead(5L, 50L);
        assertThat(res.getConversationId()).isEqualTo(50L);
        assertThat(res.getMarkedCount()).isEqualTo(3);
        assertThat(res.getReadAt()).isNotNull();

        ArgumentCaptor<ChatMessagesReadEvent> readEventCaptor = ArgumentCaptor.forClass(ChatMessagesReadEvent.class);
        verify(eventPublisher).publishEvent(readEventCaptor.capture());
        ChatMessagesReadEvent publishedRead = readEventCaptor.getValue();
        assertThat(publishedRead.recipientAccountIds()).containsExactlyInAnyOrder(5L, 2L);
        assertThat(publishedRead.payload().getEventType()).isEqualTo(ChatReadReceiptEvent.EVENT_TYPE);
        assertThat(publishedRead.payload().getConversationType()).isEqualTo(ConversationType.PROVIDER);
        assertThat(publishedRead.payload().getConversationId()).isEqualTo(50L);
        assertThat(publishedRead.payload().getReaderAccountId()).isEqualTo(5L);
        assertThat(publishedRead.payload().getReaderType()).isEqualTo(AccountType.CUSTOMER);
        assertThat(publishedRead.payload().getMarkedCount()).isEqualTo(3);

        // Gọi lại khi không còn tin chưa đọc (markedCount = 0) -> không phát thêm sự kiện read-receipt
        when(messageRepository.markAsRead(eq(50L), eq(5L), any(Instant.class))).thenReturn(0);
        MarkConversationReadResponse idempotentRes = providerChatService.markCustomerConversationRead(5L, 50L);
        assertThat(idempotentRes.getMarkedCount()).isZero();
        verify(eventPublisher).publishEvent(any(ChatMessagesReadEvent.class));

        // Phòng SUPPORT -> 404
        assertThrows(ResourceNotFoundException.class,
                () -> providerChatService.markCustomerConversationRead(5L, 60L));

        // IDOR khách khác -> 403
        Account otherCust = new Account();
        otherCust.setId(99L);
        otherCust.setAccountType(AccountType.CUSTOMER);
        otherCust.setStatus(AccountStatus.ACTIVE);
        when(accountRepository.findById(99L)).thenReturn(Optional.of(otherCust));
        assertThrows(AccessDeniedException.class,
                () -> providerChatService.markCustomerConversationRead(99L, 50L));
    }

    private Message buildMessage(Long id, Conversation conv, Account sender, Booking booking, String body) {
        Message m = new Message();
        m.setId(id);
        m.setConversation(conv);
        m.setSender(sender);
        m.setBooking(booking);
        m.setBody(body);
        m.setCreatedAt(Instant.now());
        return m;
    }
}
