package com.homeservice.chat.event;

import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Sự kiện nội bộ Spring được phát khi một tin nhắn chat mới được lưu trong transaction.
 * ChatRealtimeBroadcaster chỉ đẩy qua WebSocket sau khi transaction DB COMMIT thành công.
 */
public record ChatMessageCreatedEvent(
        Set<Long> recipientAccountIds,
        ChatRealtimeMessageEvent payload
) {
    public ChatMessageCreatedEvent {
        recipientAccountIds = recipientAccountIds == null
                ? Set.of()
                : recipientAccountIds.stream()
                .filter(Objects::nonNull)
                .collect(Collectors.toUnmodifiableSet());
    }
}
