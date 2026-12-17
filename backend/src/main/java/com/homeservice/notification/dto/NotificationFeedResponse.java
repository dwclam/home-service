package com.homeservice.notification.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class NotificationFeedResponse {
    private List<NotificationResponse> items;
    private long unreadCount;
    private int page;
    private int size;
    private long totalElements;
    private int totalPages;
}
