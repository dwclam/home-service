package com.homeservice.payment.service;

import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.booking.service.BookingExpirationService;
import com.homeservice.booking.service.BookingService;
import com.homeservice.booking.service.DepositConfirmationResult;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.payment.config.PaymentProperties;
import com.homeservice.payment.dto.response.PaymentDetailResponse;
import com.homeservice.payment.entity.GatewayEvent;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.enums.GatewayEventProcessingStatus;
import com.homeservice.payment.enums.GatewayEventType;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundReason;
import com.homeservice.payment.gateway.GatewayNotificationResult;
import com.homeservice.payment.gateway.GatewayOutcome;
import com.homeservice.payment.gateway.PaymentGateway;
import com.homeservice.payment.gateway.vnpay.VnpayGatewayAdapter;
import com.homeservice.payment.gateway.vnpay.VnpayResponseCatalog;
import com.homeservice.payment.mapper.PaymentMapper;
import com.homeservice.payment.repository.GatewayEventRepository;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.util.MoneyMath;
import com.homeservice.payment.util.PaymentLogSanitizer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Shared atomic reconciliation engine used by VNPay IPN callbacks, customer {@code /sync} QueryDR calls,
 * and reprocessing of pending ({@code RECEIVED} / {@code NEEDS_REVIEW}) {@link GatewayEvent} records.
 * <p>
 * Strictly enforces:
 * <ul>
 *     <li>Canonical lock order: {@code Booking (FOR UPDATE) -> PaymentTransaction (FOR UPDATE, id ASC) -> GatewayEvent (FOR UPDATE)}.</li>
 *     <li>No entity pre-loading into Hibernate's 1st-level cache prior to acquiring {@code FOR UPDATE} locks (scalar ID lookups only).</li>
 *     <li>Atomic persistence of {@code GatewayEvent}, {@code PaymentTransaction}, {@code Booking}, and {@code BookingStatusHistory} in a single transaction.</li>
 *     <li>Never drops valid gateway evidence, never downgrades a verified {@code SUCCEEDED} payment, and never loses duplicate/mismatched/late collected funds.</li>
 * </ul>
 */
@Service
public class PaymentReconciliationService {

    private static final Logger log = LoggerFactory.getLogger(PaymentReconciliationService.class);

    public record ReconciliationResult(
            Status status,
            Long paymentId,
            Long bookingId,
            Long gatewayEventId,
            PaymentDetailResponse paymentDetail
    ) {
        public enum Status {
            /** Verified gateway notification applied cleanly for the first time (IPN -> 00). */
            APPLIED,
            /** Event was already APPLIED or payment was already consistently SUCCEEDED (IPN -> 02). */
            ALREADY_CONFIRMED,
            /** Unknown merchantReference; verified event preserved as NEEDS_REVIEW (IPN -> 01). */
            ORDER_NOT_FOUND,
            /** Verified SUCCEEDED payment with mismatched amount: real funds + RETURN_REQUIRED recorded (IPN -> 04). */
            AMOUNT_MISMATCH_RECORDED,
            /** Non-succeeded notification with mismatched amount: not applied, event preserved as NEEDS_REVIEW (IPN -> 04). */
            AMOUNT_MISMATCH_UNAPPLIED,
            /** Inconclusive gateway outcome (e.g. fraud/reversal): payment kept UNKNOWN, event NEEDS_REVIEW (IPN -> 00). */
            UNKNOWN_OUTCOME_RECORDED,
            /** Conflicting evidence (e.g. externalTransactionId collision or conflicting amount on SUCCEEDED): NEEDS_REVIEW (IPN -> 99). */
            CONFLICT_NEEDS_REVIEW
        }
    }

    private record StoredEventSnapshot(
            Long id,
            String processor,
            String eventKey,
            String merchantReference,
            String externalReference,
            String verifiedPayload,
            GatewayEventProcessingStatus processingStatus
    ) {
    }

    private final BookingRepository bookingRepository;
    private final PaymentTransactionRepository paymentRepository;
    private final GatewayEventRepository gatewayEventRepository;
    private final BookingService bookingService;
    private final BookingExpirationService bookingExpirationService;
    private final PaymentGateway paymentGateway;
    private final PaymentProperties paymentProperties;
    private final PaymentMapper paymentMapper;
    private final TransactionTemplate writeTx;
    private final TransactionTemplate readOnlyTx;
    private final Clock clock;

