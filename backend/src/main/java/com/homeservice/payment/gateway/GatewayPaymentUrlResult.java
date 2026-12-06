package com.homeservice.payment.gateway;

import java.time.Instant;

public record GatewayPaymentUrlResult(
        String paymentUrl,
        String processor,
        String environment,
        Instant expiresAt
) {
}
