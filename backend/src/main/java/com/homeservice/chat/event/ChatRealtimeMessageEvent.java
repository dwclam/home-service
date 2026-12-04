package com.homeservice.chat.event;

import com.homeservice.chat.dto.response.MessageResponse;
import com.homeservice.chat.enums.ConversationType;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Payload WebSocket đẩy xuống kênh /user/queue/messages khi có tin nhắn mới được lưu thành công.
 * Dùng chung cho cả Chat Khách–NCC (PROVIDER) và Chat Hỗ trợ (SUPPORT).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ChatRealtimeMessageEvent {

    public static final String EVENT_TYPE = "MESSAGE_CREATED";

    @Builder.Default
    private String eventType = EVENT_TYPE;

    private ConversationType conversationType;
    private Long conversationId;
    private Long complaintId;
    private MessageResponse message;
}
