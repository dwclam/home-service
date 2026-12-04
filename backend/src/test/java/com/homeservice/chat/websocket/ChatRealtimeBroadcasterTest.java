package com.homeservice.chat.websocket;

import com.homeservice.account.enums.AccountType;
import com.homeservice.chat.dto.response.MessageResponse;
import com.homeservice.chat.enums.ConversationType;
import com.homeservice.chat.event.ChatMessageCreatedEvent;
import com.homeservice.chat.event.ChatMessagesReadEvent;
import com.homeservice.chat.event.ChatReadReceiptEvent;
import com.homeservice.chat.event.ChatRealtimeBroadcaster;
import com.homeservice.chat.event.ChatRealtimeMessageEvent;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

@ExtendWith(MockitoExtension.class)
@DisplayName("UC 13 - Kiểm thử Unit ChatRealtimeBroadcaster (Push AFTER_COMMIT tới user queues)")
class ChatRealtimeBroadcasterTest {

    @Mock
    private SimpMessagingTemplate messagingTemplate;

    @InjectMocks
    private ChatRealtimeBroadcaster broadcaster;

    @Test
    @DisplayName("onMessageCreated - Đẩy payload tới toàn bộ người nhận và không bị gián đoạn nếu 1 người nhận lỗi")
    void shouldDeliverMessageToAllRecipientsEvenIfOneFails() {
        ChatRealtimeMessageEvent payload = ChatRealtimeMessageEvent.builder()
                .conversationType(ConversationType.PROVIDER)
                .conversationId(50L)
                .message(MessageResponse.builder().id(701L).body("Xin chào").build())
                .build();

        Set<Long> recipients = new LinkedHashSet<>(List.of(5L, 2L));
        doThrow(new RuntimeException("Simulated broker failure"))
                .when(messagingTemplate).convertAndSendToUser("5", ChatRealtimeBroadcaster.QUEUE_MESSAGES, payload);
        doNothing()
                .when(messagingTemplate).convertAndSendToUser("2", ChatRealtimeBroadcaster.QUEUE_MESSAGES, payload);

        broadcaster.onMessageCreated(new ChatMessageCreatedEvent(recipients, payload));

        verify(messagingTemplate).convertAndSendToUser("5", ChatRealtimeBroadcaster.QUEUE_MESSAGES, payload);
        verify(messagingTemplate).convertAndSendToUser("2", ChatRealtimeBroadcaster.QUEUE_MESSAGES, payload);
    }

    @Test
    @DisplayName("onMessagesRead - Đẩy read-receipt tới /queue/read-receipts cho cả hai bên và bỏ qua sự kiện rỗng")
    void shouldDeliverReadReceiptToAllRecipientsAndIgnoreEmptyEvents() {
        ChatReadReceiptEvent payload = ChatReadReceiptEvent.builder()
                .conversationType(ConversationType.PROVIDER)
                .conversationId(50L)
                .readerAccountId(5L)
                .readerType(AccountType.CUSTOMER)
                .markedCount(2)
                .readAt(Instant.now())
                .build();

        broadcaster.onMessagesRead(new ChatMessagesReadEvent(Set.of(5L, 2L), payload));

        verify(messagingTemplate).convertAndSendToUser("5", ChatRealtimeBroadcaster.QUEUE_READ_RECEIPTS, payload);
        verify(messagingTemplate).convertAndSendToUser("2", ChatRealtimeBroadcaster.QUEUE_READ_RECEIPTS, payload);

        // Sự kiện rỗng -> không tương tác broker
        broadcaster.onMessageCreated(new ChatMessageCreatedEvent(Set.of(), null));
        broadcaster.onMessagesRead(new ChatMessagesReadEvent(Set.of(), null));
    }

    @Test
    @DisplayName("onMessageCreated - Bỏ qua khi danh sách người nhận rỗng")
    void shouldSkipWhenNoRecipients() {
        ChatRealtimeMessageEvent payload = ChatRealtimeMessageEvent.builder()
                .conversationType(ConversationType.SUPPORT)
                .conversationId(10L)
                .complaintId(99L)
                .build();
        broadcaster.onMessageCreated(new ChatMessageCreatedEvent(Set.of(), payload));
        verifyNoInteractions(messagingTemplate);
    }
}
