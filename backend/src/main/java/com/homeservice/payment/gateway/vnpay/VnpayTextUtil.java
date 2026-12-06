package com.homeservice.payment.gateway.vnpay;

import java.text.Normalizer;
import java.util.regex.Pattern;

/**
 * Normalizes order descriptions and client IP addresses to safe ASCII values accepted by VNPay.
 */
public final class VnpayTextUtil {

    private static final int MAX_ORDER_INFO_LENGTH = 255;
    private static final Pattern COMBINING_MARKS = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");
    private static final Pattern DISALLOWED_CHARS = Pattern.compile("[^A-Za-z0-9 _.-]");
    private static final Pattern MULTI_SPACE = Pattern.compile("\\s+");
    private static final Pattern IPV4 = Pattern.compile(
            "^((25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)$"
    );

    private VnpayTextUtil() {
    }

    /**
     * Converts Vietnamese / Unicode text into clean ASCII safe for {@code vnp_OrderInfo}.
     */
    public static String sanitizeOrderInfo(String raw) {
        if (raw == null || raw.isBlank()) {
            return "Thanh toan don dich vu Nestify";
        }
        String replaced = raw.replace('đ', 'd').replace('Đ', 'D');
        String decomposed = Normalizer.normalize(replaced, Normalizer.Form.NFD);
        String withoutDiacritics = COMBINING_MARKS.matcher(decomposed).replaceAll("");
        String cleaned = DISALLOWED_CHARS.matcher(withoutDiacritics).replaceAll(" ");
        String collapsed = MULTI_SPACE.matcher(cleaned).replaceAll(" ").trim();
        if (collapsed.isEmpty()) {
            return "Thanh toan don dich vu Nestify";
        }
        if (collapsed.length() > MAX_ORDER_INFO_LENGTH) {
            return collapsed.substring(0, MAX_ORDER_INFO_LENGTH).trim();
        }
        return collapsed;
    }

    /**
     * Normalizes client/server IP address into a valid IPv4 string required by VNPay {@code vnp_IpAddr}.
     */
    public static String normalizeIpAddress(String rawIp) {
        if (rawIp == null || rawIp.isBlank()) {
            return "127.0.0.1";
        }
        String first = rawIp.split(",")[0].trim();
        if ("::1".equals(first) || "0:0:0:0:0:0:0:1".equals(first) || "[::1]".equals(first)) {
            return "127.0.0.1";
        }
        if (IPV4.matcher(first).matches()) {
            return first;
        }
        return "127.0.0.1";
    }
}
