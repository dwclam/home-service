package com.homeservice.notification.dto;

import com.homeservice.notification.enums.NotificationType;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class NotificationResponse {
    private Long id;
    private NotificationType type;
    private String title;
    private String body;
    private String linkUrl;
    private String entityType;
    private Long entityId;
    private Instant readAt;
    private Instant createdAt;
}
