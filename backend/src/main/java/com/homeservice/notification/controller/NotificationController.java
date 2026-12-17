package com.homeservice.notification.controller;

import com.homeservice.common.dto.StandardResponse;
import com.homeservice.notification.dto.NotificationFeedResponse;
import com.homeservice.notification.service.NotificationService;
import com.homeservice.security.CurrentAccount;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping({"/api/v1/notifications", "/api/notifications"})
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notificationService;

    @GetMapping
    public ResponseEntity<StandardResponse<NotificationFeedResponse>> getMyNotifications(
            @AuthenticationPrincipal CurrentAccount currentAccount,
            @RequestParam(value = "unreadOnly", defaultValue = "false") boolean unreadOnly,
            @RequestParam(value = "page", defaultValue = "0") int page,
            @RequestParam(value = "size", defaultValue = "15") int size
    ) {
        NotificationFeedResponse feed = notificationService.getNotifications(
                currentAccount != null ? currentAccount.getId() : null,
                unreadOnly,
                page,
                size
        );
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(StandardResponse.success("Lấy danh sách thông báo thành công", feed));
    }

    @PostMapping("/{id}/read")
    public ResponseEntity<StandardResponse<Map<String, Object>>> markOneRead(
            @AuthenticationPrincipal CurrentAccount currentAccount,
            @PathVariable("id") Long notificationId
    ) {
        long unreadCount = notificationService.markAsRead(
                currentAccount != null ? currentAccount.getId() : null,
                notificationId
        );
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(StandardResponse.success("Đã đánh dấu thông báo là đã đọc", Map.of("unreadCount", unreadCount)));
    }

    @PostMapping("/read-all")
    public ResponseEntity<StandardResponse<Map<String, Object>>> markAllRead(
            @AuthenticationPrincipal CurrentAccount currentAccount
    ) {
        int updatedCount = notificationService.markAllAsRead(
                currentAccount != null ? currentAccount.getId() : null
        );
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(StandardResponse.success("Đã đánh dấu tất cả thông báo là đã đọc", Map.of(
                        "updatedCount", updatedCount,
                        "unreadCount", 0L
                )));
    }
}
