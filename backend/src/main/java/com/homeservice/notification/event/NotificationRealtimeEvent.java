package com.homeservice.notification.event;

import com.homeservice.notification.dto.NotificationResponse;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class NotificationRealtimeEvent {
    public static final String EVENT_TYPE = "NOTIFICATION_CREATED";

    private String eventType;
    private NotificationResponse notification;
}
