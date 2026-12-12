package com.homeservice.payment.gateway;

import com.homeservice.payment.enums.PaymentStatus;

import java.net.URI;
import java.util.Map;

/**
 * Payment gateway abstraction (implemented strictly by VNPay in Nestify).
 * Network calls ({@link #queryTransaction}) must always be executed outside active DB lock transactions.
 */
public interface PaymentGateway {

    String processor();

    String environment();

    boolean isEnabled();

    /** Returns customer-safe text from stored payment data without contacting the gateway. */
    String toCustomerFailureMessage(PaymentStatus status, String storedReason);

    GatewayPaymentUrlResult createPaymentUrl(GatewayPaymentUrlRequest request);

    GatewayNotificationResult verifyIpnNotification(Map<String, String> rawParams);

    boolean verifyReturnParameters(Map<String, String> rawParams);

    GatewayNotificationResult queryTransaction(GatewayQueryRequest request);

    GatewayNotificationResult parseStoredVerifiedPayload(
            String source,
            String eventKey,
            String merchantReference,
            String externalTransactionId,
            String verifiedPayloadJson
    );

    URI buildFrontendResultRedirectUri(Long paymentId, String merchantReference, String returnStatusHint);
}
