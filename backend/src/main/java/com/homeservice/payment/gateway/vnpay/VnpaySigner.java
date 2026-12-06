package com.homeservice.payment.gateway.vnpay;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;

/**
 * VNPay v2.1.0 cryptographic signer and verifier using HMAC-SHA512 with constant-time comparisons.
 * <ul>
 *     <li>PAY / IPN / Return URL: ASCII-sorted {@code key=urlEncodedValue} joined by {@code &}
 *         (excluding {@code vnp_SecureHash}, {@code vnp_SecureHashType}, and blank/null entries).</li>
 *     <li>QueryDR Request: positional pipe-delimited string of the 9 official request fields.</li>
 *     <li>QueryDR Response: positional pipe-delimited string of the official response fields.</li>
 * </ul>
 */
public final class VnpaySigner {

    private static final String HMAC_SHA512 = "HmacSHA512";

    private VnpaySigner() {
    }

    public static String hmacSha512Hex(String secretKey, String data) {
        if (secretKey == null || secretKey.isEmpty()) {
            throw new IllegalArgumentException("VNPay hash secret không được để trống.");
        }
        if (data == null) {
            throw new IllegalArgumentException("Dữ liệu ký VNPay không được null.");
        }
        try {
            Mac mac = Mac.getInstance(HMAC_SHA512);
            SecretKeySpec keySpec = new SecretKeySpec(secretKey.getBytes(StandardCharsets.UTF_8), HMAC_SHA512);
            mac.init(keySpec);
            byte[] rawHmac = mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(rawHmac);
        } catch (NoSuchAlgorithmException | InvalidKeyException ex) {
            throw new IllegalStateException("Không thể tính chữ ký HMAC-SHA512 cho VNPay.", ex);
        }
    }

    /**
     * Builds the canonical sorted URL-encoded query string used for both PAY URL generation
     * and PAY/IPN signature verification (excluding {@code vnp_SecureHash} and {@code vnp_SecureHashType}).
     */
    public static String buildSortedEncodedQuery(Map<String, String> params) {
        if (params == null || params.isEmpty()) {
            return "";
        }
        Map<String, String> sorted = new TreeMap<>();
        for (Map.Entry<String, String> entry : params.entrySet()) {
            String key = entry.getKey();
            String value = entry.getValue();
            if (key == null || key.isBlank() || value == null || value.isEmpty()) {
                continue;
            }
            if ("vnp_SecureHash".equalsIgnoreCase(key) || "vnp_SecureHashType".equalsIgnoreCase(key)) {
                continue;
            }
            sorted.put(key, value);
        }

        StringBuilder sb = new StringBuilder();
        boolean first = true;
        for (Map.Entry<String, String> entry : sorted.entrySet()) {
            if (!first) {
                sb.append('&');
            }
            first = false;
            sb.append(urlEncode(entry.getKey()))
                    .append('=')
                    .append(urlEncode(entry.getValue()));
        }
        return sb.toString();
    }

    public static String signPayParams(Map<String, String> params, String secretKey) {
        String hashData = buildSortedEncodedQuery(params);
        return hmacSha512Hex(secretKey, hashData);
    }

    public static boolean verifyPayParams(Map<String, String> params, String secretKey) {
        if (params == null || params.isEmpty() || secretKey == null || secretKey.isEmpty()) {
            return false;
        }
        String receivedHash = params.get("vnp_SecureHash");
        if (receivedHash == null || receivedHash.isBlank()) {
            return false;
        }
        String expectedHash = signPayParams(params, secretKey);
        return constantTimeHexEquals(expectedHash, receivedHash);
    }

    /**
     * Official VNPay v2.1.0 QueryDR request hash string:
     * {@code vnp_RequestId|vnp_Version|vnp_Command|vnp_TmnCode|vnp_TxnRef|vnp_TransactionDate|vnp_CreateDate|vnp_IpAddr|vnp_OrderInfo}.
     */
    public static String buildQueryDrRequestHashData(
            String requestId,
            String version,
            String command,
            String tmnCode,
            String txnRef,
            String transactionDate,
            String createDate,
            String ipAddr,
            String orderInfo
    ) {
        return String.join("|",
                nullToEmpty(requestId),
                nullToEmpty(version),
                nullToEmpty(command),
                nullToEmpty(tmnCode),
                nullToEmpty(txnRef),
                nullToEmpty(transactionDate),
                nullToEmpty(createDate),
                nullToEmpty(ipAddr),
                nullToEmpty(orderInfo)
        );
    }

