package com.homeservice.payment.gateway;

import java.time.Instant;

/**
 * Result of verifying an IPN callback or QueryDR response from the payment gateway.
 * Only when {@link #valid()} is {@code true} may the caller persist a {@code GatewayEvent}
 * or apply outcome transitions to {@code PaymentTransaction}.
 */
public record GatewayNotificationResult(
        boolean valid,
        GatewayVerificationFailure failure,
        String failureDetail,
        String processor,
        String source,
        String merchantReference,
        String externalTransactionId,
        Long receivedAmountVnd,
        String responseCode,
        String transactionStatus,
        String bankCode,
        String cardType,
        Instant gatewayPaidAt,
        String gatewayPayDateRaw,
        GatewayOutcome outcome,
        String eventKey,
        String sanitizedPayloadJson
) {
    public boolean verifiedFor(String expectedReference) {
        return valid && merchantReference != null && merchantReference.equals(expectedReference);
    }

    public static GatewayNotificationResult invalid(
            String processor,
            String source,
            GatewayVerificationFailure failure,
            String failureDetail
    ) {
        return new GatewayNotificationResult(
                false,
                failure,
                failureDetail,
                processor,
                source,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                GatewayOutcome.UNKNOWN,
                null,
                null
        );
    }
}
