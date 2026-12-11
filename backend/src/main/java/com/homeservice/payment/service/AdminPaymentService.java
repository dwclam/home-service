package com.homeservice.payment.service;

import com.homeservice.account.entity.Account;
import com.homeservice.admin.service.AdminAccountGuard;
import com.homeservice.audit.entity.AdminAuditLog;
import com.homeservice.audit.repository.AdminAuditLogRepository;
import com.homeservice.audit.service.AdminAuditLogService;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.booking.service.BookingExpirationService;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.payment.dto.request.AdminGatewayEventSearchFilter;
import com.homeservice.payment.dto.request.AdminPaymentSearchFilter;
import com.homeservice.payment.dto.response.AdminGatewayEventResponse;
import com.homeservice.payment.dto.response.AdminPaymentDetailResponse;
import com.homeservice.payment.dto.response.AdminPaymentSummaryResponse;
import com.homeservice.payment.dto.response.AdminRefundSummaryResponse;
import com.homeservice.payment.dto.response.PaymentAuditLogResponse;
import com.homeservice.payment.entity.GatewayEvent;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.entity.Refund;
import com.homeservice.payment.enums.GatewayEventProcessingStatus;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundStatus;
import com.homeservice.payment.exception.PaymentException;
import com.homeservice.payment.gateway.GatewayNotificationResult;
import com.homeservice.payment.gateway.GatewayQueryRequest;
import com.homeservice.payment.gateway.PaymentGateway;
import com.homeservice.payment.repository.GatewayEventRepository;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.repository.RefundRepository;
import com.homeservice.payment.repository.specification.GatewayEventSpecification;
import com.homeservice.payment.repository.specification.PaymentTransactionSpecification;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** UC46: read gateway evidence and reconcile it; never manufacture a successful payment. */
@Service
public class AdminPaymentService {

    private record SyncSnapshot(String merchantReference, Instant createdAt, String bookingCode,
                                AdminPaymentDetailResponse completedDetail) { }

    private final AdminAccountGuard adminAccountGuard;
    private final BookingRepository bookingRepository;
    private final PaymentTransactionRepository paymentRepository;
    private final GatewayEventRepository gatewayEventRepository;
    private final RefundRepository refundRepository;
    private final AdminAuditLogRepository auditLogRepository;
    private final AdminAuditLogService auditLogService;
    private final ManualPaymentResolution manualResolution;
    private final PaymentGateway paymentGateway;
    private final PaymentSyncRateLimiter syncRateLimiter;
    private final PaymentReconciliationService reconciliationService;
    private final BookingExpirationService bookingExpirationService;
    private final ObjectMapper json;
    private final Clock clock;
    private final TransactionTemplate readOnlyTx;
    private final TransactionTemplate writeTx;

    public AdminPaymentService(AdminAccountGuard adminAccountGuard, BookingRepository bookingRepository,
                               PaymentTransactionRepository paymentRepository, GatewayEventRepository gatewayEventRepository,
                               RefundRepository refundRepository, AdminAuditLogRepository auditLogRepository,
                               AdminAuditLogService auditLogService, ManualPaymentResolution manualResolution, PaymentGateway paymentGateway,
                               PaymentSyncRateLimiter syncRateLimiter, PaymentReconciliationService reconciliationService,
                               BookingExpirationService bookingExpirationService, ObjectMapper json, Clock clock,
                               PlatformTransactionManager transactionManager) {
        this.adminAccountGuard = adminAccountGuard;
        this.bookingRepository = bookingRepository;
        this.paymentRepository = paymentRepository;
        this.gatewayEventRepository = gatewayEventRepository;
        this.refundRepository = refundRepository;
        this.auditLogRepository = auditLogRepository;
        this.auditLogService = auditLogService;
        this.manualResolution = manualResolution;
        this.paymentGateway = paymentGateway;
        this.syncRateLimiter = syncRateLimiter;
        this.reconciliationService = reconciliationService;
        this.bookingExpirationService = bookingExpirationService;
        this.json = json;
        this.clock = clock;
        this.readOnlyTx = new TransactionTemplate(transactionManager);
        this.readOnlyTx.setReadOnly(true);
        this.writeTx = new TransactionTemplate(transactionManager);
    }

