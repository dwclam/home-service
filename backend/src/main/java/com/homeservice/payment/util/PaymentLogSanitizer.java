package com.homeservice.payment.util;

/**
 * Sanitizes untrusted gateway references before logging to prevent CRLF log injection
 * and unbounded log lines.
 */
public final class PaymentLogSanitizer {

    private static final int MAX_LOG_REF_LENGTH = 64;

    private PaymentLogSanitizer() {
    }

    public static String safeRef(String rawRef) {
        if (rawRef == null || rawRef.isBlank()) {
            return "<empty>";
        }
        String cleaned = rawRef.replaceAll("[^A-Za-z0-9._-]", "");
        if (cleaned.isEmpty()) {
            return "<invalid>";
        }
        return cleaned.length() > MAX_LOG_REF_LENGTH
                ? cleaned.substring(0, MAX_LOG_REF_LENGTH)
                : cleaned;
    }
}
