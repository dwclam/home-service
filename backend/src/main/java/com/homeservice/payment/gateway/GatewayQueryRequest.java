package com.homeservice.payment.gateway;

import java.time.Instant;

public record GatewayQueryRequest(
        String requestId,
        String merchantReference,
        Instant transactionCreatedAt,
        String orderInfo,
        String ipAddress
) {
}
