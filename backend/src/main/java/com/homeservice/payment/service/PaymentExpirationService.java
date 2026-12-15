package com.homeservice.payment.service;

import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.booking.service.BookingExpirationService;
import com.homeservice.payment.config.PaymentProperties;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Automatically expires abandoned {@code CREATED}/{@code PENDING} payment attempts once {@code expiresAt <= now}.
 * <p>
 * Security & financial invariants:
 * <ul>
 *     <li>NEVER expires {@link PaymentStatus#UNKNOWN} (inconclusive/disputed payments stay open for reconciliation).</li>
 *     <li>Strictly follows canonical lock order: {@code Booking (FOR UPDATE) -> PaymentTransaction (FOR UPDATE)}.</li>
 *     <li>A late verified {@code SUCCEEDED} IPN/QueryDR after {@code EXPIRED} is still safely handled by
 *         {@link PaymentReconciliationService} (confirming if valid, or recording {@code RETURN_REQUIRED} if duplicate/late).</li>
 * </ul>
 */
@Service
public class PaymentExpirationService {

    private static final Logger log = LoggerFactory.getLogger(PaymentExpirationService.class);
    private static final int DEFAULT_BATCH_SIZE = 50;

    public static final String EXPIRED_TIMEOUT_REASON =
            "Lượt thanh toán đã tự động hết hạn do quá thời gian thanh toán mà chưa nhận được xác nhận từ cổng VNPay.";

    private final BookingRepository bookingRepository;
    private final PaymentTransactionRepository paymentRepository;
    private final BookingExpirationService bookingExpirationService;
    private final PaymentProperties paymentProperties;
    private final TransactionTemplate readOnlyTx;
    private final TransactionTemplate requiresNewWriteTx;
    private final Clock clock;

    public PaymentExpirationService(
            BookingRepository bookingRepository,
            PaymentTransactionRepository paymentRepository,
            BookingExpirationService bookingExpirationService,
            PaymentProperties paymentProperties,
            PlatformTransactionManager transactionManager,
            Clock clock
    ) {
        this.bookingRepository = bookingRepository;
        this.paymentRepository = paymentRepository;
        this.bookingExpirationService = bookingExpirationService;
        this.paymentProperties = paymentProperties;
        this.readOnlyTx = new TransactionTemplate(transactionManager);
        this.readOnlyTx.setReadOnly(true);
        this.requiresNewWriteTx = new TransactionTemplate(transactionManager);
        this.requiresNewWriteTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    /**
     * Lazy-expires an already-locked payment transaction inside the caller's write transaction.
     * Flushes immediately so PostgreSQL partial unique indexes on open attempts are released before
     * inserting a replacement attempt in the same transaction.
     */
    public boolean expireIfOverdueInCurrentTransaction(PaymentTransaction tx, Instant now) {
        if (tx == null || now == null) {
            return false;
        }
        if (!PaymentTransactionRepository.EXPIRABLE_STATUSES.contains(tx.getStatus())) {
            return false;
        }
        if (tx.getExpiresAt() == null || now.isBefore(tx.getExpiresAt())) {
            return false;
        }
        tx.setStatus(PaymentStatus.EXPIRED);
        tx.setFailureReason(EXPIRED_TIMEOUT_REASON);
        tx.setUpdatedAt(now);
        paymentRepository.saveAndFlush(tx);
        return true;
    }

    /**
     * Batch sweep invoked by {@link com.homeservice.payment.job.PaymentExpirationJob}.
     * Each overdue payment is processed in its own isolated transaction following canonical lock order.
     */
    public int expireOverduePayments() {
        int configuredBatch = paymentProperties != null && paymentProperties.getExpiration() != null
                ? paymentProperties.getExpiration().getBatchSize()
                : DEFAULT_BATCH_SIZE;
        int batchSize = configuredBatch > 0 ? configuredBatch : DEFAULT_BATCH_SIZE;

        Instant now = clock.instant();
        List<Long> overdueIds = readOnlyTx.execute(status -> paymentRepository.findOverduePaymentIds(
                PaymentTransactionRepository.EXPIRABLE_STATUSES,
                now,
                PageRequest.of(0, batchSize)
        ));
        if (overdueIds == null || overdueIds.isEmpty()) {
            return 0;
        }

        int expiredCount = 0;
        for (Long paymentId : overdueIds) {
            try {
                boolean expired = Boolean.TRUE.equals(requiresNewWriteTx.execute(
                        status -> expireSinglePaymentLocked(paymentId)
                ));
                if (expired) {
                    expiredCount++;
                }
            } catch (Exception ex) {
                log.error("Không thể tự động hết hạn paymentId={}: {}", paymentId, ex.getMessage(), ex);
            }
        }
        return expiredCount;
    }

    private boolean expireSinglePaymentLocked(Long paymentId) {
        Optional<Long> bookingIdOpt = paymentRepository.findBookingIdById(paymentId);
        if (bookingIdOpt.isEmpty()) {
            return false;
        }
        // Canonical lock order: Booking (FOR UPDATE) -> PaymentTransaction (FOR UPDATE)
        Booking booking = bookingRepository.findByIdForUpdate(bookingIdOpt.get()).orElse(null);
        if (booking == null) {
            return false;
        }
        PaymentTransaction tx = paymentRepository.findByIdForUpdate(paymentId).orElse(null);
        if (tx == null) {
            return false;
        }
        Instant now = clock.instant();
        boolean expired = expireIfOverdueInCurrentTransaction(tx, now);
        if (expired) {
            bookingExpirationService.expireIfOverdueInCurrentTransaction(booking, now);
        }
        return expired;
    }
}
