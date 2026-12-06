package com.homeservice.payment.service;

import com.homeservice.payment.config.PaymentProperties;
import com.homeservice.payment.exception.PaymentException;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

/**
 * In-memory per-payment cooldown limiter for {@code POST /api/v1/customer/payments/{paymentId}/sync}.
 * <p>
 * Intentionally tracks cooldown using the injected {@link Clock} instead of
 * {@code PaymentTransaction.updatedAt} (which is overwritten by {@code @PreUpdate} using OS wall time).
 */
@Component
public class PaymentSyncRateLimiter {

    private static final int MAX_TRACKED_PAYMENTS = 10_000;

    private final PaymentProperties paymentProperties;
    private final Clock clock;
    private final Map<Long, Instant> nextAllowedByPaymentId = new HashMap<>();
    private Instant nextCleanup = Instant.MIN;

    public PaymentSyncRateLimiter(PaymentProperties paymentProperties, Clock clock) {
        this.paymentProperties = paymentProperties;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    public synchronized void checkAndConsume(Long paymentId) {
        if (paymentId == null) {
            return;
        }
        Duration minInterval = resolveMinInterval();
        Instant now = clock.instant();

        if (!now.isBefore(nextCleanup)) {
            removeExpired(now);
            nextCleanup = now.plus(minInterval);
        }

        Instant nextAllowed = nextAllowedByPaymentId.get(paymentId);
        if (nextAllowed != null && now.isBefore(nextAllowed)) {
            throw limitedUntil(now, nextAllowed);
        }

        if (nextAllowed == null && nextAllowedByPaymentId.size() >= MAX_TRACKED_PAYMENTS) {
            removeExpired(now);
            if (nextAllowedByPaymentId.size() >= MAX_TRACKED_PAYMENTS) {
                Instant earliestExpiry = nextAllowedByPaymentId.values().stream()
                        .min(Instant::compareTo)
                        .orElse(now.plus(minInterval));
                throw limitedUntil(now, earliestExpiry);
            }
        }

        nextAllowedByPaymentId.put(paymentId, now.plus(minInterval));
    }

    public synchronized void clear() {
        nextAllowedByPaymentId.clear();
        nextCleanup = Instant.MIN;
    }

    private Duration resolveMinInterval() {
        Duration configured = paymentProperties.getVnpay().getSyncMinInterval();
        if (configured == null || configured.isZero() || configured.isNegative()) {
            return Duration.ofSeconds(10);
        }
        return configured;
    }

    private void removeExpired(Instant now) {
        nextAllowedByPaymentId.values().removeIf(allowedAt -> !now.isBefore(allowedAt));
    }

    private PaymentException limitedUntil(Instant now, Instant nextAllowed) {
        Duration remaining = Duration.between(now, nextAllowed);
        long seconds = remaining.getSeconds() + (remaining.getNano() == 0 ? 0 : 1);
        return PaymentException.syncTooSoon(
                "Bạn vừa đồng bộ trạng thái giao dịch này. Vui lòng thử lại sau ít giây.",
                Math.max(1L, seconds)
        );
    }
}
