package com.homeservice.chat.event;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Listener lắng nghe sự kiện chat sau khi DB COMMIT thành công để đẩy thông báo realtime qua STOMP/WebSocket.
 * Đảm bảo không bao giờ đẩy tin nhắn "ma" nếu transaction bị rollback, và lỗi đẩy tới 1 người nhận không ảnh hưởng người khác.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class ChatRealtimeBroadcaster {

    public static final String QUEUE_MESSAGES = "/queue/messages";
    public static final String QUEUE_READ_RECEIPTS = "/queue/read-receipts";

    private final SimpMessagingTemplate messagingTemplate;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onMessageCreated(ChatMessageCreatedEvent event) {
        if (event == null || event.payload() == null || event.recipientAccountIds().isEmpty()) {
            return;
        }
        for (Long recipientAccountId : event.recipientAccountIds()) {
            try {
                messagingTemplate.convertAndSendToUser(
                        String.valueOf(recipientAccountId),
                        QUEUE_MESSAGES,
                        event.payload()
                );
            } catch (Exception ex) {
                log.warn("Không thể đẩy sự kiện tin nhắn WebSocket tới tài khoản {}: {}",
                        recipientAccountId, ex.getMessage());
            }
        }
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onMessagesRead(ChatMessagesReadEvent event) {
        if (event == null || event.payload() == null || event.recipientAccountIds().isEmpty()) {
            return;
        }
        for (Long recipientAccountId : event.recipientAccountIds()) {
            try {
                messagingTemplate.convertAndSendToUser(
                        String.valueOf(recipientAccountId),
                        QUEUE_READ_RECEIPTS,
                        event.payload()
                );
            } catch (Exception ex) {
                log.warn("Không thể đẩy sự kiện read-receipt WebSocket tới tài khoản {}: {}",
                        recipientAccountId, ex.getMessage());
            }
        }
    }
}
