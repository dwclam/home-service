package com.homeservice.chat.controller;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.chat.dto.request.ConversationSearchFilter;
import com.homeservice.chat.dto.request.OpenProviderConversationRequest;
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
 * Controller dành cho Nhà cung cấp trò chuyện với Khách hàng (UC 24 — Conversation type = PROVIDER).
 */
@RestController
@RequestMapping({"/api/v1/provider/conversations", "/api/provider/conversations"})
@RequiredArgsConstructor
public class ProviderConversationController {

    private final ProviderChatService providerChatService;
    private final AccountRepository accountRepository;

    /**
     * API #7: Nhà cung cấp mở hoặc lấy cuộc hội thoại duy nhất với một Khách hàng
     * (truyền customerId trực tiếp không cần đơn, hoặc truyền bookingId thuộc chính NCC này).
     * Yêu cầu quyền ROLE_PROVIDER.
     */
    @PostMapping
    @PreAuthorize("hasRole('PROVIDER')")
    public StandardResponse<ConversationDetailResponse> openConversation(
            Authentication authentication,
            @Valid @RequestBody(required = false) OpenProviderConversationRequest request
    ) {
        Long providerId = resolveProviderAccountId(authentication);
        ConversationDetailResponse response = providerChatService.openProviderConversation(providerId, request);
        String message = response.isCreated()
                ? "Tạo cuộc trò chuyện với khách hàng thành công"
                : "Lấy cuộc trò chuyện với khách hàng thành công";
        return StandardResponse.success(message, response);
    }

    /**
     * API #8: Lấy danh sách hộp thư chat của Nhà cung cấp với các Khách hàng (tìm theo tên/SĐT khách, lọc unreadOnly & phân trang).
     * Yêu cầu quyền ROLE_PROVIDER.
     */
    @GetMapping
    @PreAuthorize("hasRole('PROVIDER')")
    public StandardResponse<PageResponse<ConversationSummaryResponse>> getMyConversations(
            Authentication authentication,
            @Valid ConversationSearchFilter filter
    ) {
        Long providerId = resolveProviderAccountId(authentication);
        PageResponse<ConversationSummaryResponse> response = providerChatService.getProviderConversations(providerId, filter);
        return StandardResponse.success("Lấy danh sách cuộc trò chuyện thành công", response);
    }

    /**
     * API #9: Nhà cung cấp xem chi tiết một cuộc hội thoại của chính mình với Khách hàng.
     * Yêu cầu quyền ROLE_PROVIDER và chống IDOR.
     */
    @GetMapping("/{id}")
    @PreAuthorize("hasRole('PROVIDER')")
    public StandardResponse<ConversationDetailResponse> getMyConversationDetail(
            Authentication authentication,
            @PathVariable("id") Long conversationId
    ) {
        Long providerId = resolveProviderAccountId(authentication);
        ConversationDetailResponse response = providerChatService.getProviderConversationDetail(providerId, conversationId);
        return StandardResponse.success("Lấy chi tiết cuộc trò chuyện thành công", response);
    }

    /**
     * API #10: Nhà cung cấp lấy lịch sử tin nhắn trong cuộc hội thoại với Khách hàng (cursor beforeId & polling afterId).
     * Yêu cầu quyền ROLE_PROVIDER và chống IDOR.
     */
    @GetMapping("/{id}/messages")
    @PreAuthorize("hasRole('PROVIDER')")
    public StandardResponse<MessagePageResponse> getMyConversationMessages(
            Authentication authentication,
            @PathVariable("id") Long conversationId,
            @RequestParam(value = "beforeId", required = false) Long beforeId,
            @RequestParam(value = "afterId", required = false) Long afterId,
            @RequestParam(value = "limit", required = false) Integer limit
    ) {
        Long providerId = resolveProviderAccountId(authentication);
        MessagePageResponse response = providerChatService.getProviderMessages(
                providerId, conversationId, beforeId, afterId, limit
        );
        return StandardResponse.success("Lấy lịch sử tin nhắn thành công", response);
    }

    /**
     * API #11: Nhà cung cấp gửi tin nhắn văn bản tới Khách hàng (tùy chọn gắn bookingId đúng cặp Khách–NCC).
     * Yêu cầu quyền ROLE_PROVIDER và chống IDOR.
     */
    @PostMapping("/{id}/messages")
    @PreAuthorize("hasRole('PROVIDER')")
    @ResponseStatus(HttpStatus.CREATED)
    public StandardResponse<MessageResponse> sendMyConversationMessage(
            Authentication authentication,
            @PathVariable("id") Long conversationId,
            @Valid @RequestBody SendMessageRequest request
    ) {
        Long providerId = resolveProviderAccountId(authentication);
        MessageResponse response = providerChatService.sendProviderMessage(providerId, conversationId, request);
        return StandardResponse.success("Gửi tin nhắn thành công", response);
    }

    /**
     * API #12: Nhà cung cấp đánh dấu đã đọc các tin nhắn từ Khách hàng trong cuộc hội thoại.
     * Yêu cầu quyền ROLE_PROVIDER và chống IDOR.
     */
    @PostMapping("/{id}/read")
    @PreAuthorize("hasRole('PROVIDER')")
    public StandardResponse<MarkConversationReadResponse> markMyConversationRead(
            Authentication authentication,
            @PathVariable("id") Long conversationId
    ) {
        Long providerId = resolveProviderAccountId(authentication);
        MarkConversationReadResponse response = providerChatService.markProviderConversationRead(providerId, conversationId);
        return StandardResponse.success("Đánh dấu đã đọc tin nhắn thành công", response);
    }

    private Long resolveProviderAccountId(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new AccessDeniedException("Yêu cầu chưa được xác thực");
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof CurrentAccount currentAccount) {
            if (currentAccount.getAccountType() != null
                    && !AccountType.PROVIDER.name().equalsIgnoreCase(currentAccount.getAccountType())) {
                throw new AccessDeniedException("Tài khoản không có vai trò Nhà cung cấp");
            }
            return currentAccount.getId();
        }
        String identifier = authentication.getName();
        if (identifier == null || identifier.isBlank() || "anonymousUser".equalsIgnoreCase(identifier)) {
            throw new AccessDeniedException("Không xác định được danh tính người dùng");
        }
        return accountRepository.findByEmail(identifier)
                .map(acc -> {
                    if (acc.getAccountType() != AccountType.PROVIDER) {
                        throw new AccessDeniedException("Tài khoản không có vai trò Nhà cung cấp");
                    }
                    return acc.getId();
                })
                .orElseGet(() -> {
                    try {
                        Long accountId = Long.parseLong(identifier);
                        Account acc = accountRepository.findById(accountId)
                                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản người dùng: " + identifier));
                        if (acc.getAccountType() != AccountType.PROVIDER) {
                            throw new AccessDeniedException("Tài khoản không có vai trò Nhà cung cấp");
                        }
                        return acc.getId();
                    } catch (NumberFormatException e) {
                        throw new ResourceNotFoundException("Không tìm thấy tài khoản người dùng: " + identifier);
                    }
                });
    }
}
