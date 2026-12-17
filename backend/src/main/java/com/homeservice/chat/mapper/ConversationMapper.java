package com.homeservice.chat.mapper;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.chat.dto.response.ConversationCounterpartResponse;
import com.homeservice.chat.dto.response.ConversationDetailResponse;
import com.homeservice.chat.dto.response.ConversationSummaryResponse;
import com.homeservice.chat.entity.Conversation;
import com.homeservice.chat.entity.Message;
import com.homeservice.provider.entity.ProviderProfile;
import org.springframework.stereotype.Component;

import java.time.Instant;

/**
 * Mapper chuyển đổi Entity Conversation (type = PROVIDER) sang DTO dùng chung cho UC 13 (Khách) và UC 24 (NCC).
 */
@Component
public class ConversationMapper {

    private static final int PREVIEW_MAX_LENGTH = 120;

    public record Sendability(boolean canSend, String cannotSendReason) {
    }

    public ConversationSummaryResponse toSummaryResponse(
            Conversation conversation,
            AccountType viewerType,
            Message latestMessage,
            long unreadCount
    ) {
        if (conversation == null) {
            return null;
        }
        Sendability sendability = evaluateSendability(conversation);
        Account latestSender = latestMessage != null ? latestMessage.getSender() : null;
        Instant lastMessageAt = latestMessage != null ? latestMessage.getCreatedAt() : null;

        return ConversationSummaryResponse.builder()
                .id(conversation.getId())
                .type(conversation.getType())
                .counterpart(buildCounterpart(conversation, viewerType))
                .lastMessageId(latestMessage != null ? latestMessage.getId() : null)
                .lastMessagePreview(latestMessage != null ? buildMessagePreview(latestMessage) : null)
                .lastMessageSenderId(latestSender != null ? latestSender.getId() : null)
                .lastMessageSenderType(latestSender != null ? latestSender.getAccountType() : null)
                .lastMessageAt(lastMessageAt)
                .unreadCount(Math.max(unreadCount, 0L))
                .canSendMessage(sendability.canSend())
                .createdAt(conversation.getCreatedAt())
                .updatedAt(conversation.getUpdatedAt())
                .build();
    }

    public ConversationDetailResponse toDetailResponse(
            Conversation conversation,
            AccountType viewerType,
            boolean created,
            long unreadCount
    ) {
        if (conversation == null) {
            return null;
        }
        Sendability sendability = evaluateSendability(conversation);

        return ConversationDetailResponse.builder()
                .id(conversation.getId())
                .type(conversation.getType())
                .created(created)
                .counterpart(buildCounterpart(conversation, viewerType))
                .unreadCount(Math.max(unreadCount, 0L))
                .canSendMessage(sendability.canSend())
                .cannotSendReason(sendability.cannotSendReason())
                .lastMessageAt(conversation.getUpdatedAt())
                .createdAt(conversation.getCreatedAt())
                .updatedAt(conversation.getUpdatedAt())
                .build();
    }

    /**
     * Đánh giá khả năng tiếp tục gửi tin nhắn dựa trên trạng thái thực tế của cả Khách hàng và Nhà cung cấp.
     */
    public Sendability evaluateSendability(Conversation conversation) {
        if (conversation == null) {
            return new Sendability(false, "Cuộc trò chuyện không hợp lệ.");
        }
        Account customer = conversation.getCustomer();
        if (customer == null || customer.getStatus() != AccountStatus.ACTIVE) {
            return new Sendability(false, "Tài khoản khách hàng hiện không còn hoạt động, không thể gửi thêm tin nhắn.");
        }

        ProviderProfile provider = conversation.getProvider();
        Account providerAccount = provider != null ? provider.getAccount() : null;
        if (provider == null || providerAccount == null || providerAccount.getStatus() != AccountStatus.ACTIVE) {
            return new Sendability(false, "Nhà cung cấp hiện đang tạm ngừng hoạt động, không thể gửi thêm tin nhắn.");
        }

        if (Boolean.TRUE.equals(providerAccount.getMustChangePassword())) {
            return new Sendability(false, "Tài khoản nhà cung cấp chưa hoàn tất kích hoạt bảo mật, tạm thời chưa thể gửi tin nhắn.");
        }

        return new Sendability(true, null);
    }

    private ConversationCounterpartResponse buildCounterpart(Conversation conversation, AccountType viewerType) {
        if (viewerType == AccountType.CUSTOMER) {
            ProviderProfile provider = conversation.getProvider();
            if (provider == null) {
                return null;
            }
            Account providerAccount = provider.getAccount();
            return ConversationCounterpartResponse.builder()
                    .accountId(provider.getAccountId())
                    .accountType(AccountType.PROVIDER)
                    .displayName(providerAccount != null ? providerAccount.getDisplayName() : provider.getBusinessName())
                    .businessName(provider.getBusinessName())
                    .logoUrl(provider.getLogoUrl())
                    .city(provider.getCity())
                    .phone(providerAccount != null ? providerAccount.getPhone() : null)
                    .accountStatus(providerAccount != null ? providerAccount.getStatus() : null)
                    .isVisible(provider.getIsVisible())
                    .build();
        }

        Account customer = conversation.getCustomer();
        if (customer == null) {
            return null;
        }
        return ConversationCounterpartResponse.builder()
                .accountId(customer.getId())
                .accountType(AccountType.CUSTOMER)
                .displayName(customer.getDisplayName())
                .businessName(null)
                .logoUrl(null)
                .city(null)
                .phone(customer.getPhone())
                .accountStatus(customer.getStatus())
                .isVisible(null)
                .build();
    }

    private String buildMessagePreview(Message latestMessage) {
        if (latestMessage == null) {
            return null;
        }
        String text = latestMessage.getBody();
        if (text != null && !text.trim().isEmpty()) {
            return truncatePreview(text);
        }
        if (latestMessage.getAttachmentUrl() != null && !latestMessage.getAttachmentUrl().isBlank()) {
            return "[Hình ảnh]";
        }
        return null;
    }

    private String truncatePreview(String text) {
        if (text == null) {
            return null;
        }
        String normalized = text.trim();
        if (normalized.length() <= PREVIEW_MAX_LENGTH) {
            return normalized;
        }
        return normalized.substring(0, PREVIEW_MAX_LENGTH - 3) + "...";
    }
}
