package com.homeservice.notification.event;

public record NotificationCreatedEvent(
        Long recipientAccountId,
        NotificationRealtimeEvent payload
) {
}
