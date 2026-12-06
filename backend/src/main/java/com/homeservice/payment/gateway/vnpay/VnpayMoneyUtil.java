package com.homeservice.payment.gateway.vnpay;

import java.util.regex.Pattern;

/**
 * Exact integer VND <-> VNPay minor-unit (amount * 100) converter with overflow and fractional checks.
 */
public final class VnpayMoneyUtil {

    private static final long VNPAY_MULTIPLIER = 100L;
    private static final Pattern UNSIGNED_DIGITS = Pattern.compile("^[0-9]+$");

    private VnpayMoneyUtil() {
    }

    /**
     * Converts integer VND (> 0) to VNPay protocol string ({@code vnp_Amount = amountVnd * 100}).
     * Rejects non-positive values and {@code long} multiplication overflow.
     */
    public static String toVnpayAmount(long amountVnd) {
        if (amountVnd <= 0) {
            throw new IllegalArgumentException("Số tiền VND phải lớn hơn 0.");
        }
        try {
            long scaled = Math.multiplyExact(amountVnd, VNPAY_MULTIPLIER);
            return Long.toString(scaled);
        } catch (ArithmeticException ex) {
            throw new IllegalArgumentException("Số tiền VND vượt giới hạn chuyển đổi đơn vị VNPay (x100).", ex);
        }
    }

    /**
     * Parses VNPay protocol {@code vnp_Amount} back to exact integer VND.
     * Rejects null, blank, non-numeric, negative, zero, overflow, or non-multiples of 100 (fractional VND).
     */
    public static long fromVnpayAmount(String rawVnpayAmount) {
        if (rawVnpayAmount == null || rawVnpayAmount.isBlank()) {
            throw new IllegalArgumentException("Thiếu giá trị vnp_Amount từ VNPay.");
        }
        String trimmed = rawVnpayAmount.trim();
        if (!UNSIGNED_DIGITS.matcher(trimmed).matches()) {
            throw new IllegalArgumentException("Định dạng vnp_Amount không hợp lệ (chỉ chấp nhận số nguyên dương).");
        }
        final long raw;
        try {
            raw = Long.parseLong(trimmed);
        } catch (NumberFormatException ex) {
            throw new IllegalArgumentException("Giá trị vnp_Amount vượt giới hạn số nguyên 64-bit.", ex);
        }
        if (raw <= 0) {
            throw new IllegalArgumentException("Giá trị vnp_Amount phải lớn hơn 0.");
        }
        if (raw % VNPAY_MULTIPLIER != 0) {
            throw new IllegalArgumentException("Giá trị vnp_Amount không chia hết cho 100 (lẻ đơn vị VND).");
        }
        return raw / VNPAY_MULTIPLIER;
    }
}
