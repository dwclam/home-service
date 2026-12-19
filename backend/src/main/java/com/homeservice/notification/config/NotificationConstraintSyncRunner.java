package com.homeservice.notification.config;

import com.homeservice.notification.enums.NotificationType;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.Statement;
import java.util.Arrays;
import java.util.Locale;
import java.util.stream.Collectors;

/**
 * Đồng bộ lại CHECK constraint {@code notifications_type_check} trên PostgreSQL khi khởi động.
 * Hibernate {@code ddl-auto: update} tạo constraint cố định khi khởi tạo bảng lần đầu nhưng không tự cập nhật
 * khi enum {@link NotificationType} bổ sung giá trị mới (như {@code DEPOSIT_PAID}, {@code BOOKING_EXPIRED}, {@code REVIEW_RECEIVED}),
 * dẫn đến rollback transaction khi ghi thông báo hết hạn đơn.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class NotificationConstraintSyncRunner implements ApplicationRunner {

    private final DataSource dataSource;

    @Override
    public void run(ApplicationArguments args) {
        try (Connection connection = dataSource.getConnection()) {
            String productName = connection.getMetaData().getDatabaseProductName();
            if (productName == null || !productName.toLowerCase(Locale.ROOT).contains("postgresql")) {
                return;
            }

            String allowedValues = Arrays.stream(NotificationType.values())
                    .map(type -> "'" + type.name() + "'")
                    .collect(Collectors.joining(", "));

            try (Statement statement = connection.createStatement()) {
                statement.execute("ALTER TABLE IF EXISTS notifications DROP CONSTRAINT IF EXISTS notifications_type_check");
                statement.execute("ALTER TABLE IF EXISTS notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (" + allowedValues + "))");
            }
        } catch (Exception ex) {
            log.warn("Không thể đồng bộ constraint notifications_type_check khi khởi động: {}", ex.getMessage());
        }
    }
}
