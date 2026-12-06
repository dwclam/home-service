package com.homeservice.payment.gateway;

/**
 * Reason why an incoming IPN or QueryDR payload failed authenticity/integrity verification.
 */
public enum GatewayVerificationFailure {
    NONE,
    INVALID_SIGNATURE,
    MERCHANT_MISMATCH,
    INVALID_AMOUNT,
    INVALID_PAYLOAD
}
