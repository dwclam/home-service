package com.homeservice.notification.service;

import com.homeservice.notification.dto.NotificationFeedResponse;
import com.homeservice.notification.dto.NotificationResponse;
import com.homeservice.notification.entity.Notification;
import com.homeservice.notification.enums.NotificationType;
import com.homeservice.notification.event.NotificationCreatedEvent;
import com.homeservice.notification.event.NotificationRealtimeEvent;
import com.homeservice.notification.repository.NotificationRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

@Service
@RequiredArgsConstructor
@Slf4j
public class NotificationService {

    private static final int DEFAULT_PAGE_SIZE = 15;
    private static final int MAX_PAGE_SIZE = 50;

    private final NotificationRepository notificationRepository;
    private final ApplicationEventPublisher eventPublisher;

    /**
     * Tạo thông báo bền vững trong DB (tham gia transaction hiện tại của luồng nghiệp vụ)
     * và lên lịch đẩy realtime qua STOMP AFTER_COMMIT.
     */
    @Transactional
    public NotificationResponse notifyUser(
            Long recipientAccountId,
            NotificationType type,
            String title,
            String body,
            String linkUrl,
            String entityType,
            Long entityId
    ) {
        if (recipientAccountId == null || type == null) {
            return null;
        }
        Notification entity = new Notification();
        entity.setRecipientAccountId(recipientAccountId);
        entity.setType(type);
        entity.setTitle(truncate(title, 180));
        entity.setBody(truncate(body, 500));
        entity.setLinkUrl(truncate(linkUrl, 255));
        entity.setEntityType(truncate(entityType, 40));
        entity.setEntityId(entityId);
        entity.setCreatedAt(Instant.now());

        Notification saved = notificationRepository.save(entity);
        NotificationResponse response = toResponse(saved);

        NotificationRealtimeEvent realtimeEvent = NotificationRealtimeEvent.builder()
                .eventType(NotificationRealtimeEvent.EVENT_TYPE)
                .notification(response)
                .build();
        eventPublisher.publishEvent(new NotificationCreatedEvent(recipientAccountId, realtimeEvent));
        return response;
    }

    @Transactional(readOnly = true)
    public NotificationFeedResponse getNotifications(Long accountId, boolean unreadOnly, int page, int size) {
        requireAccountId(accountId);
        int safePage = Math.max(0, page);
        int safeSize = Math.max(1, Math.min(size <= 0 ? DEFAULT_PAGE_SIZE : size, MAX_PAGE_SIZE));
        Pageable pageable = PageRequest.of(safePage, safeSize);

        Page<Notification> result = unreadOnly
                ? notificationRepository.findByRecipientAccountIdAndReadAtIsNullOrderByCreatedAtDescIdDesc(accountId, pageable)
                : notificationRepository.findByRecipientAccountIdOrderByCreatedAtDescIdDesc(accountId, pageable);

        long unreadCount = notificationRepository.countByRecipientAccountIdAndReadAtIsNull(accountId);
        List<NotificationResponse> items = result.getContent().stream().map(this::toResponse).toList();

        return NotificationFeedResponse.builder()
                .items(items)
                .unreadCount(unreadCount)
                .page(result.getNumber())
                .size(result.getSize())
                .totalElements(result.getTotalElements())
                .totalPages(result.getTotalPages())
                .build();
    }

    @Transactional
    public long markAsRead(Long accountId, Long notificationId) {
        requireAccountId(accountId);
        if (notificationId != null && notificationId > 0) {
            notificationRepository.markOneAsRead(notificationId, accountId, Instant.now());
        }
        return notificationRepository.countByRecipientAccountIdAndReadAtIsNull(accountId);
    }

    @Transactional
    public int markAllAsRead(Long accountId) {
        requireAccountId(accountId);
        return notificationRepository.markAllAsRead(accountId, Instant.now());
    }

    private NotificationResponse toResponse(Notification entity) {
        return NotificationResponse.builder()
                .id(entity.getId())
                .type(entity.getType())
                .title(entity.getTitle())
                .body(entity.getBody())
                .linkUrl(entity.getLinkUrl())
                .entityType(entity.getEntityType())
                .entityId(entity.getEntityId())
                .readAt(entity.getReadAt())
                .createdAt(entity.getCreatedAt())
                .build();
    }

    private void requireAccountId(Long accountId) {
        if (accountId == null) {
            throw new AccessDeniedException("Yêu cầu chưa được xác thực.");
        }
    }

    private String truncate(String value, int maxLen) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.length() <= maxLen ? trimmed : trimmed.substring(0, maxLen);
    }
}
