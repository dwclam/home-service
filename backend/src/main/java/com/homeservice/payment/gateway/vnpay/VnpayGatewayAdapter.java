package com.homeservice.payment.gateway.vnpay;

import com.homeservice.payment.config.PaymentProperties;
import com.homeservice.payment.exception.PaymentException;
import com.homeservice.payment.gateway.GatewayNotificationResult;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.gateway.GatewayOutcome;
import com.homeservice.payment.gateway.GatewayPaymentUrlRequest;
import com.homeservice.payment.gateway.GatewayPaymentUrlResult;
import com.homeservice.payment.gateway.GatewayQueryRequest;
import com.homeservice.payment.gateway.GatewayVerificationFailure;
import com.homeservice.payment.gateway.PaymentGateway;
import com.homeservice.payment.util.GatewayEventKeyBuilder;
import com.homeservice.payment.util.GatewayPayloadSanitizer;
import com.homeservice.payment.util.PaymentLogSanitizer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.util.UriComponentsBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * VNPay v2.1.0 gateway adapter supporting PAY URL creation, IPN verification, QueryDR status checks,
 * and safe redirect URL construction back to the configured frontend result page.
 */
@Component
public class VnpayGatewayAdapter implements PaymentGateway {

    public static final String PROCESSOR = "VNPAY";
    public static final String SOURCE_IPN = "IPN";
    public static final String SOURCE_QUERYDR = "QUERYDR";

    private static final String COMMAND_PAY = "pay";
    private static final String COMMAND_QUERYDR = "querydr";
    private static final String CURRENCY_VND = "VND";
    private static final Pattern SAFE_MERCHANT_REF_REDIRECT = Pattern.compile("^[A-Za-z0-9._-]{1,100}$");
    private static final Pattern SAFE_RETURN_STATUS_HINT = Pattern.compile("^[A-Za-z0-9_.-]{1,40}$");

    /**
     * VNPay IPN response codes that confirm a terminal non-paid failure (customer was NOT charged).
     * Code "07" (suspected fraud, bank debited) and "04" (reversal) are deliberately EXCLUDED so they stay UNKNOWN.
     */
    private static final Set<String> TERMINAL_FAILURE_RESPONSE_CODES = Set.of(
            "09", // Card/account not registered for InternetBanking
            "10", // Failed card/account authentication > 3 times
            "12", // Card/account locked
            "13", // Invalid OTP
            "24", // Customer cancelled transaction
            "51", // Insufficient balance
            "65", // Exceeded daily transaction limit
            "75", // Payment bank under maintenance
            "79"  // Exceeded wrong payment password limit
    );

    private static final Logger log = LoggerFactory.getLogger(VnpayGatewayAdapter.class);