    @Transactional(readOnly = true)
    public PageResponse<AdminPaymentSummaryResponse> listPaymentsForAdmin(Long adminId, AdminPaymentSearchFilter filter) {
        adminAccountGuard.requireActiveAdmin(adminId);
        Page<PaymentTransaction> page = paymentRepository.findAll(PaymentTransactionSpecification.from(filter),
                PageRequest.of(filter.getPage(), filter.getSize(), Sort.by(Sort.Direction.DESC, "createdAt", "id")));
        Map<Long, List<Refund>> refunds = loadRefunds(page.getContent());
        List<AdminPaymentSummaryResponse> items = page.getContent().stream().map(tx -> {
            AdminPaymentSummaryResponse response = new AdminPaymentSummaryResponse();
            populateSummary(response, tx, refunds.getOrDefault(tx.getId(), List.of()));
            return response;
        }).toList();
        return new PageResponse<>(items, page.getNumber(), page.getSize(), page.getTotalElements(), page.getTotalPages());
    }

    @Transactional(readOnly = true)
    public AdminPaymentDetailResponse getPaymentDetailForAdmin(Long adminId, Long paymentId) {
        adminAccountGuard.requireActiveAdmin(adminId);
        return loadPaymentDetail(paymentId);
    }

    @Transactional(readOnly = true)
    public PageResponse<AdminGatewayEventResponse> listGatewayEventsForAdmin(Long adminId, AdminGatewayEventSearchFilter filter) {
        adminAccountGuard.requireActiveAdmin(adminId);
        Page<GatewayEvent> page = gatewayEventRepository.findAll(GatewayEventSpecification.from(filter),
                PageRequest.of(filter.getPage(), filter.getSize(), Sort.by(Sort.Direction.DESC, "receivedAt", "id")));
        return new PageResponse<>(page.getContent().stream().map(this::toGatewayEvent).toList(),
                page.getNumber(), page.getSize(), page.getTotalElements(), page.getTotalPages());
    }

    // No outer transaction: HTTP must run after the snapshot transaction has closed.
    public AdminPaymentDetailResponse syncPaymentForAdmin(Long adminId, Long paymentId, String clientIpAddress) {
        SyncSnapshot snapshot = readOnlyTx.execute(status -> {
            adminAccountGuard.requireActiveAdmin(adminId);
            requirePaymentId(paymentId);
            if (!paymentGateway.isEnabled()) {
                throw PaymentException.gatewayDisabled("Cổng thanh toán VNPay hiện đang tắt trên môi trường này.");
            }
            PaymentTransaction tx = findPayment(paymentId);
            return new SyncSnapshot(tx.getMerchantReference(), tx.getCreatedAt(),
                    tx.getBooking().getBookingCode(),
                    tx.getStatus() == PaymentStatus.SUCCEEDED ? loadPaymentDetail(paymentId) : null);
        });
        if (snapshot.completedDetail() != null) {
            return snapshot.completedDetail();
        }
        syncRateLimiter.checkAndConsume(paymentId);
        GatewayNotificationResult queryResult = paymentGateway.queryTransaction(new GatewayQueryRequest(
                null, snapshot.merchantReference(), snapshot.createdAt(),
                "Admin doi soat giao dich don " + snapshot.bookingCode(), clientIpAddress));
        if (queryResult == null || !queryResult.verifiedFor(snapshot.merchantReference())) {
            throw PaymentException.gatewayUnavailable("Phản hồi truy vấn trạng thái từ VNPay không hợp lệ, vui lòng thử lại sau.");
        }
        return writeTx.execute(status -> {
            Account admin = adminAccountGuard.requireActiveAdmin(adminId);
            var locked = reconciliationService.lockPayment(snapshot.merchantReference());
            if (locked == null || !paymentId.equals(locked.target().getId())) {
                throw PaymentException.notFound("Không tìm thấy giao dịch thanh toán: " + paymentId);
            }
            PaymentTransaction current = locked.target();
            Map<String, Object> before = paymentState(current.getStatus(), current.getAllocationStatus());
            var result = reconciliationService.reconcileLockedNotification(locked, queryResult);
            Map<String, Object> changes = new LinkedHashMap<>();
            changes.put("before", before);
            changes.put("after", paymentState(current.getStatus(), current.getAllocationStatus()));
            changes.put("gatewayOutcome", queryResult.outcome().name());
            changes.put("reconciliationStatus", result.status().name());
            auditLogService.record(admin, "ADMIN_SYNC_PAYMENT", "PAYMENT_TRANSACTION", String.valueOf(paymentId),
                    "Admin chủ động đồng bộ QueryDR", changes, clock.instant());
            return loadPaymentDetail(paymentId);
        });
    }

