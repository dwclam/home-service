package com.homeservice.payment.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.homeservice.common.dto.ApiError;

import java.util.Map;

/**
 * Payment error payload extending ApiError with optional existingPaymentId
 * so clients receiving 409 PAYMENT_IN_PROGRESS can immediately track or sync the active attempt.
 */
public class PaymentApiError extends ApiError {

    @JsonInclude(JsonInclude.Include.NON_NULL)
    private Long existingPaymentId;

    public PaymentApiError() {
    }

    public PaymentApiError(String code, String message, Long existingPaymentId) {
        super(code, message);
        this.existingPaymentId = existingPaymentId;
    }

    public PaymentApiError(String code, String message, Map<String, String> fieldErrors, Long existingPaymentId) {
        super(code, message, fieldErrors);
        this.existingPaymentId = existingPaymentId;
    }

    public Long getExistingPaymentId() {
        return existingPaymentId;
    }

    public void setExistingPaymentId(Long existingPaymentId) {
        this.existingPaymentId = existingPaymentId;
    }
}
