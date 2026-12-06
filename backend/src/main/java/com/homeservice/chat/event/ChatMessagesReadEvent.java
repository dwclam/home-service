package com.homeservice.chat.event;

import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Sự kiện nội bộ Spring được phát khi các tin nhắn chưa đọc trong cuộc hội thoại được đánh dấu đã đọc.
 * ChatRealtimeBroadcaster chỉ đẩy qua WebSocket sau khi transaction DB COMMIT thành công.
 */
public record ChatMessagesReadEvent(
        Set<Long> recipientAccountIds,
        ChatReadReceiptEvent payload
) {
    public ChatMessagesReadEvent {
        recipientAccountIds = recipientAccountIds == null
                ? Set.of()
                : recipientAccountIds.stream()
                .filter(Objects::nonNull)
                .collect(Collectors.toUnmodifiableSet());
    }
}