    public AdminGatewayEventResponse reprocessGatewayEventForAdmin(Long adminId, Long eventId) {
        var prepared = readOnlyTx.execute(status -> {
            adminAccountGuard.requireActiveAdmin(adminId);
            return reconciliationService.prepareReprocess(eventId);
        });
        return writeTx.execute(status -> {
            Account admin = adminAccountGuard.requireActiveAdmin(adminId);
            var processing = reconciliationService.reprocessInTransaction(prepared);
            if (processing.before() == GatewayEventProcessingStatus.APPLIED) {
                throw PaymentException.gatewayEventReprocessNotAllowed("Sự kiện cổng này đã ở trạng thái APPLIED.");
            }
            GatewayEvent current = processing.event();
            var result = processing.result();
            Map<String, Object> changes = new LinkedHashMap<>();
            changes.put("beforeProcessingStatus", processing.before().name());
            changes.put("afterProcessingStatus", current.getProcessingStatus().name());
            changes.put("reconciliationStatus", result.status().name());
            changes.put("paymentTransactionId", result.paymentId());
            auditLogService.record(admin, "ADMIN_REPROCESS_GATEWAY_EVENT", "GATEWAY_EVENT", String.valueOf(eventId),
                    "Admin chủ động xử lý lại sự kiện cổng", changes, clock.instant());
            return toGatewayEvent(current);
        });
    }

    public AdminPaymentDetailResponse resolveUnknownPaymentAsFailed(Long adminId, Long paymentId, String reason) {
        return writeTx.execute(status -> {
            Account admin = adminAccountGuard.requireActiveAdmin(adminId);
            requirePaymentId(paymentId);
            String trimmedReason = reason == null ? "" : reason.trim();
            if (trimmedReason.length() < 10 || trimmedReason.length() > 500) {
                throw new IllegalArgumentException("Lý do đối soát sau khi cắt khoảng trắng phải từ 10 đến 500 ký tự.");
            }
            // Scalar projection ONLY before locking. Do not cache an unlocked PaymentTransaction.
            Long bookingId = paymentRepository.findBookingIdById(paymentId)
                    .orElseThrow(() -> PaymentException.notFound("Không tìm thấy giao dịch thanh toán: " + paymentId));
            Booking booking = bookingRepository.findByIdForUpdate(bookingId)
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt lịch: " + bookingId));
            PaymentTransaction target = paymentRepository.findByBookingIdForUpdate(bookingId).stream()
                    .filter(tx -> tx.getId().equals(paymentId)).findFirst()
                    .orElseThrow(() -> PaymentException.notFound("Không tìm thấy giao dịch thanh toán: " + paymentId));
            if (target.getStatus() == PaymentStatus.SUCCEEDED) {
                throw PaymentException.resolutionNotAllowed("Không được phép đóng hoặc sửa chứng từ giao dịch đã thu tiền thành công (SUCCEEDED).");
            }
            if (target.getStatus() != PaymentStatus.UNKNOWN) {
                throw PaymentException.resolutionNotAllowed("Chỉ được phép đóng thủ công giao dịch đang treo ở trạng thái UNKNOWN. Trạng thái hiện tại: " + target.getStatus());
            }
            Map<String, Object> before = resolutionState(target);
            target.setStatus(PaymentStatus.FAILED);
            String previousReason = target.getFailureReason();
            String label = "Admin đã đóng UNKNOWN thành FAILED sau đối soát.";
            target.setFailureReason(previousReason == null || previousReason.isBlank()
                    ? label : label + " Lý do trước đó: " + previousReason);
            Instant now = clock.instant();
            List<Long> resolvedEvents = manualResolution.closeReviewedEvents(target, now);
            paymentRepository.saveAndFlush(target);
            bookingExpirationService.expireIfOverdueInCurrentTransaction(booking, now);
            auditLogService.record(admin, ManualPaymentResolution.ACTION, ManualPaymentResolution.ENTITY_TYPE, String.valueOf(paymentId),
                    trimmedReason, Map.of("before", before, "after", resolutionState(target), "bookingId", bookingId,
                            ManualPaymentResolution.EVENT_IDS, resolvedEvents), now);
            return loadPaymentDetail(paymentId);
        });
    }

