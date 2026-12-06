package com.homeservice.chat.dto.response;

import com.homeservice.account.enums.AccountType;
import com.homeservice.chat.enums.ConversationType;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/**
 * DTO tóm tắt cuộc hội thoại trong danh sách hộp thư Chat Khách – NCC (UC 13 & UC 24).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ConversationSummaryResponse {

    private Long id;
    private ConversationType type;
    private ConversationCounterpartResponse counterpart;
    private Long lastMessageId;
    private String lastMessagePreview;
    private Long lastMessageSenderId;
    private AccountType lastMessageSenderType;
    private Instant lastMessageAt;
    private long unreadCount;
    private boolean canSendMessage;
    private Instant createdAt;
    private Instant updatedAt;
}