    public static String signQueryDrRequest(
            String requestId,
            String version,
            String command,
            String tmnCode,
            String txnRef,
            String transactionDate,
            String createDate,
            String ipAddr,
            String orderInfo,
            String secretKey
    ) {
        String data = buildQueryDrRequestHashData(
                requestId, version, command, tmnCode, txnRef, transactionDate, createDate, ipAddr, orderInfo
        );
        return hmacSha512Hex(secretKey, data);
    }

    /**
     * Verifies VNPay v2.1.0 QueryDR response {@code vnp_SecureHash}.
     * Supports the official 15-field positional pipe format:
     * {@code vnp_ResponseId|vnp_Command|vnp_ResponseCode|vnp_Message|vnp_TmnCode|vnp_TxnRef|vnp_Amount|vnp_BankCode|vnp_PayDate|vnp_TransactionNo|vnp_TransactionType|vnp_TransactionStatus|vnp_OrderInfo|vnp_PromotionCode|vnp_PromotionAmount}.
     * When both optional promotion fields are absent/blank in the response, also accepts the 13-field
     * positional pipe format ending at {@code vnp_OrderInfo} (used by some VNPay sandbox builds).
     */
    public static boolean verifyQueryDrResponse(Map<String, String> responseFields, String secretKey) {
        if (responseFields == null || responseFields.isEmpty() || secretKey == null || secretKey.isEmpty()) {
            return false;
        }
        String receivedHash = responseFields.get("vnp_SecureHash");
        if (receivedHash == null || receivedHash.isBlank()) {
            return false;
        }

        String core13 = String.join("|",
                nullToEmpty(responseFields.get("vnp_ResponseId")),
                nullToEmpty(responseFields.get("vnp_Command")),
                nullToEmpty(responseFields.get("vnp_ResponseCode")),
                nullToEmpty(responseFields.get("vnp_Message")),
                nullToEmpty(responseFields.get("vnp_TmnCode")),
                nullToEmpty(responseFields.get("vnp_TxnRef")),
                nullToEmpty(responseFields.get("vnp_Amount")),
                nullToEmpty(responseFields.get("vnp_BankCode")),
                nullToEmpty(responseFields.get("vnp_PayDate")),
                nullToEmpty(responseFields.get("vnp_TransactionNo")),
                nullToEmpty(responseFields.get("vnp_TransactionType")),
                nullToEmpty(responseFields.get("vnp_TransactionStatus")),
                nullToEmpty(responseFields.get("vnp_OrderInfo"))
        );

        String promoCode = nullToEmpty(responseFields.get("vnp_PromotionCode"));
        String promoAmount = nullToEmpty(responseFields.get("vnp_PromotionAmount"));
        String full15 = core13 + "|" + promoCode + "|" + promoAmount;

        if (constantTimeHexEquals(hmacSha512Hex(secretKey, full15), receivedHash)) {
            return true;
        }
        if (promoCode.isEmpty() && promoAmount.isEmpty()) {
            return constantTimeHexEquals(hmacSha512Hex(secretKey, core13), receivedHash);
        }
        return false;
    }

    public static String signQueryDrResponse15(Map<String, String> responseFields, String secretKey) {
        String data = String.join("|",
                nullToEmpty(responseFields.get("vnp_ResponseId")),
                nullToEmpty(responseFields.get("vnp_Command")),
                nullToEmpty(responseFields.get("vnp_ResponseCode")),
                nullToEmpty(responseFields.get("vnp_Message")),
                nullToEmpty(responseFields.get("vnp_TmnCode")),
                nullToEmpty(responseFields.get("vnp_TxnRef")),
                nullToEmpty(responseFields.get("vnp_Amount")),
                nullToEmpty(responseFields.get("vnp_BankCode")),
                nullToEmpty(responseFields.get("vnp_PayDate")),
                nullToEmpty(responseFields.get("vnp_TransactionNo")),
                nullToEmpty(responseFields.get("vnp_TransactionType")),
                nullToEmpty(responseFields.get("vnp_TransactionStatus")),
                nullToEmpty(responseFields.get("vnp_OrderInfo")),
                nullToEmpty(responseFields.get("vnp_PromotionCode")),
                nullToEmpty(responseFields.get("vnp_PromotionAmount"))
        );
        return hmacSha512Hex(secretKey, data);
    }

    private static boolean constantTimeHexEquals(String expectedHex, String actualHex) {
        byte[] expectedBytes = expectedHex.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8);
        byte[] actualBytes = actualHex.trim().toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(expectedBytes, actualBytes);
    }

    private static String urlEncode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }

    private static String nullToEmpty(String value) {
        return value == null ? "" : value;
    }
}
