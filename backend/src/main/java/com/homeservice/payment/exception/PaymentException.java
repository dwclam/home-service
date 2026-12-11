package com.homeservice.payment.exception;

import org.springframework.http.HttpStatus;

/**
 * Structured payment domain exception mapped by GlobalExceptionHandler
 * into ApiError / PaymentApiError with explicit machine-readable codes.
 */
public class PaymentException extends RuntimeException {

    public static final String CODE_BOOKING_NOT_PAYABLE = "BOOKING_NOT_PAYABLE";
    public static final String CODE_BOOKING_EXPIRED = "BOOKING_EXPIRED";
    public static final String CODE_IDEMPOTENCY_KEY_CONFLICT = "IDEMPOTENCY_KEY_CONFLICT";
    public static final String CODE_PAYMENT_IN_PROGRESS = "PAYMENT_IN_PROGRESS";
    public static final String CODE_PAYMENT_SYNC_TOO_SOON = "PAYMENT_SYNC_TOO_SOON";
    public static final String CODE_PAYMENT_GATEWAY_DISABLED = "PAYMENT_GATEWAY_DISABLED";
    public static final String CODE_PAYMENT_GATEWAY_UNAVAILABLE = "PAYMENT_GATEWAY_UNAVAILABLE";
    public static final String CODE_PAYMENT_NOT_FOUND = "PAYMENT_NOT_FOUND";
    public static final String CODE_PAYMENT_FORBIDDEN = "PAYMENT_FORBIDDEN";
    public static final String CODE_PAYMENT_RESOLUTION_NOT_ALLOWED = "PAYMENT_RESOLUTION_NOT_ALLOWED";
    public static final String CODE_GATEWAY_EVENT_REPROCESS_NOT_ALLOWED = "GATEWAY_EVENT_REPROCESS_NOT_ALLOWED";

    private final HttpStatus status;
    private final String code;
    private final Long existingPaymentId;
    private final Long retryAfterSeconds;

    public PaymentException(HttpStatus status, String code, String message) {
        this(status, code, message, null, null);
    }

    public PaymentException(
            HttpStatus status,
            String code,
            String message,
            Long existingPaymentId,
            Long retryAfterSeconds
    ) {
        super(message);
        this.status = status;
        this.code = code;
        this.existingPaymentId = existingPaymentId;
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public static PaymentException bookingNotPayable(String message) {
        return new PaymentException(HttpStatus.CONFLICT, CODE_BOOKING_NOT_PAYABLE, message);
    }

    public static PaymentException bookingExpired(String message) {
        return new PaymentException(HttpStatus.CONFLICT, CODE_BOOKING_EXPIRED, message);
    }

    public static PaymentException idempotencyKeyConflict(String message) {
        return new PaymentException(HttpStatus.CONFLICT, CODE_IDEMPOTENCY_KEY_CONFLICT, message);
    }

    public static PaymentException paymentInProgress(String message, Long existingPaymentId) {
        return new PaymentException(HttpStatus.CONFLICT, CODE_PAYMENT_IN_PROGRESS, message, existingPaymentId, null);
    }

    public static PaymentException syncTooSoon(String message, long retryAfterSeconds) {
        return new PaymentException(
                HttpStatus.TOO_MANY_REQUESTS,
                CODE_PAYMENT_SYNC_TOO_SOON,
                message,
                null,
                Math.max(1L, retryAfterSeconds)
        );
    }

    public static PaymentException gatewayDisabled(String message) {
        return new PaymentException(HttpStatus.SERVICE_UNAVAILABLE, CODE_PAYMENT_GATEWAY_DISABLED, message);
    }

    public static PaymentException gatewayUnavailable(String message) {
        return new PaymentException(HttpStatus.SERVICE_UNAVAILABLE, CODE_PAYMENT_GATEWAY_UNAVAILABLE, message);
    }

    public static PaymentException notFound(String message) {
        return new PaymentException(HttpStatus.NOT_FOUND, CODE_PAYMENT_NOT_FOUND, message);
    }

    public static PaymentException forbidden(String message) {
        return new PaymentException(HttpStatus.FORBIDDEN, CODE_PAYMENT_FORBIDDEN, message);
    }

    public static PaymentException resolutionNotAllowed(String message) {
        return new PaymentException(HttpStatus.CONFLICT, CODE_PAYMENT_RESOLUTION_NOT_ALLOWED, message);
    }

    public static PaymentException gatewayEventReprocessNotAllowed(String message) {
        return new PaymentException(HttpStatus.CONFLICT, CODE_GATEWAY_EVENT_REPROCESS_NOT_ALLOWED, message);
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return code;
    }

    public Long getExistingPaymentId() {
        return existingPaymentId;
    }

    public Long getRetryAfterSeconds() {
        return retryAfterSeconds;
    }
}
