package com.homeservice.payment.service;

import com.homeservice.booking.entity.Booking;
import com.homeservice.payment.dto.response.PaymentDetailResponse;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.exception.PaymentException;
import com.homeservice.payment.gateway.GatewayNotificationResult;
import com.homeservice.payment.gateway.GatewayQueryRequest;
import com.homeservice.payment.gateway.PaymentGateway;
import com.homeservice.payment.mapper.PaymentMapper;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;

/**
 * Customer-initiated payment status sync via VNPay QueryDR ({@code POST /api/v1/customer/payments/{paymentId}/sync}).
 * <p>
 * Deliberately NOT annotated with {@code @Transactional}:
 * <ol>
 *     <li>Verifies ownership and captures immutable query parameters in a short read-only transaction.</li>
 *     <li>Applies per-payment {@link PaymentSyncRateLimiter} cooldown.</li>
 *     <li>Executes the external VNPay QueryDR HTTP call completely OUTSIDE any DB lock/transaction.</li>
 *     <li>Delegates verified results to the shared atomic {@link PaymentReconciliationService}.</li>
 * </ol>
 */
@Service
public class CustomerPaymentSyncService {

    private static final Logger log = LoggerFactory.getLogger(CustomerPaymentSyncService.class);

    private record SyncSnapshot(
            Long paymentId,
            String merchantReference,
            Instant createdAt,
            String orderInfo,
            boolean alreadySucceeded,
            PaymentDetailResponse currentDetail
    ) {
    }

    private final CustomerPaymentAccessGuard customerAccessGuard;
    private final PaymentTransactionRepository paymentRepository;
    private final PaymentGateway paymentGateway;
    private final PaymentSyncRateLimiter syncRateLimiter;
    private final PaymentReconciliationService reconciliationService;
    private final PaymentMapper paymentMapper;
    private final TransactionTemplate readOnlyTx;

    public CustomerPaymentSyncService(
            CustomerPaymentAccessGuard customerAccessGuard,
            PaymentTransactionRepository paymentRepository,
            PaymentGateway paymentGateway,
            PaymentSyncRateLimiter syncRateLimiter,
            PaymentReconciliationService reconciliationService,
            PaymentMapper paymentMapper,
            PlatformTransactionManager transactionManager
    ) {
        this.customerAccessGuard = customerAccessGuard;
        this.paymentRepository = paymentRepository;
        this.paymentGateway = paymentGateway;
        this.syncRateLimiter = syncRateLimiter;
        this.reconciliationService = reconciliationService;
        this.paymentMapper = paymentMapper;
        this.readOnlyTx = new TransactionTemplate(transactionManager);
        this.readOnlyTx.setReadOnly(true);
    }

    public PaymentDetailResponse syncPaymentForCustomer(Long customerId, Long paymentId, String clientIpAddress) {
        if (!paymentGateway.isEnabled()) {
            throw PaymentException.gatewayDisabled("Cổng thanh toán VNPay hiện đang tắt trên môi trường này.");
        }
        if (paymentId == null || paymentId <= 0) {
            throw PaymentException.notFound("Không tìm thấy giao dịch thanh toán.");
        }

        // 1. Short read-only transaction: verify customer, ownership, and snapshot immutable QueryDR inputs
        SyncSnapshot snapshot = readOnlyTx.execute(status -> loadSyncSnapshot(customerId, paymentId));
        if (snapshot.alreadySucceeded()) {
            return snapshot.currentDetail();
        }

        // 2. Per-payment cooldown rate limit (429 PAYMENT_SYNC_TOO_SOON + Retry-After)
        syncRateLimiter.checkAndConsume(paymentId);

        // 3. External QueryDR network call strictly OUTSIDE any DB transaction or lock
        GatewayNotificationResult queryResult = paymentGateway.queryTransaction(new GatewayQueryRequest(
                null,
                snapshot.merchantReference(),
                snapshot.createdAt(),
                snapshot.orderInfo(),
                clientIpAddress
        ));
        if (queryResult == null || !queryResult.verifiedFor(snapshot.merchantReference())) {
            log.warn("Customer QueryDR verification failed for paymentId={} failure={}",
                    paymentId, queryResult == null ? "NO_RESPONSE" : queryResult.failure());
            throw PaymentException.gatewayUnavailable(
                    "Chưa thể xác minh kết quả thanh toán từ VNPay. Vui lòng thử lại sau.");
        }

        // 4. Shared atomic reconciliation under canonical lock order (Booking -> PaymentTransaction -> GatewayEvent)
        PaymentReconciliationService.ReconciliationResult reconciled =
                reconciliationService.reconcileVerifiedNotification(queryResult);
        if (reconciled.paymentDetail() != null) {
            return reconciled.paymentDetail();
        }

        return readOnlyTx.execute(status -> {
            PaymentTransaction refreshed = paymentRepository.findByIdWithBookingAndCustomer(paymentId)
                    .orElseThrow(() -> PaymentException.notFound("Không tìm thấy giao dịch thanh toán: " + paymentId));
            return paymentMapper.toDetailResponse(refreshed, paymentGateway.environment());
        });
    }

    private SyncSnapshot loadSyncSnapshot(Long customerId, Long paymentId) {
        customerAccessGuard.requireActiveCustomer(customerId);

        PaymentTransaction tx = paymentRepository.findByIdWithBookingAndCustomer(paymentId)
                .orElseThrow(() -> PaymentException.notFound("Không tìm thấy giao dịch thanh toán: " + paymentId));

        Booking booking = tx.getBooking();
        if (booking == null
                || booking.getCustomer() == null
                || !booking.getCustomer().getId().equals(customerId)) {
            throw PaymentException.forbidden("Bạn không có quyền đồng bộ giao dịch thanh toán này.");
        }

        if (tx.getStatus() == PaymentStatus.SUCCEEDED) {
            return new SyncSnapshot(
                    tx.getId(),
                    tx.getMerchantReference(),
                    tx.getCreatedAt(),
                    null,
                    true,
                    paymentMapper.toDetailResponse(tx, paymentGateway.environment())
            );
        }

        String bookingCode = booking.getBookingCode() != null && !booking.getBookingCode().isBlank()
                ? booking.getBookingCode()
                : ("BK" + booking.getId());
        String orderInfo = "Truy van giao dich don " + bookingCode;

        return new SyncSnapshot(
                tx.getId(),
                tx.getMerchantReference(),
                tx.getCreatedAt(),
                orderInfo,
                false,
                null
        );
    }
}