    public PaymentReconciliationService(
            BookingRepository bookingRepository,
            PaymentTransactionRepository paymentRepository,
            GatewayEventRepository gatewayEventRepository,
            BookingService bookingService,
            BookingExpirationService bookingExpirationService,
            PaymentGateway paymentGateway,
            PaymentProperties paymentProperties,
            PaymentMapper paymentMapper,
            PlatformTransactionManager transactionManager,
            Clock clock
    ) {
        this.bookingRepository = bookingRepository;
        this.paymentRepository = paymentRepository;
        this.gatewayEventRepository = gatewayEventRepository;
        this.bookingService = bookingService;
        this.bookingExpirationService = bookingExpirationService;
        this.paymentGateway = paymentGateway;
        this.paymentProperties = paymentProperties;
        this.paymentMapper = paymentMapper;
        this.writeTx = new TransactionTemplate(transactionManager);
        this.readOnlyTx = new TransactionTemplate(transactionManager);
        this.readOnlyTx.setReadOnly(true);
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    /**
     * Persists and applies an already signature-verified gateway notification inside a single atomic DB transaction.
     * Any DB failure rolls back the entire transaction and propagates out so callers never ACK prematurely.
     */
    public ReconciliationResult reconcileVerifiedNotification(GatewayNotificationResult notification) {
        if (notification == null || !notification.valid()) {
            throw new IllegalArgumentException("Chỉ được áp dụng thông báo cổng thanh toán đã xác minh hợp lệ.");
        }
        try {
            return writeTx.execute(status -> reconcileInTransaction(notification));
        } catch (DataIntegrityViolationException ex) {
            // Concurrent identical orphan IPNs (no Booking row to serialize on) can race on (processor, event_key).
            // Retry once ONLY when no matching payment exists AND the duplicate event row is now committed.
            boolean isOrphanDuplicateEventRace = Boolean.TRUE.equals(readOnlyTx.execute(status ->
                    paymentRepository.findBookingIdByMerchantReference(notification.merchantReference()).isEmpty()
                            && gatewayEventRepository.existsByProcessorAndEventKey(
                            notification.processor(), notification.eventKey()
                    )
            ));
            if (isOrphanDuplicateEventRace) {
                return writeTx.execute(status -> reconcileInTransaction(notification));
            }
            throw ex;
        }
    }

    /**
     * Reprocesses a previously persisted {@code RECEIVED} or {@code NEEDS_REVIEW} {@link GatewayEvent}
     * without mutating its immutable {@code verified_payload}.
     */
    public ReconciliationResult reprocessPendingEvent(Long gatewayEventId) {
        if (gatewayEventId == null || gatewayEventId <= 0) {
            throw new ResourceNotFoundException("Không tìm thấy sự kiện cổng thanh toán.");
        }

        // Load event metadata in a separate read-only tx so the write tx starts with a clean 1st-level cache
        StoredEventSnapshot snapshot = readOnlyTx.execute(status -> {
            GatewayEvent event = gatewayEventRepository.findById(gatewayEventId)
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy sự kiện cổng thanh toán: " + gatewayEventId));
            return new StoredEventSnapshot(
                    event.getId(),
                    event.getProcessor(),
                    event.getEventKey(),
                    event.getMerchantReference(),
                    event.getExternalReference(),
                    event.getVerifiedPayload(),
                    event.getProcessingStatus()
            );
        });

        if (snapshot.processingStatus() == GatewayEventProcessingStatus.APPLIED) {
            return new ReconciliationResult(
                    ReconciliationResult.Status.ALREADY_CONFIRMED, null, null, snapshot.id(), null
            );
        }

        GatewayNotificationResult parsed = paymentGateway.parseStoredVerifiedPayload(
                null,
                snapshot.eventKey(),
                snapshot.merchantReference(),
                snapshot.externalReference(),
                snapshot.verifiedPayload()
        );
        if (!parsed.valid()) {
            return writeTx.execute(status -> {
                GatewayEvent locked = gatewayEventRepository.findByIdForUpdate(snapshot.id())
                        .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy sự kiện cổng thanh toán: " + snapshot.id()));
                if (locked.getProcessingStatus() == GatewayEventProcessingStatus.APPLIED) {
                    return new ReconciliationResult(
                            ReconciliationResult.Status.ALREADY_CONFIRMED, null, null, locked.getId(), null
                    );
                }
                locked.setProcessingStatus(GatewayEventProcessingStatus.NEEDS_REVIEW);
                locked.setProcessingError("Không thể phân tích lại verified_payload: " + parsed.failureDetail());
                gatewayEventRepository.saveAndFlush(locked);
                return new ReconciliationResult(
                        ReconciliationResult.Status.CONFLICT_NEEDS_REVIEW, null, null, locked.getId(), null
                );
            });
        }

        return reconcileVerifiedNotification(parsed);
    }

    private ReconciliationResult reconcileInTransaction(GatewayNotificationResult notification) {
        Instant now = clock.instant();

        // 1. Scalar lookup of bookingId BEFORE locking Booking (avoids Hibernate 1st-level cache stale reads)
        Optional<Long> bookingIdOpt = paymentRepository.findBookingIdByMerchantReference(notification.merchantReference());
        if (bookingIdOpt.isEmpty()) {
            return handleOrphanNotification(notification, now);
        }

        Long bookingId = bookingIdOpt.get();

        // 2. Canonical Lock 1: Booking (FOR UPDATE)
        Booking booking = bookingRepository.findByIdForUpdate(bookingId)
                .orElseThrow(() -> new IllegalStateException("Không tìm thấy đơn đặt lịch khi đối soát: " + bookingId));

        // 3. Canonical Lock 2: PaymentTransaction rows of this booking (FOR UPDATE, ORDER BY id ASC)
        List<PaymentTransaction> bookingPayments = paymentRepository.findByBookingIdForUpdate(bookingId);
        PaymentTransaction target = null;
        for (PaymentTransaction candidate : bookingPayments) {
            if (notification.merchantReference().equals(candidate.getMerchantReference())) {
                target = candidate;
                break;
            }
        }
        if (target == null) {
            return handleOrphanNotification(notification, now);
        }

        // 4. Canonical Lock 3: GatewayEvent (FOR UPDATE)
        Optional<GatewayEvent> existingEventOpt = gatewayEventRepository.findByProcessorAndEventKeyForUpdate(
                notification.processor(), notification.eventKey()
        );
        if (existingEventOpt.isPresent()
                && existingEventOpt.get().getProcessingStatus() == GatewayEventProcessingStatus.APPLIED) {
            GatewayEvent alreadyApplied = existingEventOpt.get();
            // Special time-dependent case: a prior QueryDR NOT_FOUND before expiresAt + grace kept CREATED/PENDING open;
            // once the grace window has elapsed, a repeated verified NOT_FOUND can safely conclude it as EXPIRED (never UNKNOWN).
            if (notification.outcome() == GatewayOutcome.NOT_FOUND && canExpireOnNotFound(target, now)) {
                return applyNotFoundOutcome(alreadyApplied, target, booking, now);
            }
            return new ReconciliationResult(
                    ReconciliationResult.Status.ALREADY_CONFIRMED,
                    target.getId(),
                    booking.getId(),
                    alreadyApplied.getId(),
                    paymentMapper.toDetailResponse(target, paymentGateway.environment())
            );
        }

        GatewayEvent event = existingEventOpt.orElseGet(() -> createNewGatewayEvent(notification, now));
        event.setPaymentTransaction(target);
        if (event.getExternalReference() == null && notification.externalTransactionId() != null) {
            event.setExternalReference(notification.externalTransactionId());
        }

        // 5. Processor and externalTransactionId consistency checks (prevent cross-payment collision)
        if (!target.getProcessor().equalsIgnoreCase(notification.processor())) {
            return moveOpenPaymentToUnknownAndMarkReview(
                    event, target, booking,
                    "Processor trên thông báo cổng (" + notification.processor() + ") không khớp giao dịch gốc (" + target.getProcessor() + ").",
                    ReconciliationResult.Status.CONFLICT_NEEDS_REVIEW
            );
        }

        if (notification.externalTransactionId() != null) {
            if (target.getExternalTransactionId() != null
                    && !target.getExternalTransactionId().equals(notification.externalTransactionId())) {
                return moveOpenPaymentToUnknownAndMarkReview(
                        event, target, booking,
                        "Mâu thuẫn mã giao dịch cổng external_transaction_id trên cùng lượt thanh toán.",
                        ReconciliationResult.Status.CONFLICT_NEEDS_REVIEW
                );
            }
            Optional<Long> existingOwnerId = paymentRepository.findIdByProcessorAndExternalTransactionId(
                    target.getProcessor(), notification.externalTransactionId()
            );
            if (existingOwnerId.isPresent() && !existingOwnerId.get().equals(target.getId())) {
                return moveOpenPaymentToUnknownAndMarkReview(
                        event, target, booking,
                        "Mã giao dịch cổng external_transaction_id đã thuộc về giao dịch khác: " + existingOwnerId.get(),
                        ReconciliationResult.Status.CONFLICT_NEEDS_REVIEW
                );
            }
        }

        // 6. Never downgrade an already verified SUCCEEDED payment
        if (target.getStatus() == PaymentStatus.SUCCEEDED) {
            return handleNotificationOnAlreadySucceeded(event, target, booking, notification, now);
        }

        // 7. Apply verified gateway outcome to non-SUCCEEDED payment (CREATED / PENDING / UNKNOWN / FAILED / EXPIRED)
        return switch (notification.outcome()) {
            case SUCCEEDED -> applySucceededOutcome(event, target, booking, bookingPayments, notification, now);
            case FAILED, EXPIRED -> applyTerminalFailureOutcome(event, target, booking, notification, now);
            case PENDING -> applyPendingOutcome(event, target, booking, now);
            case NOT_FOUND -> applyNotFoundOutcome(event, target, booking, now);
            case UNKNOWN -> applyUnknownOutcome(event, target, booking, bookingPayments, notification);
        };
    }

    private ReconciliationResult handleOrphanNotification(GatewayNotificationResult notification, Instant now) {
        Optional<GatewayEvent> existingOpt = gatewayEventRepository.findByProcessorAndEventKeyForUpdate(
                notification.processor(), notification.eventKey()
        );
        if (existingOpt.isPresent()) {
            GatewayEvent existing = existingOpt.get();
            if (existing.getProcessingStatus() == GatewayEventProcessingStatus.APPLIED) {
                return new ReconciliationResult(
                        ReconciliationResult.Status.ALREADY_CONFIRMED, null, null, existing.getId(), null
                );
            }
            existing.setProcessingStatus(GatewayEventProcessingStatus.NEEDS_REVIEW);
            existing.setProcessingError("Không tìm thấy giao dịch khớp merchantReference: " + notification.merchantReference());
            GatewayEvent saved = gatewayEventRepository.saveAndFlush(existing);
            return new ReconciliationResult(
                    ReconciliationResult.Status.ORDER_NOT_FOUND, null, null, saved.getId(), null
            );
        }

        GatewayEvent event = createNewGatewayEvent(notification, now);
        event.setProcessingStatus(GatewayEventProcessingStatus.NEEDS_REVIEW);
        event.setProcessingError("Không tìm thấy giao dịch khớp merchantReference: " + notification.merchantReference());
        GatewayEvent saved = gatewayEventRepository.saveAndFlush(event);
        log.warn("Persisted orphan verified gateway event id={} ref={} as NEEDS_REVIEW",
                saved.getId(), PaymentLogSanitizer.safeRef(notification.merchantReference()));
        return new ReconciliationResult(
                ReconciliationResult.Status.ORDER_NOT_FOUND, null, null, saved.getId(), null
        );
    }

    private ReconciliationResult handleNotificationOnAlreadySucceeded(
            GatewayEvent event,
            PaymentTransaction target,
            Booking booking,
            GatewayNotificationResult notification,
            Instant now
    ) {
        if (notification.outcome() == GatewayOutcome.SUCCEEDED) {
            if (notification.receivedAmountVnd() == null
                    || !notification.receivedAmountVnd().equals(target.getReceivedAmountVnd())) {
                return markEventNeedsReview(
                        event, target, booking,
                        "Số tiền thực thu (" + notification.receivedAmountVnd()
                                + ") mâu thuẫn với giao dịch đã xác nhận trước đó (" + target.getReceivedAmountVnd() + ").",
                        ReconciliationResult.Status.CONFLICT_NEEDS_REVIEW
                );
            }
            boolean mutated = false;
            if (target.getExternalTransactionId() == null && notification.externalTransactionId() != null) {
                target.setExternalTransactionId(notification.externalTransactionId());
                mutated = true;
            }
            if (target.getGatewayPaidAt() == null && notification.gatewayPaidAt() != null) {
                target.setGatewayPaidAt(notification.gatewayPaidAt());
                mutated = true;
            }
            if (mutated) {
                paymentRepository.saveAndFlush(target);
            }
            return markEventApplied(event, target, booking, now, null, ReconciliationResult.Status.ALREADY_CONFIRMED);
        }

        // Stale non-SUCCEEDED notification (e.g. delayed FAILED/EXPIRED/PENDING/NOT_FOUND) MUST NOT downgrade SUCCEEDED
        return markEventApplied(
                event, target, booking, now,
                "Bỏ qua kết quả " + notification.outcome() + " vì giao dịch đã được xác nhận SUCCEEDED trước đó.",
                ReconciliationResult.Status.ALREADY_CONFIRMED
        );
    }

    private ReconciliationResult applySucceededOutcome(
            GatewayEvent event,
            PaymentTransaction target,
            Booking booking,
            List<PaymentTransaction> bookingPayments,
            GatewayNotificationResult notification,
            Instant now
    ) {
        Long received = notification.receivedAmountVnd();
        if (received == null || received <= 0) {
            return markEventNeedsReview(
                    event, target, booking,
                    "Thông báo SUCCEEDED thiếu số tiền thực thu hợp lệ.",
                    ReconciliationResult.Status.AMOUNT_MISMATCH_UNAPPLIED
            );
        }

        // Rule A: Amount mismatch -> still record real collected funds + full RETURN_REQUIRED, never confirm booking
        if (!received.equals(target.getExpectedAmountVnd())) {
            applySucceededFields(
                    target, received, now, notification,
                    PaymentAllocationStatus.RETURN_REQUIRED, received, RefundReason.AMOUNT_MISMATCH
            );
            paymentRepository.saveAndFlush(target);
            return markEventApplied(
                    event, target, booking, now,
                    "Số tiền thực thu (" + received + " VND) không khớp số tiền yêu cầu (" + target.getExpectedAmountVnd() + " VND).",
                    ReconciliationResult.Status.AMOUNT_MISMATCH_RECORDED
            );
        }

        // Rule B: Another SUCCEEDED + APPLIED payment already exists for (booking, kind) -> DUPLICATE full RETURN_REQUIRED
        boolean alreadyHasApplied = hasAnotherAppliedPayment(bookingPayments, target);
        if (alreadyHasApplied) {
            applySucceededFields(
                    target, received, now, notification,
                    PaymentAllocationStatus.RETURN_REQUIRED, received, RefundReason.DUPLICATE
            );
            paymentRepository.saveAndFlush(target);
            return markEventApplied(
                    event, target, booking, now,
                    "Đơn đã có khoản thanh toán hợp lệ cho loại " + target.getKind() + "; ghi nhận khoản thu trùng để hoàn đủ.",
                    ReconciliationResult.Status.APPLIED
            );
        }

        // Rule C: Phase & booking confirmation by PaymentKind
        // IMPORTANT: Call BookingService BEFORE mutating target.status=SUCCEEDED so Hibernate auto-flush
        // inside BookingService never flushes PaymentTransaction with allocationStatus == null.
        if (target.getKind() == PaymentKind.DEPOSIT) {
            return applySucceededDeposit(event, target, booking, received, notification, now);
        }

        return applySucceededBalance(event, target, booking, bookingPayments, received, notification, now);
    }

    private ReconciliationResult applySucceededBalance(
            GatewayEvent event,
            PaymentTransaction target,
            Booking booking,
            List<PaymentTransaction> bookingPayments,
            long received,
            GatewayNotificationResult notification,
            Instant now
    ) {
        if (booking.getStatus() != BookingStatus.COMPLETED) {
            applySucceededFields(
                    target, received, now, notification,
                    PaymentAllocationStatus.RETURN_REQUIRED, received, RefundReason.INVALID_PHASE
            );
            paymentRepository.saveAndFlush(target);
            return markEventApplied(
                    event, target, booking, now,
                    "Tiền phần còn lại (BALANCE) về khi đơn không ở trạng thái COMPLETED ("
                            + booking.getStatus() + "); ghi nhận nghĩa vụ hoàn đủ.",
                    ReconciliationResult.Status.APPLIED
            );
        }

        if (!hasAppliedPayment(bookingPayments, PaymentKind.DEPOSIT)) {
            applySucceededFields(
                    target, received, now, notification,
                    PaymentAllocationStatus.RETURN_REQUIRED, received, RefundReason.INVALID_PHASE
            );
            paymentRepository.saveAndFlush(target);
            return markEventApplied(
                    event, target, booking, now,
                    "Tiền phần còn lại (BALANCE) về khi đơn chưa có khoản cọc hợp lệ (DEPOSIT APPLIED); ghi nhận nghĩa vụ hoàn đủ.",
                    ReconciliationResult.Status.APPLIED
            );
        }

        // Valid BALANCE collection (including overdue payments after balanceDueAt):
        // mark SUCCEEDED + APPLIED, keep booking COMPLETED, and NEVER auto-settle or auto-payout provider.
        applySucceededFields(
                target, received, now, notification,
                PaymentAllocationStatus.APPLIED, 0L, null
        );
        paymentRepository.saveAndFlush(target);
        return markEventApplied(event, target, booking, now, null, ReconciliationResult.Status.APPLIED);
    }

    private ReconciliationResult applySucceededDeposit(
            GatewayEvent event,
            PaymentTransaction target,
            Booking booking,
            long received,
            GatewayNotificationResult notification,
            Instant now
    ) {
        String note = "Xác minh thanh toán cọc 30% qua " + notification.processor()
                + " (" + notification.source() + ", mã " + target.getMerchantReference() + ")";
        DepositConfirmationResult confirmation = bookingService.confirmDepositForPayment(booking, now, note);

        return switch (confirmation.outcome()) {
            case CONFIRMED -> {
                applySucceededFields(target, received, now, notification, PaymentAllocationStatus.APPLIED, 0L, null);
                paymentRepository.saveAndFlush(target);
                yield markEventApplied(event, target, booking, now, null, ReconciliationResult.Status.APPLIED);
            }
            case CANCELLED -> {
                Integer refundPercent = confirmation.refundPercent();
                if (refundPercent == null || refundPercent < 0 || refundPercent > 100) {
                    applySucceededFields(target, received, now, notification, PaymentAllocationStatus.UNRESOLVED, null, null);
                    paymentRepository.saveAndFlush(target);
                    yield markEventNeedsReview(
                            event, target, booking,
                            "Tiền cọc về sau khi đơn đã hủy nhưng thiếu tỷ lệ hoàn cọc snapshot hợp lệ.",
                            ReconciliationResult.Status.UNKNOWN_OUTCOME_RECORDED
                    );
                }
                long refundDue = MoneyMath.percentageHalfUp(received, refundPercent);
                applySucceededFields(
                        target, received, now, notification,
                        PaymentAllocationStatus.APPLIED, refundDue, refundDue > 0 ? RefundReason.CANCEL_POLICY : null
                );
                paymentRepository.saveAndFlush(target);
                yield markEventApplied(
                        event, target, booking, now,
                        "Tiền cọc hợp lệ về sau khi đơn đã hủy; áp dụng tỷ lệ hoàn " + refundPercent + "% đã chụp lúc hủy.",
                        ReconciliationResult.Status.APPLIED
                );
            }
            case EXPIRED_ON_CHECK, EXPIRED -> {
                applySucceededFields(
                        target, received, now, notification,
                        PaymentAllocationStatus.RETURN_REQUIRED, received, RefundReason.LATE_AFTER_EXPIRY
                );
                paymentRepository.saveAndFlush(target);
                yield markEventApplied(
                        event, target, booking, now,
                        "Tiền cọc về sau khi đơn đã hết hạn giữ chỗ (EXPIRED); ghi nhận nghĩa vụ hoàn đủ và không hồi sinh đơn.",
                        ReconciliationResult.Status.APPLIED
                );
            }
            case ALREADY_CONFIRMED -> {
                applySucceededFields(
                        target, received, now, notification,
                        PaymentAllocationStatus.RETURN_REQUIRED, received, RefundReason.DUPLICATE
                );
                paymentRepository.saveAndFlush(target);
                yield markEventApplied(
                        event, target, booking, now,
                        "Đơn đã xác nhận trước đó; ghi nhận khoản cọc trùng để hoàn đủ.",
                        ReconciliationResult.Status.APPLIED
                );
            }
            case REJECTED, INVALID_PHASE -> {
                applySucceededFields(
                        target, received, now, notification,
                        PaymentAllocationStatus.RETURN_REQUIRED, received, RefundReason.INVALID_PHASE
                );
                paymentRepository.saveAndFlush(target);
                yield markEventApplied(
                        event, target, booking, now,
                        "Tiền cọc về ở giai đoạn đơn không hợp lệ (" + confirmation.bookingStatus() + "); ghi nhận nghĩa vụ hoàn đủ.",
                        ReconciliationResult.Status.APPLIED
                );
            }
        };
    }

    private static void applySucceededFields(
            PaymentTransaction target,
            long received,
            Instant now,
            GatewayNotificationResult notification,
            PaymentAllocationStatus allocationStatus,
            Long refundDueVnd,
            RefundReason refundReason
    ) {
        target.setStatus(PaymentStatus.SUCCEEDED);
        target.setReceivedAmountVnd(received);
        target.setSucceededAt(now);
        target.setFailureReason(null);
        if (notification.externalTransactionId() != null) {
            target.setExternalTransactionId(notification.externalTransactionId());
        }
        if (notification.gatewayPaidAt() != null) {
            target.setGatewayPaidAt(notification.gatewayPaidAt());
        }
        target.setAllocationStatus(allocationStatus);
        target.setRefundDueVnd(refundDueVnd);
        target.setRefundReason(refundReason);
    }

    private ReconciliationResult applyTerminalFailureOutcome(
            GatewayEvent event,
            PaymentTransaction target,
            Booking booking,
            GatewayNotificationResult notification,
            Instant now
    ) {
        if (notification.receivedAmountVnd() != null
                && !notification.receivedAmountVnd().equals(target.getExpectedAmountVnd())) {
            return moveOpenPaymentToUnknownAndMarkReview(
                    event, target, booking,
                    "Số tiền trên thông báo thất bại (" + notification.receivedAmountVnd()
                            + ") không khớp số tiền yêu cầu (" + target.getExpectedAmountVnd() + ").",
                    ReconciliationResult.Status.AMOUNT_MISMATCH_UNAPPLIED
            );
        }

        if (target.getStatus() == PaymentStatus.UNKNOWN) {
            return markEventNeedsReview(
                    event,
                    target,
                    booking,
                    "Nhận thông báo thất bại/hết hạn (" + buildFailureReason(notification)
                            + ") khi giao dịch đang ở trạng thái UNKNOWN; giữ nguyên UNKNOWN chờ đối soát.",
                    ReconciliationResult.Status.UNKNOWN_OUTCOME_RECORDED
            );
        }

        if (target.getStatus() == PaymentStatus.FAILED || target.getStatus() == PaymentStatus.EXPIRED) {
            return markEventApplied(event, target, booking, now, null, ReconciliationResult.Status.ALREADY_CONFIRMED);
        }

        PaymentStatus nextStatus = notification.outcome() == GatewayOutcome.EXPIRED
                ? PaymentStatus.EXPIRED
                : PaymentStatus.FAILED;
        target.setStatus(nextStatus);
        target.setFailureReason(buildFailureReason(notification));
        paymentRepository.saveAndFlush(target);

        bookingExpirationService.expireIfOverdueInCurrentTransaction(booking, now);

        return markEventApplied(event, target, booking, now, null, ReconciliationResult.Status.APPLIED);
    }

    private ReconciliationResult applyPendingOutcome(
            GatewayEvent event,
            PaymentTransaction target,
            Booking booking,
            Instant now
    ) {
        if (target.getStatus() == PaymentStatus.CREATED) {
            target.setStatus(PaymentStatus.PENDING);
            paymentRepository.saveAndFlush(target);
        }
        return markEventApplied(event, target, booking, now, null, ReconciliationResult.Status.APPLIED);
    }

    private ReconciliationResult applyNotFoundOutcome(
            GatewayEvent event,
            PaymentTransaction target,
            Booking booking,
            Instant now
    ) {
        if (target.getStatus() == PaymentStatus.UNKNOWN) {
            return markEventApplied(
                    event, target, booking, now,
                    "Giữ nguyên trạng thái UNKNOWN khi QueryDR trả mã 91.",
                    ReconciliationResult.Status.APPLIED
            );
        }
        if (canExpireOnNotFound(target, now)) {
            target.setStatus(PaymentStatus.EXPIRED);
            target.setFailureReason("Cổng VNPay không ghi nhận giao dịch (mã 91) sau khi lượt thanh toán đã quá hạn.");
            paymentRepository.saveAndFlush(target);
            bookingExpirationService.expireIfOverdueInCurrentTransaction(booking, now);
        }
        return markEventApplied(event, target, booking, now, null, ReconciliationResult.Status.APPLIED);
    }

    private ReconciliationResult applyUnknownOutcome(
            GatewayEvent event,
            PaymentTransaction target,
            Booking booking,
            List<PaymentTransaction> bookingPayments,
            GatewayNotificationResult notification
    ) {
        String reason = buildUnknownReason(notification);
        boolean mutated = false;

        if (target.getExternalTransactionId() == null && notification.externalTransactionId() != null) {
            target.setExternalTransactionId(notification.externalTransactionId());
            mutated = true;
        }

        if (target.getStatus() == PaymentStatus.CREATED || target.getStatus() == PaymentStatus.PENDING) {
            target.setStatus(PaymentStatus.UNKNOWN);
            target.setFailureReason(reason);
            mutated = true;
        } else if (target.getStatus() == PaymentStatus.FAILED || target.getStatus() == PaymentStatus.EXPIRED) {
            if (!hasAnotherOpenPayment(bookingPayments, target)) {
                target.setStatus(PaymentStatus.UNKNOWN);
            }
            target.setFailureReason(reason);
            mutated = true;
        }

        if (mutated) {
            paymentRepository.saveAndFlush(target);
        }

        return markEventNeedsReview(
                event, target, booking, reason, ReconciliationResult.Status.UNKNOWN_OUTCOME_RECORDED
        );
    }

    private boolean canExpireOnNotFound(PaymentTransaction target, Instant now) {
        if (target.getStatus() != PaymentStatus.CREATED && target.getStatus() != PaymentStatus.PENDING) {
            return false;
        }
        if (target.getExpiresAt() == null) {
            return false;
        }
        Instant expireCutoff = target.getExpiresAt().plus(resolveNotFoundExpireGrace());
        return !now.isBefore(expireCutoff);
    }

    private Duration resolveNotFoundExpireGrace() {
        Duration grace = paymentProperties.getVnpay().getNotFoundExpireGrace();
        if (grace == null || grace.isNegative()) {
            return Duration.ofSeconds(60);
        }
        return grace;
    }

    private ReconciliationResult moveOpenPaymentToUnknownAndMarkReview(
            GatewayEvent event,
            PaymentTransaction target,
            Booking booking,
            String error,
            ReconciliationResult.Status resultStatus
    ) {
        if (target.getStatus() == PaymentStatus.CREATED || target.getStatus() == PaymentStatus.PENDING) {
            target.setStatus(PaymentStatus.UNKNOWN);
            target.setFailureReason(error);
            paymentRepository.saveAndFlush(target);
        }
        return markEventNeedsReview(event, target, booking, error, resultStatus);
    }

    private ReconciliationResult markEventApplied(
            GatewayEvent event,
            PaymentTransaction target,
            Booking booking,
            Instant now,
            String note,
            ReconciliationResult.Status status
    ) {
        event.setProcessingStatus(GatewayEventProcessingStatus.APPLIED);
        event.setProcessedAt(now);
        event.setProcessingError(note);
        GatewayEvent savedEvent = gatewayEventRepository.saveAndFlush(event);
        return new ReconciliationResult(
                status,
                target.getId(),
                booking.getId(),
                savedEvent.getId(),
                paymentMapper.toDetailResponse(target, paymentGateway.environment())
        );
    }

    private ReconciliationResult markEventNeedsReview(
            GatewayEvent event,
            PaymentTransaction target,
            Booking booking,
            String error,
            ReconciliationResult.Status status
    ) {
        event.setProcessingStatus(GatewayEventProcessingStatus.NEEDS_REVIEW);
        event.setProcessedAt(null);
        event.setProcessingError(error);
        GatewayEvent savedEvent = gatewayEventRepository.saveAndFlush(event);
        return new ReconciliationResult(
                status,
                target.getId(),
                booking.getId(),
                savedEvent.getId(),
                paymentMapper.toDetailResponse(target, paymentGateway.environment())
        );
    }

    private static boolean hasAppliedPayment(List<PaymentTransaction> bookingPayments, PaymentKind kind) {
        for (PaymentTransaction p : bookingPayments) {
            if (p.getKind() == kind
                    && p.getStatus() == PaymentStatus.SUCCEEDED
                    && p.getAllocationStatus() == PaymentAllocationStatus.APPLIED) {
                return true;
            }
        }
        return false;
    }

    private static boolean hasAnotherAppliedPayment(List<PaymentTransaction> bookingPayments, PaymentTransaction target) {
        for (PaymentTransaction p : bookingPayments) {
            if (!p.getId().equals(target.getId())
                    && p.getKind() == target.getKind()
                    && p.getStatus() == PaymentStatus.SUCCEEDED
                    && p.getAllocationStatus() == PaymentAllocationStatus.APPLIED) {
                return true;
            }
        }
        return false;
    }

    private static boolean hasAnotherOpenPayment(List<PaymentTransaction> bookingPayments, PaymentTransaction target) {
        for (PaymentTransaction p : bookingPayments) {
            if (!p.getId().equals(target.getId())
                    && p.getKind() == target.getKind()
                    && PaymentTransactionRepository.OPEN_STATUSES.contains(p.getStatus())) {
                return true;
            }
        }
        return false;
    }

    private static GatewayEvent createNewGatewayEvent(GatewayNotificationResult notification, Instant now) {
        GatewayEvent event = new GatewayEvent();
        event.setProcessor(notification.processor());
        event.setEventKey(notification.eventKey());
        event.setEventType(GatewayEventType.PAYMENT);
        event.setMerchantReference(notification.merchantReference());
        event.setExternalReference(notification.externalTransactionId());
        event.setVerifiedPayload(notification.sanitizedPayloadJson());
        event.setReceivedAt(now);
        event.setProcessingStatus(GatewayEventProcessingStatus.RECEIVED);
        event.setCreatedAt(now);
        event.setUpdatedAt(now);
        return event;
    }

    private static String buildFailureReason(GatewayNotificationResult notification) {
        if (VnpayGatewayAdapter.PROCESSOR.equalsIgnoreCase(notification.processor())) {
            return VnpayResponseCatalog.describeFailureReason(
                    notification.source(),
                    notification.outcome(),
                    notification.responseCode(),
                    notification.transactionStatus()
            );
        }
        String rc = notification.responseCode() != null ? notification.responseCode() : "-";
        String ts = notification.transactionStatus() != null ? notification.transactionStatus() : "-";
        if (notification.outcome() == GatewayOutcome.EXPIRED) {
            return "Cổng thanh toán xác nhận giao dịch hết hạn (rc=" + rc + ", ts=" + ts + ").";
        }
        return "Cổng thanh toán xác nhận giao dịch không thành công (rc=" + rc + ", ts=" + ts + ").";
    }

    private static String buildUnknownReason(GatewayNotificationResult notification) {
        if (VnpayGatewayAdapter.PROCESSOR.equalsIgnoreCase(notification.processor())) {
            return VnpayResponseCatalog.describeUnknownReason(
                    notification.source(),
                    notification.responseCode(),
                    notification.transactionStatus()
            );
        }
        String rc = notification.responseCode() != null ? notification.responseCode() : "-";
        String ts = notification.transactionStatus() != null ? notification.transactionStatus() : "-";
        return "Kết quả từ cổng thanh toán chưa kết luận (rc=" + rc + ", ts=" + ts + "), cần giữ trạng thái UNKNOWN để đối soát.";
    }
}
