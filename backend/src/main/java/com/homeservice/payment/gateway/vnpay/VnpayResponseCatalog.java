package com.homeservice.payment.gateway.vnpay;

import com.homeservice.payment.gateway.GatewayOutcome;

import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Official VNPay v2.1.0 response code and transaction status catalog used to produce clear,
 * user-facing Vietnamese {@code failure_reason} messages while preserving raw {@code (rc, ts)} codes
 * for operational traceability.
 */
public final class VnpayResponseCatalog {

    static final Pattern SAFE_GATEWAY_CODE = Pattern.compile("[A-Za-z0-9]{1,8}");
    private static final String CODE_OR_MISSING = "(" + SAFE_GATEWAY_CODE.pattern() + "|-)";
    private static final Pattern REASON_CODES = Pattern.compile("\\(rc=" + CODE_OR_MISSING + ", ts=" + CODE_OR_MISSING + "\\)");
    private static final List<String> SOURCES = List.of(VnpayGatewayAdapter.SOURCE_IPN, VnpayGatewayAdapter.SOURCE_QUERYDR);

    private static final Map<String, String> IPN_FAILURE_MESSAGES = Map.ofEntries(
            Map.entry("09", "Thẻ/Tài khoản của khách hàng chưa đăng ký dịch vụ InternetBanking tại ngân hàng"),
            Map.entry("10", "Khách hàng xác thực thông tin thẻ/tài khoản không đúng quá 3 lần"),
            Map.entry("11", "Đã hết hạn chờ thanh toán tại cổng VNPay"),
            Map.entry("12", "Thẻ/Tài khoản của khách hàng đang bị khóa"),
            Map.entry("13", "Khách hàng nhập sai mật khẩu xác thực giao dịch (OTP)"),
            Map.entry("24", "Khách hàng đã hủy giao dịch thanh toán"),
            Map.entry("51", "Tài khoản không đủ số dư để thực hiện giao dịch"),
            Map.entry("65", "Tài khoản đã vượt quá hạn mức giao dịch trong ngày"),
            Map.entry("75", "Ngân hàng thanh toán đang bảo trì"),
            Map.entry("79", "Khách hàng nhập sai mật khẩu thanh toán quá số lần quy định"),
            Map.entry("99", "Ngân hàng hoặc cổng VNPay từ chối giao dịch (thẻ hết hạn, không hợp lệ hoặc lỗi hệ thống ngân hàng)")
    );

    private static final Map<String, String> UNKNOWN_TRANSACTION_STATUS_MESSAGES = Map.of(
            "04", "Giao dịch đảo (khách đã bị trừ tiền tại ngân hàng nhưng giao dịch chưa thành công tại VNPay), cần giữ trạng thái UNKNOWN để đối soát",
            "05", "VNPay đang xử lý hoàn tiền cho giao dịch, cần giữ trạng thái UNKNOWN để đối soát",
            "06", "VNPay đã gửi yêu cầu hoàn tiền sang ngân hàng, cần giữ trạng thái UNKNOWN để đối soát",
            "07", "Giao dịch bị nghi ngờ gian lận, cần giữ trạng thái UNKNOWN để đối soát",
            "09", "Yêu cầu hoàn trả giao dịch bị từ chối, cần giữ trạng thái UNKNOWN để đối soát"
    );

    private VnpayResponseCatalog() {
    }

    /**
     * Builds a user-friendly Vietnamese failure or expiry reason for a terminal non-paid VNPay outcome
     * ({@link GatewayOutcome#FAILED} or {@link GatewayOutcome#EXPIRED}).
     */
    public static String describeFailureReason(
            String source,
            GatewayOutcome outcome,
            String responseCode,
            String transactionStatus
    ) {
        String rc = normalizeCode(responseCode);
        String ts = normalizeCode(transactionStatus);
        String suffix = " (rc=" + rc + ", ts=" + ts + ").";

        if (VnpayGatewayAdapter.SOURCE_QUERYDR.equalsIgnoreCase(source)) {
            if ("00".equals(responseCode) && "02".equals(transactionStatus)) {
                return "Cổng VNPay xác nhận giao dịch thanh toán không thành công hoặc bị ngân hàng từ chối" + suffix;
            }
            if (outcome == GatewayOutcome.EXPIRED) {
                return "Cổng VNPay xác nhận lượt thanh toán đã hết hạn" + suffix;
            }
            return "Cổng VNPay xác nhận giao dịch không thành công" + suffix;
        }

        String specific = responseCode != null ? IPN_FAILURE_MESSAGES.get(responseCode.trim()) : null;
        if (specific != null) {
            return specific + suffix;
        }
        if (outcome == GatewayOutcome.EXPIRED) {
            return "Cổng VNPay xác nhận giao dịch hết hạn" + suffix;
        }
        return "Cổng VNPay xác nhận giao dịch không thành công" + suffix;
    }

    /**
     * Builds a clear Vietnamese audit reason for an inconclusive ({@link GatewayOutcome#UNKNOWN})
     * VNPay outcome. Always preserves the {@code UNKNOWN} marker and raw {@code (rc, ts)} codes.
     */
    public static String describeUnknownReason(
            String source,
            String responseCode,
            String transactionStatus
    ) {
        String rc = normalizeCode(responseCode);
        String ts = normalizeCode(transactionStatus);
        String suffix = " (rc=" + rc + ", ts=" + ts + ").";

        if (!VnpayGatewayAdapter.SOURCE_QUERYDR.equalsIgnoreCase(source) && "07".equals(responseCode)) {
            return "Trừ tiền thành công nhưng giao dịch bị nghi ngờ gian lận, cần giữ trạng thái UNKNOWN để đối soát" + suffix;
        }

        String statusMessage = transactionStatus != null
                ? UNKNOWN_TRANSACTION_STATUS_MESSAGES.get(transactionStatus.trim())
                : null;
        if (statusMessage != null) {
            return statusMessage + suffix;
        }

        return "Kết quả từ cổng VNPay chưa kết luận (rc=" + rc + ", ts=" + ts + "), cần giữ trạng thái UNKNOWN để đối soát.";
    }

    /** The legacy column holds both operator notes and public catalog messages. Return only exact catalog entries. */
    public static String publicReason(String stored, GatewayOutcome outcome, String fallback) {
        if (stored == null) {
            return fallback;
        }
        Matcher codes = REASON_CODES.matcher(stored);
        if (codes.find()) {
            for (String source : SOURCES) {
                String message = outcome == GatewayOutcome.UNKNOWN
                        ? describeUnknownReason(source, codes.group(1), codes.group(2))
                        : describeFailureReason(source, outcome, codes.group(1), codes.group(2));
                if (message.equals(stored)) {
                    return message;
                }
            }
        }
        return fallback;
    }

    private static String normalizeCode(String raw) {
        if (raw == null || raw.isBlank()) {
            return "-";
        }
        return raw.trim();
    }
}
