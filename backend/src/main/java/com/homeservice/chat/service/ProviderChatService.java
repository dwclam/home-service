package com.homeservice.chat.service;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.repository.BookingRepository;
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
import com.homeservice.chat.event.ChatMessageCreatedEvent;
import com.homeservice.chat.event.ChatMessagesReadEvent;
import com.homeservice.chat.event.ChatReadReceiptEvent;
import com.homeservice.chat.event.ChatRealtimeMessageEvent;
import com.homeservice.chat.mapper.ConversationMapper;
import com.homeservice.chat.mapper.MessageMapper;
import com.homeservice.chat.repository.ConversationRepository;
import com.homeservice.chat.repository.MessageRepository;
import com.homeservice.chat.repository.specification.ConversationSpecification;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.integration.storage.UploadedImageUrlValidator;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.repository.ProviderProfileRepository;
import com.homeservice.provider.service.ProviderAccountGuard;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Service xử lý nghiệp vụ Chat Khách hàng – Nhà cung cấp (Conversation type = PROVIDER) cho UC 13 & UC 24.
 */
@Service
@RequiredArgsConstructor
public class ProviderChatService {

    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 50;
    private static final int DEFAULT_MESSAGE_LIMIT = 30;
    private static final int MAX_MESSAGE_LIMIT = 100;
    private static final int MAX_MESSAGE_BODY_LENGTH = 2000;

    private final ConversationRepository conversationRepository;
    private final MessageRepository messageRepository;
    private final AccountRepository accountRepository;
    private final ProviderProfileRepository providerProfileRepository;
    private final ProviderAccountGuard providerAccountGuard;
    private final BookingRepository bookingRepository;
    private final ConversationMapper conversationMapper;
    private final MessageMapper messageMapper;
    private final ApplicationEventPublisher eventPublisher;