    private final PaymentProperties properties;
    private final RestClient restClient;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    public VnpayGatewayAdapter(
            PaymentProperties properties,
            @Qualifier("vnpayRestClient") RestClient restClient,
            ObjectMapper objectMapper,
            Clock clock
    ) {
        this.properties = properties;
        this.restClient = restClient;
        this.objectMapper = objectMapper;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Override
    public String processor() {
        return PROCESSOR;
    }

    @Override
    public String toCustomerFailureMessage(PaymentStatus status, String storedReason) {
        if (status == null) {
            return null;
        }
        return switch (status) {
            case FAILED -> VnpayResponseCatalog.publicReason(storedReason, GatewayOutcome.FAILED,
                    "Giao dịch thanh toán không thành công.");
            case EXPIRED -> VnpayResponseCatalog.publicReason(storedReason, GatewayOutcome.EXPIRED,
                    "Giao dịch thanh toán đã hết hạn.");
            case UNKNOWN -> VnpayResponseCatalog.publicReason(storedReason, GatewayOutcome.UNKNOWN,
                    "Giao dịch đang chờ đối soát.");
            default -> null;
        };
    }

    @Override
    public String environment() {
        return properties.getVnpay().getNormalizedEnvironment();
    }

    @Override
    public boolean isEnabled() {
        return properties.isEnabled();
    }

    @Override
    public GatewayPaymentUrlResult createPaymentUrl(GatewayPaymentUrlRequest request) {
        requireEnabled();
        if (request == null) {
            throw new IllegalArgumentException("Yêu cầu tạo URL thanh toán VNPay không được null.");
        }
        if (request.merchantReference() == null || request.merchantReference().isBlank()) {
            throw new IllegalArgumentException("merchantReference không được để trống.");
        }
        if (request.createdAt() == null || request.expiresAt() == null) {
            throw new IllegalArgumentException("Thời điểm tạo và hết hạn lượt thanh toán không được null.");
        }
        Instant createdAt = VnpayTimeUtil.truncateToSeconds(request.createdAt());
        Instant expiresAt = VnpayTimeUtil.truncateToSeconds(request.expiresAt());
        if (!expiresAt.isAfter(createdAt)) {
            throw new IllegalArgumentException("Thời điểm hết hạn lượt thanh toán phải sau thời điểm tạo ít nhất 1 giây.");
        }

        PaymentProperties.Vnpay cfg = properties.getVnpay();
        Map<String, String> params = new LinkedHashMap<>();
        params.put("vnp_Version", cfg.getVersion().trim());
        params.put("vnp_Command", COMMAND_PAY);
        params.put("vnp_TmnCode", cfg.getTmnCode().trim());
        params.put("vnp_Amount", VnpayMoneyUtil.toVnpayAmount(request.amountVnd()));
        params.put("vnp_CurrCode", CURRENCY_VND);
        params.put("vnp_TxnRef", request.merchantReference().trim());
        params.put("vnp_OrderInfo", VnpayTextUtil.sanitizeOrderInfo(request.orderInfo()));
        params.put("vnp_OrderType", cfg.getOrderType() != null && !cfg.getOrderType().isBlank() ? cfg.getOrderType().trim() : "other");
        params.put("vnp_Locale", cfg.getLocale() != null && !cfg.getLocale().isBlank() ? cfg.getLocale().trim() : "vn");
        params.put("vnp_ReturnUrl", cfg.getReturnUrl().trim());
        params.put("vnp_IpAddr", VnpayTextUtil.normalizeIpAddress(request.clientIpAddress()));
        params.put("vnp_CreateDate", VnpayTimeUtil.formatTimestamp(createdAt));
        params.put("vnp_ExpireDate", VnpayTimeUtil.formatTimestamp(expiresAt));

        String sortedQuery = VnpaySigner.buildSortedEncodedQuery(params);
        String secureHash = VnpaySigner.hmacSha512Hex(cfg.getHashSecret().trim(), sortedQuery);
        String basePayUrl = cfg.getPayUrl().trim();
        String separator = basePayUrl.contains("?") ? "&" : "?";
        String fullUrl = basePayUrl + separator + sortedQuery + "&vnp_SecureHash=" + secureHash;

        return new GatewayPaymentUrlResult(fullUrl, PROCESSOR, environment(), expiresAt);
    }

    @Override
    public GatewayNotificationResult verifyIpnNotification(Map<String, String> rawParams) {
        requireEnabled();
        if (rawParams == null || rawParams.isEmpty()) {
            return GatewayNotificationResult.invalid(
                    PROCESSOR, SOURCE_IPN, GatewayVerificationFailure.INVALID_PAYLOAD, "IPN không có tham số."
            );
        }

        PaymentProperties.Vnpay cfg = properties.getVnpay();
        if (!VnpaySigner.verifyPayParams(rawParams, cfg.getHashSecret().trim())) {
            log.warn("VNPay IPN rejected due to invalid signature (txnRef={})", PaymentLogSanitizer.safeRef(rawParams.get("vnp_TxnRef")));
            return GatewayNotificationResult.invalid(
                    PROCESSOR, SOURCE_IPN, GatewayVerificationFailure.INVALID_SIGNATURE, "Chữ ký vnp_SecureHash không hợp lệ."
            );
        }

        String receivedTmnCode = trimToNull(rawParams.get("vnp_TmnCode"));
        if (!constantTimeEquals(cfg.getTmnCode().trim(), receivedTmnCode)) {
            log.warn("VNPay IPN rejected due to merchant mismatch (txnRef={})", PaymentLogSanitizer.safeRef(rawParams.get("vnp_TxnRef")));
            return GatewayNotificationResult.invalid(
                    PROCESSOR, SOURCE_IPN, GatewayVerificationFailure.MERCHANT_MISMATCH, "vnp_TmnCode không khớp cấu hình merchant."
            );
        }

        String merchantReference = trimToNull(rawParams.get("vnp_TxnRef"));
        if (merchantReference == null) {
            return GatewayNotificationResult.invalid(
                    PROCESSOR, SOURCE_IPN, GatewayVerificationFailure.INVALID_PAYLOAD, "Thiếu vnp_TxnRef trong IPN."
            );
        }

        final long amountVnd;
        try {
            amountVnd = VnpayMoneyUtil.fromVnpayAmount(rawParams.get("vnp_Amount"));
        } catch (IllegalArgumentException ex) {
            return GatewayNotificationResult.invalid(
                    PROCESSOR, SOURCE_IPN, GatewayVerificationFailure.INVALID_AMOUNT, ex.getMessage()
            );
        }

        String payDateRaw = trimToNull(rawParams.get("vnp_PayDate"));
        final Instant gatewayPaidAt;
        try {
            gatewayPaidAt = parseOptionalTimestamp(payDateRaw);
        } catch (IllegalArgumentException ex) {
            return GatewayNotificationResult.invalid(
                    PROCESSOR, SOURCE_IPN, GatewayVerificationFailure.INVALID_PAYLOAD, ex.getMessage()
            );
        }

        String responseCode = trimToNull(rawParams.get("vnp_ResponseCode"));
        String transactionStatus = trimToNull(rawParams.get("vnp_TransactionStatus"));
        String externalTxId = GatewayEventKeyBuilder.normalizeExternalTransactionId(rawParams.get("vnp_TransactionNo"));
        String bankCode = trimToNull(rawParams.get("vnp_BankCode"));
        String cardType = trimToNull(rawParams.get("vnp_CardType"));

        GatewayOutcome outcome = mapIpnOutcome(responseCode, transactionStatus);
        String eventKey = GatewayEventKeyBuilder.buildPaymentEventKey(
                SOURCE_IPN, merchantReference, externalTxId, responseCode, transactionStatus, amountVnd, payDateRaw
        );
        String sanitizedJson = GatewayPayloadSanitizer.sanitizeToJson(rawParams, objectMapper);

        return new GatewayNotificationResult(
                true,
                GatewayVerificationFailure.NONE,
                null,
                PROCESSOR,
                SOURCE_IPN,
                merchantReference,
                externalTxId,
                amountVnd,
                responseCode,
                transactionStatus,
                bankCode,
                cardType,
                gatewayPaidAt,
                payDateRaw,
                outcome,
                eventKey,
                sanitizedJson
        );
    }

    @Override
    public boolean verifyReturnParameters(Map<String, String> rawParams) {
        if (!properties.isEnabled() || rawParams == null || rawParams.isEmpty()) {
            return false;
        }
        PaymentProperties.Vnpay cfg = properties.getVnpay();
        if (!VnpaySigner.verifyPayParams(rawParams, cfg.getHashSecret().trim())) {
            log.warn("VNPay Return URL has invalid or missing signature (txnRef={})",
                    PaymentLogSanitizer.safeRef(rawParams.get("vnp_TxnRef")));
            return false;
        }
        String receivedTmnCode = trimToNull(rawParams.get("vnp_TmnCode"));
        if (!constantTimeEquals(cfg.getTmnCode().trim(), receivedTmnCode)) {
            log.warn("VNPay Return URL has mismatched TMN code (txnRef={})",
                    PaymentLogSanitizer.safeRef(rawParams.get("vnp_TxnRef")));
            return false;
        }
        return trimToNull(rawParams.get("vnp_TxnRef")) != null;
    }

    @Override
    public GatewayNotificationResult queryTransaction(GatewayQueryRequest request) {
        requireEnabled();
        if (request == null || request.merchantReference() == null || request.merchantReference().isBlank()) {
            throw new IllegalArgumentException("merchantReference không được để trống khi truy vấn QueryDR.");
        }
        if (request.transactionCreatedAt() == null) {
            throw new IllegalArgumentException("transactionCreatedAt không được null khi truy vấn QueryDR.");
        }

        PaymentProperties.Vnpay cfg = properties.getVnpay();
        String requestId = request.requestId() != null && !request.requestId().isBlank()
                ? request.requestId().trim()
                : UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        String version = cfg.getVersion().trim();
        String tmnCode = cfg.getTmnCode().trim();
        String txnRef = request.merchantReference().trim();
        String transactionDate = VnpayTimeUtil.formatTimestamp(VnpayTimeUtil.truncateToSeconds(request.transactionCreatedAt()));
        String createDate = VnpayTimeUtil.formatTimestamp(VnpayTimeUtil.truncateToSeconds(clock.instant()));
        String ipAddr = VnpayTextUtil.normalizeIpAddress(request.ipAddress());
        String orderInfo = VnpayTextUtil.sanitizeOrderInfo(
                request.orderInfo() != null && !request.orderInfo().isBlank()
                        ? request.orderInfo()
                        : "Truy van giao dich " + txnRef
        );

        String secureHash = VnpaySigner.signQueryDrRequest(
                requestId, version, COMMAND_QUERYDR, tmnCode, txnRef,
                transactionDate, createDate, ipAddr, orderInfo, cfg.getHashSecret().trim()
        );

        Map<String, String> payload = new LinkedHashMap<>();
        payload.put("vnp_RequestId", requestId);
        payload.put("vnp_Version", version);
        payload.put("vnp_Command", COMMAND_QUERYDR);
        payload.put("vnp_TmnCode", tmnCode);
        payload.put("vnp_TxnRef", txnRef);
        payload.put("vnp_OrderInfo", orderInfo);
        payload.put("vnp_TransactionDate", transactionDate);
        payload.put("vnp_CreateDate", createDate);
        payload.put("vnp_IpAddr", ipAddr);
        payload.put("vnp_SecureHash", secureHash);

        final String rawBody;
        try {
            rawBody = restClient.post()
                    .uri(cfg.getQueryUrl().trim())
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(String.class);
        } catch (RestClientResponseException ex) {
            log.warn("VNPay QueryDR call failed (txnRef={}, httpStatus={}, error={})",
                    PaymentLogSanitizer.safeRef(txnRef), ex.getStatusCode().value(), ex.getClass().getSimpleName());
            throw PaymentException.gatewayUnavailable("Không thể kết nối tới cổng thanh toán VNPay để đồng bộ trạng thái.");
        } catch (RestClientException ex) {
            log.warn("VNPay QueryDR call failed (txnRef={}, error={})",
                    PaymentLogSanitizer.safeRef(txnRef), ex.getClass().getSimpleName());
            throw PaymentException.gatewayUnavailable("Không thể kết nối tới cổng thanh toán VNPay để đồng bộ trạng thái.");
        }

        if (rawBody == null || rawBody.isBlank()) {
            throw PaymentException.gatewayUnavailable("Cổng thanh toán VNPay trả phản hồi rỗng khi truy vấn QueryDR.");
        }

        Map<String, String> responseFields = parseFlatJsonObject(rawBody);
        if (responseFields.isEmpty()) {
            throw PaymentException.gatewayUnavailable("Phản hồi QueryDR từ VNPay không hợp lệ.");
        }

        return verifyQueryDrResponseFields(responseFields, txnRef);
    }

    /**
     * Verifies and normalizes parsed VNPay QueryDR response fields.
     * Critically distinguishes QueryDR API success ({@code vnp_ResponseCode == "00"})
     * from actual payment success ({@code vnp_TransactionStatus == "00"}).
     */
    GatewayNotificationResult verifyQueryDrResponseFields(Map<String, String> responseFields, String requestedTxnRef) {
        PaymentProperties.Vnpay cfg = properties.getVnpay();

        if (!VnpaySigner.verifyQueryDrResponse(responseFields, cfg.getHashSecret().trim())) {
            String rawHash = trimToNull(responseFields.get("vnp_SecureHash"));
            String rawRc = trimToNull(responseFields.get("vnp_ResponseCode"));
            String rawTs = trimToNull(responseFields.get("vnp_TransactionStatus"));
            if (rawHash == null) {
                log.warn("VNPay QueryDR response missing signature (txnRef={}, responseCode={}, transactionStatus={})",
                        PaymentLogSanitizer.safeRef(requestedTxnRef),
                        PaymentLogSanitizer.safeRef(rawRc),
                        PaymentLogSanitizer.safeRef(rawTs));
                String detail = rawRc != null && VnpayResponseCatalog.SAFE_GATEWAY_CODE.matcher(rawRc).matches()
                        ? "Cổng VNPay trả phản hồi QueryDR không có chữ ký xác thực (mã " + rawRc + "), chưa thể đồng bộ trạng thái."
                        : "Phản hồi QueryDR từ VNPay thiếu chữ ký xác thực vnp_SecureHash.";
                return GatewayNotificationResult.invalid(
                        PROCESSOR, SOURCE_QUERYDR, GatewayVerificationFailure.INVALID_SIGNATURE, detail
                );
            }
            log.warn("VNPay QueryDR response rejected due to invalid signature (txnRef={}, responseCode={}, transactionStatus={})",
                    PaymentLogSanitizer.safeRef(requestedTxnRef),
                    PaymentLogSanitizer.safeRef(rawRc),
                    PaymentLogSanitizer.safeRef(rawTs));
            return GatewayNotificationResult.invalid(
                    PROCESSOR, SOURCE_QUERYDR, GatewayVerificationFailure.INVALID_SIGNATURE,
                    "Chữ ký phản hồi QueryDR từ VNPay không hợp lệ."
            );
        }

        String receivedTmnCode = trimToNull(responseFields.get("vnp_TmnCode"));
        if (!constantTimeEquals(cfg.getTmnCode().trim(), receivedTmnCode)) {
            log.warn("VNPay QueryDR response rejected due to merchant mismatch (txnRef={})", PaymentLogSanitizer.safeRef(requestedTxnRef));
            return GatewayNotificationResult.invalid(
                    PROCESSOR, SOURCE_QUERYDR, GatewayVerificationFailure.MERCHANT_MISMATCH,
                    "vnp_TmnCode trong phản hồi QueryDR không khớp cấu hình merchant."
            );
        }

        String responseCode = trimToNull(responseFields.get("vnp_ResponseCode"));
        String transactionStatus = trimToNull(responseFields.get("vnp_TransactionStatus"));
        String merchantReference = responseFields.get("vnp_TxnRef");
        if (merchantReference == null || !merchantReference.equals(requestedTxnRef)) {
            return GatewayNotificationResult.invalid(
                    PROCESSOR, SOURCE_QUERYDR, GatewayVerificationFailure.INVALID_PAYLOAD,
                    "Mã giao dịch trong phản hồi QueryDR không khớp yêu cầu."
            );
        }
        String externalTxId = GatewayEventKeyBuilder.normalizeExternalTransactionId(responseFields.get("vnp_TransactionNo"));
        String bankCode = trimToNull(responseFields.get("vnp_BankCode"));
        String cardType = trimToNull(responseFields.get("vnp_CardType"));
        String payDateRaw = trimToNull(responseFields.get("vnp_PayDate"));

        GatewayOutcome outcome = mapQueryDrOutcome(responseCode, transactionStatus);

        Long amountVnd = null;
        String rawAmount = trimToNull(responseFields.get("vnp_Amount"));
        if (outcome == GatewayOutcome.SUCCEEDED) {
            try {
                amountVnd = VnpayMoneyUtil.fromVnpayAmount(rawAmount);
            } catch (IllegalArgumentException ex) {
                return GatewayNotificationResult.invalid(
                        PROCESSOR, SOURCE_QUERYDR, GatewayVerificationFailure.INVALID_AMOUNT, ex.getMessage()
                );
            }
        } else if (rawAmount != null && !"0".equals(rawAmount) && !"00".equals(rawAmount)) {
            try {
                amountVnd = VnpayMoneyUtil.fromVnpayAmount(rawAmount);
            } catch (IllegalArgumentException ex) {
                // Non-succeeded QueryDR responses may omit or send sentinel amounts (e.g. "00");
                // keep amountVnd = null so verified gateway evidence is still persisted for reconciliation.
                amountVnd = null;
            }
        }

        final Instant gatewayPaidAt;
        try {
            gatewayPaidAt = parseOptionalTimestamp(payDateRaw);
        } catch (IllegalArgumentException ex) {
            return GatewayNotificationResult.invalid(
                    PROCESSOR, SOURCE_QUERYDR, GatewayVerificationFailure.INVALID_PAYLOAD, ex.getMessage()
            );
        }

        String eventKey = GatewayEventKeyBuilder.buildPaymentEventKey(
                SOURCE_QUERYDR, merchantReference, externalTxId, responseCode, transactionStatus, amountVnd, payDateRaw
        );
        String sanitizedJson = GatewayPayloadSanitizer.sanitizeToJson(responseFields, objectMapper);

        return new GatewayNotificationResult(
                true,
                GatewayVerificationFailure.NONE,
                null,
                PROCESSOR,
                SOURCE_QUERYDR,
                merchantReference,
                externalTxId,
                amountVnd,
                responseCode,
                transactionStatus,
                bankCode,
                cardType,
                gatewayPaidAt,
                payDateRaw,
                outcome,
                eventKey,
                sanitizedJson
        );
    }

    @Override
    public GatewayNotificationResult parseStoredVerifiedPayload(
            String source,
            String eventKey,
            String merchantReference,
            String externalTransactionId,
            String verifiedPayloadJson
    ) {
        if (verifiedPayloadJson == null || verifiedPayloadJson.isBlank()) {
            return GatewayNotificationResult.invalid(
                    PROCESSOR,
                    source != null ? source : SOURCE_IPN,
                    GatewayVerificationFailure.INVALID_PAYLOAD,
                    "verified_payload trong gateway_events bị rỗng."
            );
        }
        Map<String, String> fields = parseFlatJsonObject(verifiedPayloadJson);
        if (fields.isEmpty()) {
            return GatewayNotificationResult.invalid(
                    PROCESSOR,
                    source != null ? source : SOURCE_IPN,
                    GatewayVerificationFailure.INVALID_PAYLOAD,
                    "Không thể đọc JSON verified_payload của gateway_events."
            );
        }

        String resolvedSource = resolveStoredSource(source, eventKey, fields);
        String responseCode = trimToNull(fields.get("vnp_ResponseCode"));
        String transactionStatus = trimToNull(fields.get("vnp_TransactionStatus"));
        if (SOURCE_QUERYDR.equals(resolvedSource)
                && (merchantReference == null || !merchantReference.equals(fields.get("vnp_TxnRef")))) {
            return GatewayNotificationResult.invalid(PROCESSOR, resolvedSource, GatewayVerificationFailure.INVALID_PAYLOAD,
                    "Mã giao dịch trong bằng chứng QueryDR không khớp sự kiện đã lưu.");
        }
        String resolvedRef = trimToNull(fields.get("vnp_TxnRef"));
        if (resolvedRef == null) {
            resolvedRef = trimToNull(merchantReference);
        }
        if (resolvedRef == null) {
            return GatewayNotificationResult.invalid(
                    PROCESSOR, resolvedSource, GatewayVerificationFailure.INVALID_PAYLOAD,
                    "Thiếu merchantReference trong sự kiện cần xử lý lại."
            );
        }

        String resolvedExternalId = GatewayEventKeyBuilder.normalizeExternalTransactionId(fields.get("vnp_TransactionNo"));
        if (resolvedExternalId == null) {
            resolvedExternalId = GatewayEventKeyBuilder.normalizeExternalTransactionId(externalTransactionId);
        }

        GatewayOutcome outcome = SOURCE_QUERYDR.equals(resolvedSource)
                ? mapQueryDrOutcome(responseCode, transactionStatus)
                : mapIpnOutcome(responseCode, transactionStatus);

        Long amountVnd = null;
        String rawAmount = trimToNull(fields.get("vnp_Amount"));
        if (outcome == GatewayOutcome.SUCCEEDED) {
            try {
                amountVnd = VnpayMoneyUtil.fromVnpayAmount(rawAmount);
            } catch (IllegalArgumentException ex) {
                return GatewayNotificationResult.invalid(
                        PROCESSOR, resolvedSource, GatewayVerificationFailure.INVALID_AMOUNT, ex.getMessage()
                );
            }
        } else if (rawAmount != null && !"0".equals(rawAmount) && !"00".equals(rawAmount)) {
            try {
                amountVnd = VnpayMoneyUtil.fromVnpayAmount(rawAmount);
            } catch (IllegalArgumentException ex) {
                if (SOURCE_IPN.equals(resolvedSource)) {
                    return GatewayNotificationResult.invalid(
                            PROCESSOR, resolvedSource, GatewayVerificationFailure.INVALID_AMOUNT, ex.getMessage()
                    );
                }
                amountVnd = null;
            }
        }

        String payDateRaw = trimToNull(fields.get("vnp_PayDate"));
        final Instant gatewayPaidAt;
        try {
            gatewayPaidAt = parseOptionalTimestamp(payDateRaw);
        } catch (IllegalArgumentException ex) {
            return GatewayNotificationResult.invalid(
                    PROCESSOR, resolvedSource, GatewayVerificationFailure.INVALID_PAYLOAD, ex.getMessage()
            );
        }

        String resolvedKey = (eventKey != null && !eventKey.isBlank())
                ? eventKey.trim()
                : GatewayEventKeyBuilder.buildPaymentEventKey(
                        resolvedSource, resolvedRef, resolvedExternalId, responseCode, transactionStatus, amountVnd, payDateRaw
                );

        return new GatewayNotificationResult(
                true,
                GatewayVerificationFailure.NONE,
                null,
                PROCESSOR,
                resolvedSource,
                resolvedRef,
                resolvedExternalId,
                amountVnd,
                responseCode,
                transactionStatus,
                trimToNull(fields.get("vnp_BankCode")),
                trimToNull(fields.get("vnp_CardType")),
                gatewayPaidAt,
                payDateRaw,
                outcome,
                resolvedKey,
                verifiedPayloadJson
        );
    }

    private static String resolveStoredSource(String explicitSource, String eventKey, Map<String, String> fields) {
        if (explicitSource != null && !explicitSource.isBlank()) {
            return explicitSource.trim().toUpperCase(Locale.ROOT);
        }
        if (eventKey != null && eventKey.startsWith("src=QUERYDR|")) {
            return SOURCE_QUERYDR;
        }
        if (COMMAND_QUERYDR.equalsIgnoreCase(trimToNull(fields.get("vnp_Command")))) {
            return SOURCE_QUERYDR;
        }
        return SOURCE_IPN;
    }

    @Override
    public URI buildFrontendResultRedirectUri(Long paymentId, String merchantReference, String returnStatusHint) {
        UriComponentsBuilder builder = UriComponentsBuilder.fromUriString(
                properties.getVnpay().getFrontendResultUrl().trim()
        );
        if (paymentId != null) {
            builder.queryParam("paymentId", paymentId);
        }
        if (merchantReference != null) {
            String trimmedRef = merchantReference.trim();
            if (SAFE_MERCHANT_REF_REDIRECT.matcher(trimmedRef).matches()) {
                builder.queryParam("merchantReference", trimmedRef);
            }
        }
        if (returnStatusHint != null) {
            String trimmedHint = returnStatusHint.trim();
            if (SAFE_RETURN_STATUS_HINT.matcher(trimmedHint).matches()) {
                builder.queryParam("returnStatus", trimmedHint);
            }
        }
        return builder.encode(StandardCharsets.UTF_8).build().toUri();
    }

    static GatewayOutcome mapIpnOutcome(String responseCode, String transactionStatus) {
        if ("00".equals(responseCode) && "00".equals(transactionStatus)) {
            return GatewayOutcome.SUCCEEDED;
        }
        if ("01".equals(transactionStatus)) {
            return GatewayOutcome.PENDING;
        }
        // Code 07 (suspected fraud - customer debited at bank) or reversal/refund statuses must stay UNKNOWN
        if ("07".equals(responseCode)
                || "04".equals(transactionStatus)
                || "05".equals(transactionStatus)
                || "06".equals(transactionStatus)
                || "07".equals(transactionStatus)
                || "09".equals(transactionStatus)) {
            return GatewayOutcome.UNKNOWN;
        }
        if ("11".equals(responseCode)) {
            return GatewayOutcome.EXPIRED;
        }
        if ("02".equals(transactionStatus)
                || (responseCode != null && TERMINAL_FAILURE_RESPONSE_CODES.contains(responseCode))) {
            return GatewayOutcome.FAILED;
        }
        return GatewayOutcome.UNKNOWN;
    }

    /**
     * Maps VNPay QueryDR {@code (vnp_ResponseCode, vnp_TransactionStatus)} to {@link GatewayOutcome}.
     * {@code vnp_ResponseCode == "00"} ONLY means the QueryDR API executed successfully;
     * actual payment collection is determined strictly by {@code vnp_TransactionStatus}.
     */
    static GatewayOutcome mapQueryDrOutcome(String responseCode, String transactionStatus) {
        if ("91".equals(responseCode)) {
            return GatewayOutcome.NOT_FOUND;
        }
        if (!"00".equals(responseCode)) {
            return GatewayOutcome.UNKNOWN;
        }
        if ("00".equals(transactionStatus)) {
            return GatewayOutcome.SUCCEEDED;
        }
        if ("01".equals(transactionStatus)) {
            return GatewayOutcome.PENDING;
        }
        if ("02".equals(transactionStatus)) {
            return GatewayOutcome.FAILED;
        }
        return GatewayOutcome.UNKNOWN;
    }

    private void requireEnabled() {
        if (!properties.isEnabled()) {
            throw PaymentException.gatewayDisabled("Cổng thanh toán VNPay hiện đang tắt trên môi trường này.");
        }
    }

    private Map<String, String> parseFlatJsonObject(String rawJson) {
        try {
            JsonNode root = objectMapper.readTree(rawJson);
            if (root == null || !root.isObject()) {
                return Map.of();
            }
            Map<String, String> result = new LinkedHashMap<>();
            Iterator<Map.Entry<String, JsonNode>> fields = root.properties().iterator();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> entry = fields.next();
                JsonNode val = entry.getValue();
                if (val != null && !val.isNull()) {
                    String textValue = val.isString() ? val.asString() : val.toString();
                    result.put(entry.getKey(), textValue);
                }
            }
            return result;
        } catch (RuntimeException ex) {
            throw PaymentException.gatewayUnavailable("Không thể đọc dữ liệu JSON trả về từ VNPay QueryDR.");
        }
    }

    private static Instant parseOptionalTimestamp(String raw) {
        if (raw == null || raw.isBlank() || "0".equals(raw)) {
            return null;
        }
        return VnpayTimeUtil.parseTimestamp(raw);
    }

    private static String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static boolean constantTimeEquals(String expected, String actual) {
        if (expected == null || actual == null) {
            return false;
        }
        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                actual.getBytes(StandardCharsets.UTF_8)
        );
    }
}
