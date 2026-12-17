package com.homeservice.notification.repository;

import com.homeservice.notification.entity.Notification;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;

@Repository
public interface NotificationRepository extends JpaRepository<Notification, Long> {

    Page<Notification> findByRecipientAccountIdOrderByCreatedAtDescIdDesc(
            Long recipientAccountId,
            Pageable pageable
    );

    Page<Notification> findByRecipientAccountIdAndReadAtIsNullOrderByCreatedAtDescIdDesc(
            Long recipientAccountId,
            Pageable pageable
    );

    long countByRecipientAccountIdAndReadAtIsNull(Long recipientAccountId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE Notification n SET n.readAt = :now " +
           "WHERE n.id = :id AND n.recipientAccountId = :recipientAccountId AND n.readAt IS NULL")
    int markOneAsRead(
            @Param("id") Long id,
            @Param("recipientAccountId") Long recipientAccountId,
            @Param("now") Instant now
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE Notification n SET n.readAt = :now " +
           "WHERE n.recipientAccountId = :recipientAccountId AND n.readAt IS NULL")
    int markAllAsRead(
            @Param("recipientAccountId") Long recipientAccountId,
            @Param("now") Instant now
    );
}
