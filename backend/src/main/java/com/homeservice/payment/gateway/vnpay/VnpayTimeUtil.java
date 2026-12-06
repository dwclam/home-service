package com.homeservice.payment.gateway.vnpay;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.time.temporal.ChronoUnit;

/**
 * Timestamp conversion between UTC {@link Instant} and VNPay's GMT+7 {@code yyyyMMddHHmmss} format.
 * <p>
 * Truncates timestamps to whole seconds ({@link #truncateToSeconds(Instant)}) before persistence
 * and signing so PostgreSQL {@code TIMESTAMPTZ} microsecond rounding cannot shift {@code vnp_CreateDate}
 * vs {@code vnp_TransactionDate} by +1 second.
 */
public final class VnpayTimeUtil {

    public static final ZoneId VNPAY_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter STRICT_FORMAT = DateTimeFormatter
            .ofPattern("uuuuMMddHHmmss")
            .withResolverStyle(ResolverStyle.STRICT);

    private VnpayTimeUtil() {
    }

    /**
     * Truncates an {@link Instant} down to whole seconds (drops sub-second nanos/micros).
     */
    public static Instant truncateToSeconds(Instant instant) {
        if (instant == null) {
            throw new IllegalArgumentException("Thời điểm cắt về giây chẵn không được null.");
        }
        return instant.truncatedTo(ChronoUnit.SECONDS);
    }

    public static String formatTimestamp(Instant instant) {
        if (instant == null) {
            throw new IllegalArgumentException("Thời điểm chuyển sang định dạng VNPay không được null.");
        }
        return STRICT_FORMAT.format(truncateToSeconds(instant).atZone(VNPAY_ZONE));
    }

    public static Instant parseTimestamp(String rawTimestamp) {
        if (rawTimestamp == null || rawTimestamp.isBlank()) {
            return null;
        }
        String trimmed = rawTimestamp.trim();
        try {
            LocalDateTime localDateTime = LocalDateTime.parse(trimmed, STRICT_FORMAT);
            return localDateTime.atZone(VNPAY_ZONE).toInstant();
        } catch (DateTimeParseException ex) {
            throw new IllegalArgumentException("Định dạng thời gian VNPay không hợp lệ (kỳ vọng yyyyMMddHHmmss GMT+7): " + trimmed, ex);
        }
    }
}
