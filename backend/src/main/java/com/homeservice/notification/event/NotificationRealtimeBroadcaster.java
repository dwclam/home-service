package com.homeservice.notification.event;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Đẩy thông báo realtime qua STOMP WebSocket (/user/queue/notifications) sau khi DB COMMIT thành công.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class NotificationRealtimeBroadcaster {

    public static final String QUEUE_NOTIFICATIONS = "/queue/notifications";

    private final SimpMessagingTemplate messagingTemplate;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onNotificationCreated(NotificationCreatedEvent event) {
        if (event == null || event.recipientAccountId() == null || event.payload() == null) {
            return;
        }
        try {
            messagingTemplate.convertAndSendToUser(
                    String.valueOf(event.recipientAccountId()),
                    QUEUE_NOTIFICATIONS,
                    event.payload()
            );
        } catch (Exception ex) {
            log.warn("Không thể đẩy thông báo WebSocket tới tài khoản {}: {}",
                    event.recipientAccountId(), ex.getMessage());
        }
    }
}
