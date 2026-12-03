package com.homeservice.chat.controller;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.chat.dto.request.ConversationSearchFilter;
import com.homeservice.chat.dto.request.OpenCustomerConversationRequest;
import com.homeservice.chat.dto.request.SendMessageRequest;
import com.homeservice.chat.dto.response.ConversationDetailResponse;
import com.homeservice.chat.dto.response.ConversationSummaryResponse;
import com.homeservice.chat.dto.response.MarkConversationReadResponse;
import com.homeservice.chat.dto.response.MessagePageResponse;
import com.homeservice.chat.dto.response.MessageResponse;
import com.homeservice.chat.service.ProviderChatService;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.security.CurrentAccount;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Controller dành cho Khách hàng trò chuyện với Nhà cung cấp (UC 13 — Conversation type = PROVIDER).
 */
@RestController
@RequestMapping({"/api/v1/customer/conversations", "/api/customer/conversations"})
@RequiredArgsConstructor
public class CustomerConversationController {

    private final ProviderChatService providerChatService;
    private final AccountRepository accountRepository;

    /**
     * API #1: Mở hoặc lấy cuộc hội thoại duy nhất với một Nhà cung cấp (có thể bắt đầu trước khi đặt đơn).
     * Yêu cầu quyền ROLE_CUSTOMER.
     */
    @PostMapping
    @PreAuthorize("hasRole('CUSTOMER')")
    public StandardResponse<ConversationDetailResponse> openConversation(
            Authentication authentication,
            @Valid @RequestBody OpenCustomerConversationRequest request
    ) {
        Long customerId = resolveCustomerId(authentication);
        ConversationDetailResponse response = providerChatService.openCustomerConversation(customerId, request);
        String message = response.isCreated()
                ? "Tạo cuộc trò chuyện với nhà cung cấp thành công"
                : "Lấy cuộc trò chuyện với nhà cung cấp thành công";
        return StandardResponse.success(message, response);
    }

    /**
     * API #2: Lấy danh sách hộp thư chat của khách hàng với các Nhà cung cấp (tìm kiếm, lọc unreadOnly & phân trang).
     * Yêu cầu quyền ROLE_CUSTOMER.
     */
    @GetMapping
    @PreAuthorize("hasRole('CUSTOMER')")
    public StandardResponse<PageResponse<ConversationSummaryResponse>> getMyConversations(
            Authentication authentication,
            @Valid ConversationSearchFilter filter
    ) {
        Long customerId = resolveCustomerId(authentication);
        PageResponse<ConversationSummaryResponse> response = providerChatService.getCustomerConversations(customerId, filter);
        return StandardResponse.success("Lấy danh sách cuộc trò chuyện thành công", response);
    }

    /**
     * API #3: Xem chi tiết một cuộc hội thoại của chính khách hàng với Nhà cung cấp.
     * Yêu cầu quyền ROLE_CUSTOMER và chống IDOR.
     */
    @GetMapping("/{id}")
    @PreAuthorize("hasRole('CUSTOMER')")
    public StandardResponse<ConversationDetailResponse> getMyConversationDetail(
            Authentication authentication,
            @PathVariable("id") Long conversationId
    ) {
        Long customerId = resolveCustomerId(authentication);
        ConversationDetailResponse response = providerChatService.getCustomerConversationDetail(customerId, conversationId);
        return StandardResponse.success("Lấy chi tiết cuộc trò chuyện thành công", response);
    }

    /**
     * API #4: Lấy lịch sử tin nhắn trong cuộc hội thoại với NCC (cursor beforeId tải ngược & polling afterId lấy tin mới).
     * Yêu cầu quyền ROLE_CUSTOMER và chống IDOR.
     */
    @GetMapping("/{id}/messages")
    @PreAuthorize("hasRole('CUSTOMER')")
    public StandardResponse<MessagePageResponse> getMyConversationMessages(
            Authentication authentication,
            @PathVariable("id") Long conversationId,
            @RequestParam(value = "beforeId", required = false) Long beforeId,
            @RequestParam(value = "afterId", required = false) Long afterId,
            @RequestParam(value = "limit", required = false) Integer limit
    ) {
        Long customerId = resolveCustomerId(authentication);
        MessagePageResponse response = providerChatService.getCustomerMessages(customerId, conversationId, beforeId, afterId, limit);
        return StandardResponse.success("Lấy lịch sử tin nhắn thành công", response);
    }

    /**
     * API #5: Khách hàng gửi tin nhắn văn bản tới Nhà cung cấp (tùy chọn gắn bookingId đúng cặp Khách–NCC).
     * Yêu cầu quyền ROLE_CUSTOMER và chống IDOR.
     */
    @PostMapping("/{id}/messages")
    @PreAuthorize("hasRole('CUSTOMER')")
    @ResponseStatus(HttpStatus.CREATED)
    public StandardResponse<MessageResponse> sendMyConversationMessage(
            Authentication authentication,
            @PathVariable("id") Long conversationId,
            @Valid @RequestBody SendMessageRequest request
    ) {
        Long customerId = resolveCustomerId(authentication);
        MessageResponse response = providerChatService.sendCustomerMessage(customerId, conversationId, request);
        return StandardResponse.success("Gửi tin nhắn thành công", response);
    }

    /**
     * API #6: Khách hàng đánh dấu đã đọc các tin nhắn từ Nhà cung cấp trong cuộc hội thoại.
     * Yêu cầu quyền ROLE_CUSTOMER và chống IDOR.
     */
    @PostMapping("/{id}/read")
    @PreAuthorize("hasRole('CUSTOMER')")
    public StandardResponse<MarkConversationReadResponse> markMyConversationRead(
            Authentication authentication,
            @PathVariable("id") Long conversationId
    ) {
        Long customerId = resolveCustomerId(authentication);
        MarkConversationReadResponse response = providerChatService.markCustomerConversationRead(customerId, conversationId);
        return StandardResponse.success("Đánh dấu đã đọc tin nhắn thành công", response);
    }

    private Long resolveCustomerId(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new AccessDeniedException("Yêu cầu chưa được xác thực");
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof CurrentAccount currentAccount) {
            if (currentAccount.getAccountType() != null
                    && !AccountType.CUSTOMER.name().equalsIgnoreCase(currentAccount.getAccountType())) {
                throw new AccessDeniedException("Tài khoản không có vai trò Khách hàng");
            }
            return currentAccount.getId();
        }
        String identifier = authentication.getName();
        if (identifier == null || identifier.isBlank() || "anonymousUser".equalsIgnoreCase(identifier)) {
            throw new AccessDeniedException("Không xác định được danh tính người dùng");
        }
        return accountRepository.findByEmail(identifier)
                .map(acc -> {
                    if (acc.getAccountType() != AccountType.CUSTOMER) {
                        throw new AccessDeniedException("Tài khoản không có vai trò Khách hàng");
                    }
                    return acc.getId();
                })
                .orElseGet(() -> {
                    try {
                        Long accountId = Long.parseLong(identifier);
                        Account acc = accountRepository.findById(accountId)
                                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản người dùng: " + identifier));
                        if (acc.getAccountType() != AccountType.CUSTOMER) {
                            throw new AccessDeniedException("Tài khoản không có vai trò Khách hàng");
                        }
                        return acc.getId();
                    } catch (NumberFormatException e) {
                        throw new ResourceNotFoundException("Không tìm thấy tài khoản người dùng: " + identifier);
                    }
                });
    }
}