    /**
     * UC 13 (API #1) — Khách hàng mở hoặc lấy cuộc hội thoại duy nhất với một Nhà cung cấp (find-or-create an toàn đồng thời).
     * Có thể bắt đầu ngay trước khi đặt đơn (bookingId = null) hoặc gắn ngữ cảnh từ một đơn thuộc đúng cặp Khách–NCC.
     */
    @Transactional
    public ConversationDetailResponse openCustomerConversation(
            Long customerId,
            OpenCustomerConversationRequest request
    ) {
        if (customerId == null) {
            throw new AccessDeniedException("Không xác định được tài khoản Khách hàng.");
        }
        if (request == null || request.getProviderId() == null) {
            throw new BusinessException("ID nhà cung cấp không được để trống.");
        }

        // 1. Khóa bi quan dòng tài khoản khách để chống tạo trùng đồng thời giữa nhiều tab / 2 phía
        Account customer = accountRepository.findByIdForUpdate(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy thông tin khách hàng: " + customerId));
        if (customer.getAccountType() != AccountType.CUSTOMER) {
            throw new AccessDeniedException("Tài khoản không có vai trò Khách hàng.");
        }
        if (customer.getStatus() != AccountStatus.ACTIVE) {
            throw new BusinessException("Tài khoản khách hàng chưa được kích hoạt hoặc đã bị khóa.");
        }

        // 2. Xác minh Nhà cung cấp tồn tại
        ProviderProfile provider = providerProfileRepository.findByAccountIdWithAccount(request.getProviderId())
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy nhà cung cấp với ID: " + request.getProviderId()));
        if (provider.getAccount() == null || provider.getAccount().getAccountType() != AccountType.PROVIDER) {
            throw new ResourceNotFoundException("Không tìm thấy nhà cung cấp với ID: " + request.getProviderId());
        }

        // 3. Nếu mở từ trang Chi tiết đơn -> kiểm tra IDOR và tính khớp cặp (customer, provider)
        if (request.getBookingId() != null) {
            Booking booking = bookingRepository.findById(request.getBookingId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt lịch với ID: " + request.getBookingId()));
            if (booking.getCustomer() == null || !booking.getCustomer().getId().equals(customerId)) {
                throw new AccessDeniedException("Bạn không có quyền mở cuộc trò chuyện từ đơn đặt lịch của khách hàng khác.");
            }
            if (booking.getProvider() == null || !booking.getProvider().getAccountId().equals(provider.getAccountId())) {
                throw new BusinessException("Đơn đặt lịch không thuộc nhà cung cấp này.");
            }
        }

        // 4. Tìm hội thoại PROVIDER duy nhất hiện có của cặp (customerId, providerId)
        Optional<Conversation> existingOpt = conversationRepository.findByTypeAndCustomerIdAndProviderAccountId(
                ConversationType.PROVIDER,
                customerId,
                provider.getAccountId()
        );
        if (existingOpt.isPresent()) {
            Conversation existing = existingOpt.get();
            long unreadCount = messageRepository.countUnreadByConversationId(existing.getId(), customerId);
            return conversationMapper.toDetailResponse(existing, AccountType.CUSTOMER, false, unreadCount);
        }

        // 5. Tạo mới: kiểm tra điều kiện NCC đang hoạt động & cho phép tạo hội thoại mới
        Account providerAccount = provider.getAccount();
        if (providerAccount.getStatus() != AccountStatus.ACTIVE
                || Boolean.TRUE.equals(providerAccount.getMustChangePassword())) {
            throw new BusinessException(
                    "Nhà cung cấp này hiện đang tạm ngừng hoạt động hoặc chưa hoàn tất kích hoạt, không thể bắt đầu cuộc trò chuyện mới."
            );
        }

        if (!Boolean.TRUE.equals(provider.getIsVisible())) {
            boolean hasPriorBooking = request.getBookingId() != null
                    || bookingRepository.existsByCustomerIdAndProviderAccountId(customerId, provider.getAccountId());
            if (!hasPriorBooking) {
                throw new BusinessException(
                        "Nhà cung cấp này hiện đang tạm ẩn hồ sơ, không tiếp nhận cuộc trò chuyện mới."
                );
            }
        }

        Instant now = Instant.now();
        Conversation createdConversation = new Conversation();
        createdConversation.setType(ConversationType.PROVIDER);
        createdConversation.setCustomer(customer);
        createdConversation.setProvider(provider);
        createdConversation.setComplaint(null);
        createdConversation.setCreatedAt(now);
        createdConversation.setUpdatedAt(now);

        Conversation saved = conversationRepository.saveAndFlush(createdConversation);
        return conversationMapper.toDetailResponse(saved, AccountType.CUSTOMER, true, 0L);
    }

    /**
     * UC 13 (API #2) — Danh sách hộp thư chat với các Nhà cung cấp của chính Khách hàng.
     * Hỗ trợ tìm kiếm theo tên NCC, lọc unreadOnly, phân trang (tối đa 50) và nạp batch tránh N+1.
     */
    @Transactional(readOnly = true)
    public PageResponse<ConversationSummaryResponse> getCustomerConversations(
            Long customerId,
            ConversationSearchFilter filter
    ) {
        if (customerId == null) {
            throw new AccessDeniedException("Không xác định được tài khoản Khách hàng.");
        }

        int page = (filter != null && filter.getPage() != null && filter.getPage() >= 0) ? filter.getPage() : 0;
        int size = (filter != null && filter.getSize() != null && filter.getSize() > 0)
                ? Math.min(filter.getSize(), MAX_PAGE_SIZE)
                : DEFAULT_PAGE_SIZE;

        Pageable pageable = PageRequest.of(
                page,
                size,
                Sort.by(Sort.Order.desc("updatedAt"), Sort.Order.desc("id"))
        );

        Page<Conversation> conversationPage = conversationRepository.findAll(
                ConversationSpecification.forCustomer(customerId, filter),
                pageable
        );

        return buildSummaryPage(conversationPage, customerId, AccountType.CUSTOMER);
    }

    /**
     * UC 13 (API #3) — Xem chi tiết một cuộc hội thoại với Nhà cung cấp của chính Khách hàng.
     * Tách biệt tuyệt đối loại PROVIDER với SUPPORT (trả 404 nếu là SUPPORT) và chặn IDOR (403).
     */
    @Transactional(readOnly = true)
    public ConversationDetailResponse getCustomerConversationDetail(Long customerId, Long conversationId) {
        if (customerId == null) {
            throw new AccessDeniedException("Không xác định được tài khoản Khách hàng.");
        }
        if (conversationId == null) {
            throw new ResourceNotFoundException("ID cuộc trò chuyện không hợp lệ");
        }

        Conversation conversation = conversationRepository.findByIdWithDetails(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId));

        if (conversation.getType() != ConversationType.PROVIDER) {
            throw new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId);
        }

        if (conversation.getCustomer() == null || !conversation.getCustomer().getId().equals(customerId)) {
            throw new AccessDeniedException("Bạn không có quyền truy cập cuộc trò chuyện của khách hàng khác.");
        }

        long unreadCount = messageRepository.countUnreadByConversationId(conversation.getId(), customerId);
        return conversationMapper.toDetailResponse(conversation, AccountType.CUSTOMER, false, unreadCount);
    }