    private AdminPaymentDetailResponse loadPaymentDetail(Long paymentId) {
        requirePaymentId(paymentId);
        PaymentTransaction tx = findPayment(paymentId);
        List<Refund> refunds = loadRefunds(List.of(tx)).getOrDefault(paymentId, List.of());
        AdminPaymentDetailResponse response = new AdminPaymentDetailResponse();
        populateSummary(response, tx, refunds);
        response.setRemainingRefundVnd(tx.getRefundDueVnd() == null ? null : tx.getRefundDueVnd() - response.getRefundedAmountVnd());
        response.setRefunds(refunds.stream().map(this::toRefund).toList());
        response.setGatewayEvents(gatewayEventRepository.findRelatedToPayment(paymentId, tx.getProcessor(), tx.getMerchantReference())
                .stream().map(this::toGatewayEvent).toList());
        response.setAuditLogs(auditLogRepository.findByEntityTypeAndEntityIdOrderByCreatedAtDesc("PAYMENT_TRANSACTION", String.valueOf(paymentId))
                .stream().map(this::toAuditLog).toList());
        return response;
    }

    private Map<Long, List<Refund>> loadRefunds(List<PaymentTransaction> payments) {
        if (payments.isEmpty()) {
            return Map.of();
        }
        return refundRepository.findByPaymentTransactionIdInOrderByCreatedAtAsc(payments.stream().map(PaymentTransaction::getId).toList())
                .stream().collect(Collectors.groupingBy(refund -> refund.getPaymentTransaction().getId()));
    }

    private void populateSummary(AdminPaymentSummaryResponse response, PaymentTransaction tx, List<Refund> refunds) {
        Booking booking = tx.getBooking();
        Account customer = booking.getCustomer();
        response.setId(tx.getId());
        response.setBookingId(booking.getId());
        response.setBookingCode(booking.getBookingCode());
        response.setBookingStatus(booking.getStatus());
        response.setCustomerId(customer == null ? null : customer.getId());
        response.setCustomerEmail(customer == null ? null : customer.getEmail());
        response.setCustomerDisplayName(customer == null ? null : customer.getDisplayName());
        response.setKind(tx.getKind());
        response.setProcessor(tx.getProcessor());
        response.setMerchantReference(tx.getMerchantReference());
        response.setExternalTransactionId(tx.getExternalTransactionId());
        response.setExpectedAmountVnd(tx.getExpectedAmountVnd());
        response.setReceivedAmountVnd(tx.getReceivedAmountVnd());
        response.setProcessingFeeVnd(tx.getProcessingFeeVnd());
        response.setStatus(tx.getStatus());
        response.setAllocationStatus(tx.getAllocationStatus());
        response.setRefundDueVnd(tx.getRefundDueVnd());
        response.setRefundedAmountVnd(refunds.stream().filter(refund -> refund.getStatus() == RefundStatus.SUCCEEDED)
                .mapToLong(refund -> refund.getSettledAmountVnd() == null ? 0L : refund.getSettledAmountVnd()).sum());
        response.setHasPendingRefund(refunds.stream().anyMatch(refund -> refund.getStatus() == RefundStatus.PENDING || refund.getStatus() == RefundStatus.UNKNOWN));
        response.setRefundReason(tx.getRefundReason());
        response.setExpiresAt(tx.getExpiresAt());
        response.setGatewayPaidAt(tx.getGatewayPaidAt());
        response.setSucceededAt(tx.getSucceededAt());
        response.setFailureReason(tx.getFailureReason());
        response.setCreatedAt(tx.getCreatedAt());
        response.setUpdatedAt(tx.getUpdatedAt());
    }

