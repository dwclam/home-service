package com.homeservice.payment.gateway;

import java.time.Instant;

public record GatewayPaymentUrlRequest(
        String merchantReference,
        long amountVnd,
        String orderInfo,
        Instant createdAt,
        Instant expiresAt,
        String clientIpAddress
) {
}