    /**
     * UC 13 (API #4) — Khách hàng lấy lịch sử tin nhắn trong cuộc hội thoại với NCC (cursor beforeId + polling afterId).
     * Danh sách items luôn được sắp xếp tăng dần theo id (ASC) để FE render thẳng khung chat.
     */
    @Transactional(readOnly = true)
    public MessagePageResponse getCustomerMessages(
            Long customerId,
            Long conversationId,
            Long beforeId,
            Long afterId,
            Integer limit
    ) {
        if (customerId == null) {
            throw new AccessDeniedException("Không xác định được tài khoản Khách hàng.");
        }
        if (conversationId == null) {
            throw new ResourceNotFoundException("ID cuộc trò chuyện không hợp lệ");
        }
        if (beforeId != null && afterId != null) {
            throw new BusinessException("Không thể truyền đồng thời cả beforeId và afterId.");
        }

        Conversation conversation = conversationRepository.findByIdWithDetails(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId));

        if (conversation.getType() != ConversationType.PROVIDER) {
            throw new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId);
        }

        if (conversation.getCustomer() == null || !conversation.getCustomer().getId().equals(customerId)) {
            throw new AccessDeniedException("Bạn không có quyền xem tin nhắn trong cuộc trò chuyện của khách hàng khác.");
        }

        boolean canSend = conversationMapper.evaluateSendability(conversation).canSend();
        return loadMessagePage(conversation.getId(), canSend, beforeId, afterId, limit);
    }

    /**
     * UC 13 (API #5) — Khách hàng gửi tin nhắn văn bản tới Nhà cung cấp (tùy chọn đính kèm bookingId đúng cặp).
     * Khóa bi quan dòng conversation để đồng bộ thứ tự updated_at và kiểm tra trạng thái tài khoản hai bên.
     */
    @Transactional
    public MessageResponse sendCustomerMessage(
            Long customerId,
            Long conversationId,
            SendMessageRequest request
    ) {
        if (customerId == null) {
            throw new AccessDeniedException("Không xác định được tài khoản Khách hàng.");
        }
        if (conversationId == null) {
            throw new ResourceNotFoundException("ID cuộc trò chuyện không hợp lệ");
        }
        if (request == null) {
            throw new BusinessException("Nội dung tin nhắn không được để trống.");
        }

        String attachmentUrl = UploadedImageUrlValidator.normalizeOptional(request.getAttachmentUrl());
        String trimmedBody = validateAndTrimBody(request.getBody(), attachmentUrl != null);

        Account customer = accountRepository.findById(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy thông tin khách hàng: " + customerId));
        if (customer.getAccountType() != AccountType.CUSTOMER) {
            throw new AccessDeniedException("Tài khoản không có vai trò Khách hàng.");
        }
        if (customer.getStatus() != AccountStatus.ACTIVE) {
            throw new BusinessException("Tài khoản khách hàng chưa được kích hoạt hoặc đã bị khóa.");
        }

        // Khóa bi quan dòng conversation chống race condition khi 2 bên gửi tin / cập nhật đồng thời
        Conversation conversation = conversationRepository.findByIdForUpdate(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId));

        if (conversation.getType() != ConversationType.PROVIDER) {
            throw new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId);
        }

        if (conversation.getCustomer() == null || !conversation.getCustomer().getId().equals(customerId)) {
            throw new AccessDeniedException("Bạn không có quyền gửi tin nhắn vào cuộc trò chuyện của khách hàng khác.");
        }

        ConversationMapper.Sendability sendability = conversationMapper.evaluateSendability(conversation);
        if (!sendability.canSend()) {
            throw new BusinessException(sendability.cannotSendReason());
        }

        Booking messageBooking = resolveMessageBookingForPair(
                conversation,
                customerId,
                AccountType.CUSTOMER,
                request.getBookingId()
        );

        Instant now = Instant.now();

        Message message = new Message();
        message.setConversation(conversation);
        message.setSender(customer);
        message.setBooking(messageBooking);
        message.setBody(trimmedBody);
        message.setAttachmentUrl(attachmentUrl);
        message.setReadAt(null);
        message.setCreatedAt(now);
        Message savedMessage = messageRepository.saveAndFlush(message);

        conversation.setUpdatedAt(now);
        conversationRepository.saveAndFlush(conversation);

        MessageResponse response = messageMapper.toResponse(savedMessage);
        publishProviderMessageEvent(conversation, response);
        return response;
    }

    /**
     * UC 13 (API #6) — Khách hàng đánh dấu đã đọc toàn bộ tin nhắn chưa đọc từ Nhà cung cấp trong cuộc hội thoại.
     * Đảm bảo bất biến read_at >= created_at và idempotent (trả markedCount = 0 nếu không còn tin chưa đọc).
     */
    @Transactional
    public MarkConversationReadResponse markCustomerConversationRead(Long customerId, Long conversationId) {
        if (customerId == null) {
            throw new AccessDeniedException("Không xác định được tài khoản Khách hàng.");
        }
        if (conversationId == null) {
            throw new ResourceNotFoundException("ID cuộc trò chuyện không hợp lệ");
        }

        Account customer = accountRepository.findById(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy thông tin khách hàng: " + customerId));
        if (customer.getAccountType() != AccountType.CUSTOMER) {
            throw new AccessDeniedException("Tài khoản không có vai trò Khách hàng.");
        }
        if (customer.getStatus() != AccountStatus.ACTIVE) {
            throw new BusinessException("Tài khoản khách hàng chưa được kích hoạt hoặc đã bị khóa.");
        }

        Conversation conversation = conversationRepository.findByIdWithDetails(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId));

        if (conversation.getType() != ConversationType.PROVIDER) {
            throw new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId);
        }

        if (conversation.getCustomer() == null || !conversation.getCustomer().getId().equals(customerId)) {
            throw new AccessDeniedException("Bạn không có quyền cập nhật trạng thái đọc của cuộc trò chuyện khác.");
        }

        Instant now = Instant.now();
        int markedCount = messageRepository.markAsRead(conversation.getId(), customerId, now);
        if (markedCount > 0) {
            publishProviderReadReceiptEvent(conversation, customerId, AccountType.CUSTOMER, markedCount, now);
        }

        return MarkConversationReadResponse.builder()
                .conversationId(conversation.getId())
                .markedCount(markedCount)
                .readAt(now)
                .build();
    }

    /**
     * UC 24 (API #7) — Nhà cung cấp mở hoặc lấy cuộc hội thoại duy nhất với một Khách hàng (find-or-create an toàn đồng thời).
     * Cho phép mở trực tiếp qua customerId (không bắt buộc bookingId) hoặc mở từ bookingId thuộc chính NCC này.
     */
    @Transactional
    public ConversationDetailResponse openProviderConversation(
            Long providerId,
            OpenProviderConversationRequest request
    ) {
        if (providerId == null) {
            throw new AccessDeniedException("Không xác định được tài khoản Nhà cung cấp.");
        }

        // 1. Kiểm tra NCC còn hoạt động và đã đổi mật khẩu lần đầu (nếu vi phạm -> 403)
        providerAccountGuard.requireActive(providerId);

        ProviderProfile provider = providerProfileRepository.findByAccountIdWithAccount(providerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy hồ sơ nhà cung cấp với ID: " + providerId));
        if (provider.getAccount() == null || provider.getAccount().getAccountType() != AccountType.PROVIDER) {
            throw new AccessDeniedException("Tài khoản không có vai trò Nhà cung cấp.");
        }

        // 2. Bắt buộc truyền ít nhất 1 trong 2: customerId hoặc bookingId
        if (request == null || (request.getCustomerId() == null && request.getBookingId() == null)) {
            throw new BusinessException("Vui lòng cung cấp ID khách hàng hoặc ID đơn đặt lịch để mở cuộc trò chuyện.");
        }

        // 3. Xác định targetCustomerId (kèm kiểm tra IDOR và tính khớp cặp nếu có bookingId)
        Long targetCustomerId;
        if (request.getBookingId() != null) {
            Booking booking = bookingRepository.findById(request.getBookingId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt lịch với ID: " + request.getBookingId()));
            if (booking.getProvider() == null || !booking.getProvider().getAccountId().equals(providerId)) {
                throw new AccessDeniedException("Bạn không có quyền mở cuộc trò chuyện từ đơn đặt lịch của nhà cung cấp khác.");
            }
            if (booking.getCustomer() == null) {
                throw new BusinessException("Đơn đặt lịch không có thông tin khách hàng hợp lệ.");
            }
            if (request.getCustomerId() != null && !booking.getCustomer().getId().equals(request.getCustomerId())) {
                throw new BusinessException("Đơn đặt lịch không thuộc khách hàng này.");
            }
            targetCustomerId = booking.getCustomer().getId();
        } else {
            targetCustomerId = request.getCustomerId();
        }

        // 4. Khóa bi quan dòng tài khoản khách hàng (cùng khóa với openCustomerConversation để chống race condition 2 chiều)
        Account customer = accountRepository.findByIdForUpdate(targetCustomerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy khách hàng với ID: " + targetCustomerId));
        if (customer.getAccountType() != AccountType.CUSTOMER) {
            throw new BusinessException("Tài khoản được chọn không phải là Khách hàng.");
        }

        // 5. Tìm hội thoại PROVIDER duy nhất hiện có của cặp (targetCustomerId, providerId)
        Optional<Conversation> existingOpt = conversationRepository.findByTypeAndCustomerIdAndProviderAccountId(
                ConversationType.PROVIDER,
                targetCustomerId,
                provider.getAccountId()
        );
        if (existingOpt.isPresent()) {
            Conversation existing = existingOpt.get();
            long unreadCount = messageRepository.countUnreadByConversationId(existing.getId(), providerId);
            return conversationMapper.toDetailResponse(existing, AccountType.PROVIDER, false, unreadCount);
        }

        // 6. Tạo mới: kiểm tra tài khoản khách hàng đang ACTIVE
        if (customer.getStatus() != AccountStatus.ACTIVE) {
            throw new BusinessException(
                    "Tài khoản khách hàng hiện chưa kích hoạt hoặc đang tạm khóa, không thể bắt đầu cuộc trò chuyện mới."
            );
        }

        Instant now = Instant.now();
        Conversation createdConversation = new Conversation();
        createdConversation.setType(ConversationType.PROVIDER);
        createdConversation.setCustomer(customer);
        createdConversation.setProvider(provider);
        createdConversation.setComplaint(null);
        createdConversation.setCreatedAt(now);
        createdConversation.setUpdatedAt(now);

        Conversation saved = conversationRepository.saveAndFlush(createdConversation);
        return conversationMapper.toDetailResponse(saved, AccountType.PROVIDER, true, 0L);
    }

    /**
     * UC 24 (API #8) — Danh sách hộp thư chat của chính Nhà cung cấp với các Khách hàng.
     * Hỗ trợ tìm kiếm theo tên/SĐT khách, lọc unreadOnly, phân trang (tối đa 50) và nạp batch tránh N+1.
     */
    @Transactional(readOnly = true)
    public PageResponse<ConversationSummaryResponse> getProviderConversations(
            Long providerId,
            ConversationSearchFilter filter
    ) {
        if (providerId == null) {
            throw new AccessDeniedException("Không xác định được tài khoản Nhà cung cấp.");
        }
        providerAccountGuard.requireActive(providerId);

        int page = (filter != null && filter.getPage() != null && filter.getPage() >= 0) ? filter.getPage() : 0;
        int size = (filter != null && filter.getSize() != null && filter.getSize() > 0)
                ? Math.min(filter.getSize(), MAX_PAGE_SIZE)
                : DEFAULT_PAGE_SIZE;

        Pageable pageable = PageRequest.of(
                page,
                size,
                Sort.by(Sort.Order.desc("updatedAt"), Sort.Order.desc("id"))
        );

        Page<Conversation> conversationPage = conversationRepository.findAll(
                ConversationSpecification.forProvider(providerId, filter),
                pageable
        );

        return buildSummaryPage(conversationPage, providerId, AccountType.PROVIDER);
    }

    /**
     * UC 24 (API #9) — Nhà cung cấp xem chi tiết một cuộc hội thoại với Khách hàng.
     * Tách biệt tuyệt đối loại PROVIDER với SUPPORT (trả 404 nếu là SUPPORT) và chặn IDOR (403).
     */
    @Transactional(readOnly = true)
    public ConversationDetailResponse getProviderConversationDetail(Long providerId, Long conversationId) {
        if (providerId == null) {
            throw new AccessDeniedException("Không xác định được tài khoản Nhà cung cấp.");
        }
        providerAccountGuard.requireActive(providerId);

        if (conversationId == null) {
            throw new ResourceNotFoundException("ID cuộc trò chuyện không hợp lệ");
        }

        Conversation conversation = conversationRepository.findByIdWithDetails(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId));

        if (conversation.getType() != ConversationType.PROVIDER) {
            throw new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId);
        }

        if (conversation.getProvider() == null || !conversation.getProvider().getAccountId().equals(providerId)) {
            throw new AccessDeniedException("Bạn không có quyền truy cập cuộc trò chuyện của nhà cung cấp khác.");
        }

        long unreadCount = messageRepository.countUnreadByConversationId(conversation.getId(), providerId);
        return conversationMapper.toDetailResponse(conversation, AccountType.PROVIDER, false, unreadCount);
    }

    /**
     * UC 24 (API #10) — Nhà cung cấp lấy lịch sử tin nhắn trong cuộc hội thoại với Khách hàng (cursor beforeId + polling afterId).
     * Danh sách items luôn được sắp xếp tăng dần theo id (ASC) để FE render thẳng khung chat.
     */
    @Transactional(readOnly = true)
    public MessagePageResponse getProviderMessages(
            Long providerId,
            Long conversationId,
            Long beforeId,
            Long afterId,
            Integer limit
    ) {
        if (providerId == null) {
            throw new AccessDeniedException("Không xác định được tài khoản Nhà cung cấp.");
        }
        providerAccountGuard.requireActive(providerId);

        if (conversationId == null) {
            throw new ResourceNotFoundException("ID cuộc trò chuyện không hợp lệ");
        }
        if (beforeId != null && afterId != null) {
            throw new BusinessException("Không thể truyền đồng thời cả beforeId và afterId.");
        }

        Conversation conversation = conversationRepository.findByIdWithDetails(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId));

        if (conversation.getType() != ConversationType.PROVIDER) {
            throw new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId);
        }

        if (conversation.getProvider() == null || !conversation.getProvider().getAccountId().equals(providerId)) {
            throw new AccessDeniedException("Bạn không có quyền xem tin nhắn trong cuộc trò chuyện của nhà cung cấp khác.");
        }

        boolean canSend = conversationMapper.evaluateSendability(conversation).canSend();
        return loadMessagePage(conversation.getId(), canSend, beforeId, afterId, limit);
    }

    /**
     * UC 24 (API #11) — Nhà cung cấp gửi tin nhắn văn bản tới Khách hàng (tùy chọn đính kèm bookingId đúng cặp).
     * Khóa bi quan dòng conversation để đồng bộ thứ tự updated_at, kiểm tra trạng thái hai bên và đẩy WebSocket AFTER_COMMIT.
     */
    @Transactional
    public MessageResponse sendProviderMessage(
            Long providerId,
            Long conversationId,
            SendMessageRequest request
    ) {
        if (providerId == null) {
            throw new AccessDeniedException("Không xác định được tài khoản Nhà cung cấp.");
        }
        providerAccountGuard.requireActive(providerId);

        if (conversationId == null) {
            throw new ResourceNotFoundException("ID cuộc trò chuyện không hợp lệ");
        }
        if (request == null) {
            throw new BusinessException("Nội dung tin nhắn không được để trống.");
        }

        String attachmentUrl = UploadedImageUrlValidator.normalizeOptional(request.getAttachmentUrl());
        String trimmedBody = validateAndTrimBody(request.getBody(), attachmentUrl != null);

        Account providerAccount = accountRepository.findById(providerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản nhà cung cấp: " + providerId));
        if (providerAccount.getAccountType() != AccountType.PROVIDER) {
            throw new AccessDeniedException("Tài khoản không có vai trò Nhà cung cấp.");
        }

        // Khóa bi quan dòng conversation chống race condition khi 2 bên gửi tin / cập nhật đồng thời
        Conversation conversation = conversationRepository.findByIdForUpdate(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId));

        if (conversation.getType() != ConversationType.PROVIDER) {
            throw new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId);
        }

        if (conversation.getProvider() == null || !conversation.getProvider().getAccountId().equals(providerId)) {
            throw new AccessDeniedException("Bạn không có quyền gửi tin nhắn vào cuộc trò chuyện của nhà cung cấp khác.");
        }

        ConversationMapper.Sendability sendability = conversationMapper.evaluateSendability(conversation);
        if (!sendability.canSend()) {
            throw new BusinessException(sendability.cannotSendReason());
        }

        Booking messageBooking = resolveMessageBookingForPair(
                conversation,
                providerId,
                AccountType.PROVIDER,
                request.getBookingId()
        );

        Instant now = Instant.now();

        Message message = new Message();
        message.setConversation(conversation);
        message.setSender(providerAccount);
        message.setBooking(messageBooking);
        message.setBody(trimmedBody);
        message.setAttachmentUrl(attachmentUrl);
        message.setReadAt(null);
        message.setCreatedAt(now);
        Message savedMessage = messageRepository.saveAndFlush(message);

        conversation.setUpdatedAt(now);
        conversationRepository.saveAndFlush(conversation);

        MessageResponse response = messageMapper.toResponse(savedMessage);
        publishProviderMessageEvent(conversation, response);
        return response;
    }

    /**
     * UC 24 (API #12) — Nhà cung cấp đánh dấu đã đọc toàn bộ tin nhắn chưa đọc từ Khách hàng trong cuộc hội thoại.
     * Vẫn cho phép clear unread kể cả khi khách hàng đã bị SUSPENDED; đảm bảo bất biến read_at >= created_at và idempotent.
     */
    @Transactional
    public MarkConversationReadResponse markProviderConversationRead(Long providerId, Long conversationId) {
        if (providerId == null) {
            throw new AccessDeniedException("Không xác định được tài khoản Nhà cung cấp.");
        }
        providerAccountGuard.requireActive(providerId);

        if (conversationId == null) {
            throw new ResourceNotFoundException("ID cuộc trò chuyện không hợp lệ");
        }

        Account providerAccount = accountRepository.findById(providerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản nhà cung cấp: " + providerId));
        if (providerAccount.getAccountType() != AccountType.PROVIDER) {
            throw new AccessDeniedException("Tài khoản không có vai trò Nhà cung cấp.");
        }

        Conversation conversation = conversationRepository.findByIdWithDetails(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId));

        if (conversation.getType() != ConversationType.PROVIDER) {
            throw new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: " + conversationId);
        }

        if (conversation.getProvider() == null || !conversation.getProvider().getAccountId().equals(providerId)) {
            throw new AccessDeniedException("Bạn không có quyền cập nhật trạng thái đọc của cuộc trò chuyện khác.");
        }

        Instant now = Instant.now();
        int markedCount = messageRepository.markAsRead(conversation.getId(), providerId, now);
        if (markedCount > 0) {
            publishProviderReadReceiptEvent(conversation, providerId, AccountType.PROVIDER, markedCount, now);
        }

        return MarkConversationReadResponse.builder()
                .conversationId(conversation.getId())
                .markedCount(markedCount)
                .readAt(now)
                .build();
    }

    protected void publishProviderMessageEvent(Conversation conversation, MessageResponse response) {
        Set<Long> recipients = collectProviderConversationRecipients(conversation);
        if (recipients.isEmpty()) {
            return;
        }
        ChatRealtimeMessageEvent payload = ChatRealtimeMessageEvent.builder()
                .eventType(ChatRealtimeMessageEvent.EVENT_TYPE)
                .conversationType(ConversationType.PROVIDER)
                .conversationId(conversation.getId())
                .complaintId(null)
                .message(response)
                .build();
        eventPublisher.publishEvent(new ChatMessageCreatedEvent(recipients, payload));
    }

    protected void publishProviderReadReceiptEvent(
            Conversation conversation,
            Long readerAccountId,
            AccountType readerType,
            int markedCount,
            Instant readAt
    ) {
        Set<Long> recipients = collectProviderConversationRecipients(conversation);
        if (recipients.isEmpty()) {
            return;
        }
        ChatReadReceiptEvent payload = ChatReadReceiptEvent.builder()
                .eventType(ChatReadReceiptEvent.EVENT_TYPE)
                .conversationType(ConversationType.PROVIDER)
                .conversationId(conversation.getId())
                .readerAccountId(readerAccountId)
                .readerType(readerType)
                .markedCount(markedCount)
                .readAt(readAt)
                .build();
        eventPublisher.publishEvent(new ChatMessagesReadEvent(recipients, payload));
    }

    private Set<Long> collectProviderConversationRecipients(Conversation conversation) {
        Set<Long> recipients = new LinkedHashSet<>();
        if (conversation.getCustomer() != null && conversation.getCustomer().getId() != null) {
            recipients.add(conversation.getCustomer().getId());
        }
        if (conversation.getProvider() != null && conversation.getProvider().getAccountId() != null) {
            recipients.add(conversation.getProvider().getAccountId());
        }
        return recipients;
    }

    protected MessagePageResponse loadMessagePage(
            Long conversationId,
            boolean canSendMessage,
            Long beforeId,
            Long afterId,
            Integer limit
    ) {
        int effectiveLimit = (limit != null && limit > 0) ? Math.min(limit, MAX_MESSAGE_LIMIT) : DEFAULT_MESSAGE_LIMIT;
        Pageable fetchPage = PageRequest.of(0, effectiveLimit + 1);

        boolean hasMore;
        List<Message> selected;
        Long nextBeforeId = null;
        Long lastMessageId;

        if (afterId != null) {
            List<Message> fetched = messageRepository.findPageAfterId(conversationId, afterId, fetchPage);
            hasMore = fetched.size() > effectiveLimit;
            selected = hasMore ? new ArrayList<>(fetched.subList(0, effectiveLimit)) : new ArrayList<>(fetched);
            lastMessageId = selected.isEmpty() ? afterId : selected.get(selected.size() - 1).getId();
        } else if (beforeId != null) {
            List<Message> fetched = messageRepository.findPageBeforeId(conversationId, beforeId, fetchPage);
            hasMore = fetched.size() > effectiveLimit;
            selected = hasMore ? new ArrayList<>(fetched.subList(0, effectiveLimit)) : new ArrayList<>(fetched);
            Collections.reverse(selected);
            nextBeforeId = hasMore && !selected.isEmpty() ? selected.get(0).getId() : null;
            lastMessageId = selected.isEmpty() ? null : selected.get(selected.size() - 1).getId();
        } else {
            List<Message> fetched = messageRepository.findLatestPage(conversationId, fetchPage);
            hasMore = fetched.size() > effectiveLimit;
            selected = hasMore ? new ArrayList<>(fetched.subList(0, effectiveLimit)) : new ArrayList<>(fetched);
            Collections.reverse(selected);
            nextBeforeId = hasMore && !selected.isEmpty() ? selected.get(0).getId() : null;
            lastMessageId = selected.isEmpty() ? null : selected.get(selected.size() - 1).getId();
        }

        List<MessageResponse> items = selected.stream()
                .map(messageMapper::toResponse)
                .toList();

        return MessagePageResponse.builder()
                .conversationId(conversationId)
                .complaintId(null)
                .canSendMessage(canSendMessage)
                .hasMore(hasMore)
                .nextBeforeId(nextBeforeId)
                .lastMessageId(lastMessageId)
                .items(items)
                .build();
    }

    protected Booking resolveMessageBookingForPair(
            Conversation conversation,
            Long senderAccountId,
            AccountType senderType,
            Long requestedBookingId
    ) {
        if (requestedBookingId == null) {
            return null;
        }
        Booking booking = bookingRepository.findById(requestedBookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt lịch với ID: " + requestedBookingId));

        Long bookingCustomerId = booking.getCustomer() != null ? booking.getCustomer().getId() : null;
        Long bookingProviderId = booking.getProvider() != null ? booking.getProvider().getAccountId() : null;
        Long convCustomerId = conversation.getCustomer() != null ? conversation.getCustomer().getId() : null;
        Long convProviderId = conversation.getProvider() != null ? conversation.getProvider().getAccountId() : null;

        if (senderType == AccountType.CUSTOMER) {
            if (!senderAccountId.equals(bookingCustomerId)) {
                throw new AccessDeniedException("Bạn không có quyền đính kèm đơn đặt lịch của khách hàng khác.");
            }
            if (convProviderId == null || !convProviderId.equals(bookingProviderId)) {
                throw new BusinessException("Đơn đặt lịch đính kèm không thuộc cuộc trò chuyện giữa hai bên.");
            }
        } else if (senderType == AccountType.PROVIDER) {
            if (!senderAccountId.equals(bookingProviderId)) {
                throw new AccessDeniedException("Bạn không có quyền đính kèm đơn đặt lịch của nhà cung cấp khác.");
            }
            if (convCustomerId == null || !convCustomerId.equals(bookingCustomerId)) {
                throw new BusinessException("Đơn đặt lịch đính kèm không thuộc cuộc trò chuyện giữa hai bên.");
            }
        }
        return booking;
    }

    protected String validateAndTrimBody(String body) {
        return validateAndTrimBody(body, false);
    }

    protected String validateAndTrimBody(String body, boolean hasAttachment) {
        String trimmed = body == null ? "" : body.trim();
        if (trimmed.isEmpty()) {
            if (hasAttachment) {
                return "";
            }
            throw new BusinessException("Nội dung tin nhắn không được để trống.");
        }
        if (trimmed.length() > MAX_MESSAGE_BODY_LENGTH) {
            throw new BusinessException("Nội dung tin nhắn không được vượt quá " + MAX_MESSAGE_BODY_LENGTH + " ký tự.");
        }
        return trimmed;
    }

    protected PageResponse<ConversationSummaryResponse> buildSummaryPage(
            Page<Conversation> conversationPage,
            Long viewerAccountId,
            AccountType viewerType
    ) {
        List<Conversation> conversations = conversationPage.getContent();
        if (conversations.isEmpty()) {
            return new PageResponse<>(
                    List.of(),
                    conversationPage.getNumber(),
                    conversationPage.getSize(),
                    conversationPage.getTotalElements(),
                    conversationPage.getTotalPages()
            );
        }

        List<Long> conversationIds = conversations.stream().map(Conversation::getId).toList();

        // Batch query tin nhắn mới nhất & số tin chưa đọc để tránh N+1
        Map<Long, Message> latestMessageByConvId = messageRepository.findLatestByConversationIdIn(conversationIds)
                .stream()
                .filter(m -> m.getConversation() != null)
                .collect(Collectors.toMap(m -> m.getConversation().getId(), Function.identity(), (a, b) -> a));

        Map<Long, Long> unreadCountByConvId = new HashMap<>();
        List<Object[]> unreadRows = messageRepository.countUnreadByConversationIdIn(conversationIds, viewerAccountId);
        if (unreadRows != null) {
            for (Object[] row : unreadRows) {
                if (row != null && row.length >= 2 && row[0] != null && row[1] != null) {
                    unreadCountByConvId.put(((Number) row[0]).longValue(), ((Number) row[1]).longValue());
                }
            }
        }

        List<ConversationSummaryResponse> items = conversations.stream()
                .map(conv -> conversationMapper.toSummaryResponse(
                        conv,
                        viewerType,
                        latestMessageByConvId.get(conv.getId()),
                        unreadCountByConvId.getOrDefault(conv.getId(), 0L)
                ))
                .toList();

        return new PageResponse<>(
                items,
                conversationPage.getNumber(),
                conversationPage.getSize(),
                conversationPage.getTotalElements(),
                conversationPage.getTotalPages()
        );
    }
}
