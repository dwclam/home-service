package com.homeservice.payment.util;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;

/**
 * Deterministic key builder and gateway identifier normalizer for {@code gateway_events}.
 * <p>
 * Ensures:
 * <ul>
 *     <li>Invalid gateway transaction IDs (blank or VNPay placeholder {@code "0"}) normalize to {@code null}.</li>
 *     <li>{@code event_key} distinguishes changing outcomes for the same {@code merchant_reference}
 *         (different responseCode, transactionStatus, externalTransactionId, amountVnd, gatewayPayDate, or source),
 *         while staying strictly identical across identical retries.</li>
 *     <li>Result always fits within {@code gateway_events.event_key VARCHAR(200)}.</li>
 * </ul>
 */
public final class GatewayEventKeyBuilder {

    public static final int MAX_EVENT_KEY_LENGTH = 200;
    private static final String NONE = "NONE";

    private GatewayEventKeyBuilder() {
    }

    /**
     * Normalizes an external gateway transaction ID.
     * VNPay returns {@code "0"} (or blank) when no real gateway transaction was issued (e.g. cancelled/failed attempts);
     * storing {@code null} avoids false collisions on partial unique index {@code (processor, external_transaction_id)}.
     */
    public static String normalizeExternalTransactionId(String rawExternalId) {
        if (rawExternalId == null) {
            return null;
        }
        String trimmed = rawExternalId.trim();
        if (trimmed.isEmpty() || "0".equals(trimmed)) {
            return null;
        }
        return trimmed;
    }

    /**
     * Builds a deterministic, collision-safe {@code event_key} for a verified payment gateway event.
     *
     * @param source              Event channel, e.g. {@code "IPN"} or {@code "QUERYDR"} (required)
     * @param merchantReference   Nestify merchant reference ({@code vnp_TxnRef}) (may be null/blank for unmatched events)
     * @param externalTxId        Gateway transaction number ({@code vnp_TransactionNo}) (normalized via {@link #normalizeExternalTransactionId})
     * @param responseCode        Gateway response code ({@code vnp_ResponseCode})
     * @param transactionStatus   Gateway transaction status ({@code vnp_TransactionStatus})
     * @param amountVnd           Verified amount in integer VND (already converted from gateway minor units)
     * @param gatewayPayDateRaw   Raw gateway payment timestamp string ({@code vnp_PayDate})
     */
    public static String buildPaymentEventKey(
            String source,
            String merchantReference,
            String externalTxId,
            String responseCode,
            String transactionStatus,
            Long amountVnd,
            String gatewayPayDateRaw
    ) {
        if (source == null || source.isBlank()) {
            throw new IllegalArgumentException("Nguồn sự kiện cổng thanh toán (source) không được để trống.");
        }

        String normalizedSource = sanitizeSegment(source.trim().toUpperCase(Locale.ROOT));
        String normalizedRef = sanitizeOptionalSegment(merchantReference);
        String normalizedExt = sanitizeOptionalSegment(normalizeExternalTransactionId(externalTxId));
        String normalizedRc = sanitizeOptionalSegment(responseCode != null ? responseCode.trim().toUpperCase(Locale.ROOT) : null);
        String normalizedTs = sanitizeOptionalSegment(transactionStatus != null ? transactionStatus.trim().toUpperCase(Locale.ROOT) : null);
        String normalizedAmt = amountVnd != null ? Long.toString(amountVnd) : NONE;
        String normalizedPayDate = sanitizeOptionalSegment(gatewayPayDateRaw);

        String canonical = "src=" + normalizedSource
                + "|ref=" + normalizedRef
                + "|ext=" + normalizedExt
                + "|rc=" + normalizedRc
                + "|ts=" + normalizedTs
                + "|amt=" + normalizedAmt
                + "|pay=" + normalizedPayDate;

        if (canonical.length() <= MAX_EVENT_KEY_LENGTH) {
            return canonical;
        }

        String digest = sha256Hex(canonical);
        String suffix = "|sha256=" + digest;
        int prefixMax = MAX_EVENT_KEY_LENGTH - suffix.length();
        return canonical.substring(0, prefixMax) + suffix;
    }

    private static String sanitizeOptionalSegment(String raw) {
        if (raw == null || raw.isBlank()) {
            return NONE;
        }
        return sanitizeSegment(raw.trim());
    }

    private static String sanitizeSegment(String value) {
        return value.replace('|', '_').replace('\r', '_').replace('\n', '_');
    }

    private static String sha256Hex(String input) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable in JVM", ex);
        }
    }
}