    private AdminRefundSummaryResponse toRefund(Refund refund) {
        AdminRefundSummaryResponse response = new AdminRefundSummaryResponse();
        response.setId(refund.getId());
        response.setProcessor(refund.getProcessor());
        response.setMerchantRefundReference(refund.getMerchantRefundReference());
        response.setExternalRefundId(refund.getExternalRefundId());
        response.setAmountVnd(refund.getAmountVnd());
        response.setSettledAmountVnd(refund.getSettledAmountVnd());
        response.setProcessingFeeVnd(refund.getProcessingFeeVnd());
        response.setStatus(refund.getStatus());
        response.setRequestedAt(refund.getRequestedAt());
        response.setSettledAt(refund.getSettledAt());
        response.setProcessedByAdminId(refund.getProcessedByAdmin() == null ? null : refund.getProcessedByAdmin().getId());
        response.setProcessedByAdminEmail(refund.getProcessedByAdmin() == null ? null : refund.getProcessedByAdmin().getEmail());
        response.setFailureReason(refund.getFailureReason());
        response.setCreatedAt(refund.getCreatedAt());
        response.setUpdatedAt(refund.getUpdatedAt());
        return response;
    }

    private AdminGatewayEventResponse toGatewayEvent(GatewayEvent event) {
        AdminGatewayEventResponse response = new AdminGatewayEventResponse();
        response.setId(event.getId());
        response.setProcessor(event.getProcessor());
        response.setEventKey(event.getEventKey());
        response.setEventType(event.getEventType());
        response.setPaymentTransactionId(event.getPaymentTransaction() == null ? null : event.getPaymentTransaction().getId());
        response.setRefundId(event.getRefund() == null ? null : event.getRefund().getId());
        response.setMerchantReference(event.getMerchantReference());
        response.setExternalReference(event.getExternalReference());
        response.setProcessingStatus(event.getProcessingStatus());
        response.setReceivedAt(event.getReceivedAt());
        response.setProcessedAt(event.getProcessedAt());
        response.setProcessingError(event.getProcessingError());
        response.setVerifiedPayload(event.getVerifiedPayload());
        response.setCreatedAt(event.getCreatedAt());
        response.setUpdatedAt(event.getUpdatedAt());
        return response;
    }

    private PaymentAuditLogResponse toAuditLog(AdminAuditLog audit) {
        PaymentAuditLogResponse response = new PaymentAuditLogResponse();
        response.setId(audit.getId());
        response.setAdminId(audit.getAdmin() == null ? null : audit.getAdmin().getId());
        response.setAdminDisplayName(audit.getAdmin() == null ? null : audit.getAdmin().getDisplayName());
        response.setAction(audit.getAction());
        response.setReason(audit.getReason());
        response.setChanges(audit.getChanges() == null ? null : json.readTree(audit.getChanges()));
        response.setCreatedAt(audit.getCreatedAt());
        return response;
    }

    private PaymentTransaction findPayment(Long paymentId) {
        return paymentRepository.findByIdWithBookingAndCustomer(paymentId)
                .orElseThrow(() -> PaymentException.notFound("Không tìm thấy giao dịch thanh toán: " + paymentId));
    }

    private void requirePaymentId(Long paymentId) {
        if (paymentId == null || paymentId <= 0) {
            throw PaymentException.notFound("Không tìm thấy giao dịch thanh toán.");
        }
    }

    private Map<String, Object> paymentState(PaymentStatus status, PaymentAllocationStatus allocation) {
        Map<String, Object> state = new LinkedHashMap<>();
        state.put("status", status == null ? null : status.name());
        state.put("allocationStatus", allocation == null ? null : allocation.name());
        return state;
    }

    private Map<String, Object> resolutionState(PaymentTransaction tx) {
        Map<String, Object> state = new LinkedHashMap<>();
        state.put("status", tx.getStatus().name());
        state.put("failureReason", tx.getFailureReason());
        state.put("externalTransactionId", tx.getExternalTransactionId());
        return state;
    }
}
