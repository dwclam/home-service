package com.homeservice.chat.dto.response;

import com.homeservice.chat.enums.ConversationType;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/**
 * DTO chi tiết 1 cuộc hội thoại Chat Khách – NCC (UC 13 & UC 24).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ConversationDetailResponse {

    private Long id;
    private ConversationType type;
    private boolean created;
    private ConversationCounterpartResponse counterpart;
    private long unreadCount;
    private boolean canSendMessage;
    private String cannotSendReason;
    private Instant lastMessageAt;
    private Instant createdAt;
    private Instant updatedAt;
}
