package com.homeservice.notification.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Đảm bảo bảng notifications không bị vướng cột legacy recipient_id NOT NULL (từ schema-v1 cũ)
 * khiến các giao dịch phát sinh thông báo (như đặt lịch BOOKING_CREATED) bị lỗi constraint 23502.
 */
@Component
@Profile("!test")
@RequiredArgsConstructor
@Slf4j
public class NotificationSchemaCompatibilityRunner implements CommandLineRunner {

    private final JdbcTemplate jdbcTemplate;

    @Override
    public void run(String... args) {
        try {
            Integer notNullCount = jdbcTemplate.queryForObject(
                    """
                    SELECT COUNT(*)
                    FROM information_schema.columns
                    WHERE table_schema = current_schema()
                      AND table_name = 'notifications'
                      AND column_name = 'recipient_id'
                      AND is_nullable = 'NO'
                    """,
                    Integer.class
            );
            if (notNullCount != null && notNullCount > 0) {
                jdbcTemplate.execute("ALTER TABLE notifications ALTER COLUMN recipient_id DROP NOT NULL");
                log.info("Đã gỡ ràng buộc NOT NULL cho cột legacy notifications.recipient_id.");
            }
        } catch (Exception ex) {
            log.warn("Không thể kiểm tra/cập nhật cột legacy notifications.recipient_id: {}", ex.getMessage());
        }
    }
}
