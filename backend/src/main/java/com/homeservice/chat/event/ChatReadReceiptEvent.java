package com.homeservice.chat.event;

import com.homeservice.account.enums.AccountType;
import com.homeservice.chat.enums.ConversationType;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/**
 * Payload WebSocket đẩy xuống kênh /user/queue/read-receipts khi có tin nhắn được đánh dấu đã đọc.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ChatReadReceiptEvent {

    public static final String EVENT_TYPE = "MESSAGES_READ";

    @Builder.Default
    private String eventType = EVENT_TYPE;

    private ConversationType conversationType;
    private Long conversationId;
    private Long readerAccountId;
    private AccountType readerType;
    private int markedCount;
    private Instant readAt;
}
