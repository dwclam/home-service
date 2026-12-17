package com.homeservice.payment.service;

import com.homeservice.account.entity.Account;
import com.homeservice.admin.service.AdminAccountGuard;
import com.homeservice.audit.repository.AdminAuditLogRepository;
import com.homeservice.audit.service.AdminAuditLogService;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.notification.enums.NotificationType;
import com.homeservice.notification.service.NotificationService;
import com.homeservice.payment.dto.request.*;
import com.homeservice.payment.dto.response.AdminRefundDetailResponse;
import com.homeservice.payment.dto.response.AdminRefundSummaryResponse;
import com.homeservice.payment.entity.Refund;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundStatus;
import com.homeservice.payment.exception.PaymentException;
import com.homeservice.payment.gateway.vnpay.VnpayTimeUtil;
import com.homeservice.payment.mapper.AdminRefundMapper;
import com.homeservice.payment.repository.BookingRefundAccountRepository;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.repository.RefundRepository;
import com.homeservice.payment.repository.specification.RefundSpecification;
import com.homeservice.payment.util.BankAccountCryptoService;
import com.homeservice.payment.util.RefundTotals;
import lombok.RequiredArgsConstructor;
import org.hibernate.exception.ConstraintViolationException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AdminRefundService {
    private final AdminAccountGuard access;
    private final BookingRepository bookings;
    private final BookingRefundAccountRepository accounts;
    private final PaymentTransactionRepository payments;
    private final RefundRepository refunds;
    private final AdminAuditLogRepository audits;
    private final AdminAuditLogService auditService;
    private final AdminRefundMapper mapper;
    private final BankAccountCryptoService crypto;
    private final Clock clock;
    private NotificationService notificationService;

    @Autowired(required = false)
    public void setNotificationService(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @Transactional(readOnly = true)
    public PageResponse<AdminRefundSummaryResponse> list(Long adminId, AdminRefundSearchFilter filter) {
        access.requireActiveAdmin(adminId);
        var page = refunds.findAll(RefundSpecification.from(filter), PageRequest.of(filter.getPage(), filter.getSize(),
                Sort.by(Sort.Direction.DESC, "createdAt", "id")));
        return new PageResponse<>(page.stream().map(mapper::summary).toList(), page.getNumber(), page.getSize(),
                page.getTotalElements(), page.getTotalPages());
    }

    @Transactional(readOnly = true)
    public AdminRefundDetailResponse detail(Long adminId, Long refundId) {
        access.requireActiveAdmin(adminId);
        return detail(refunds.findWithDetailsById(refundId).orElseThrow(PaymentException::refundNotFound));
    }

    @Transactional
    public AdminRefundDetailResponse create(Long adminId, Long paymentId, AdminCreateRefundRequest input) {
        Account admin = access.requireActiveAdmin(adminId);
        if (paymentId == null || paymentId <= 0) {
            throw PaymentException.notFound("Không tìm thấy giao dịch thanh toán.");
        }
        Long bookingId = payments.findBookingIdById(paymentId)
                .orElseThrow(() -> PaymentException.notFound("Không tìm thấy giao dịch thanh toán."));
        lockBooking(bookingId);
        var account = accounts.findByBookingIdForUpdate(bookingId).orElseThrow(PaymentException::refundBankAccountMissing);
        var payment = payments.findByBookingIdForUpdate(bookingId).stream().filter(p -> p.getId().equals(paymentId))
                .findFirst().orElseThrow(() -> PaymentException.notFound("Không tìm thấy giao dịch thanh toán."));
        var previous = refunds.findByBookingIdForUpdate(bookingId).stream()
                .filter(r -> r.getPaymentTransaction().getId().equals(paymentId)).toList();
        if (payment.getStatus() != PaymentStatus.SUCCEEDED || payment.getAllocationStatus() == PaymentAllocationStatus.UNRESOLVED
                || payment.getRefundDueVnd() == null) {
            throw PaymentException.refundObligationUnresolved();
        }
        if (payment.getRefundDueVnd() <= 0) {
            throw PaymentException.refundNotRequired();
        }
        var totals = RefundTotals.from(previous);
        if (totals.hasOpenRefund()) {
            throw PaymentException.refundInProgress();
        }
        long remaining = payment.getRefundDueVnd() - totals.settledVnd();
        if (remaining <= 0) {
            throw PaymentException.refundNotRequired();
        }

        Instant now = clock.instant();
        var refund = new Refund();
        refund.setPaymentTransaction(payment);
        refund.setProcessor(payment.getProcessor());
        refund.setMerchantRefundReference(newReference(paymentId, now));
        refund.setAmountVnd(remaining);
        refund.setStatus(RefundStatus.PENDING);
        refund.setRequestedAt(now);
        refund.setCreatedAt(now);
        refund.setUpdatedAt(now);
        refund.setProcessedByAdmin(admin);
        refund.setBankNameSnapshot(account.getBankName());
        refund.setBankAccountNumberEncryptedSnapshot(account.getAccountNumberEncrypted());
        refund.setBankAccountHolderNameSnapshot(account.getAccountHolderName());
        refunds.saveAndFlush(refund);
        var changes = Map.of("bookingId", bookingId, "paymentTransactionId", paymentId, "amountVnd", remaining,
                "status", refund.getStatus(), "bankNameSnapshot", account.getBankName(),
                "maskedAccountNumberSnapshot", crypto.maskedEncryptedNumber(account.getAccountNumberEncrypted()),
                "accountHolderNameSnapshot", account.getAccountHolderName());
        String note = input == null ? null : input.getNote();
        record(admin, refund, "ADMIN_CREATE_REFUND", note, changes, now);
        return detail(refund);
    }

    @Transactional
    public AdminRefundDetailResponse confirm(Long adminId, Long refundId, AdminConfirmRefundRequest input) {
        Account admin = access.requireActiveAdmin(adminId);
        var locked = lockOpenRefund(refundId);
        Refund refund = locked.refund();
        Booking booking = locked.booking();
        String externalId = input.getExternalRefundId().strip();
        if (externalId.length() < 3 || externalId.length() > 150) {
            throw new IllegalArgumentException("Mã giao dịch sau khi bỏ khoảng trắng phải dài từ 3 đến 150 ký tự.");
        }
        if (!externalId.equals(maskInText(refund, externalId))) {
            throw new IllegalArgumentException("Mã giao dịch không được chứa số tài khoản nhận hoàn.");
        }
        if (refunds.findIdByProcessorAndExternalRefundId(refund.getProcessor(), externalId)
                .filter(id -> !id.equals(refundId)).isPresent()) {
            throw PaymentException.refundExternalIdConflict();
        }
        Instant now = clock.instant();
        var before = refund.getStatus();
        Long beforeTotal = booking.getRefundedVnd();
        refund.setStatus(RefundStatus.SUCCEEDED);
        refund.setSettledAmountVnd(refund.getAmountVnd());
        refund.setSettledAt(now);
        refund.setExternalRefundId(externalId);
        refund.setProcessingFeeVnd(input.getProcessingFeeVnd());
        refund.setProcessedByAdmin(admin);
        refund.setFailureCode(null);
        refund.setFailureReason(null);
        try {
            refunds.saveAndFlush(refund);
        } catch (DataIntegrityViolationException ex) {
            // Different bookings have independent locks. The unique index arbitrates a concurrent reuse.
            if (ex.getCause() instanceof ConstraintViolationException violation && violation.getConstraintName() != null
                    && violation.getConstraintName().toLowerCase(Locale.ROOT).contains("uk_refunds_processor_external_refund_id")) {
                throw PaymentException.refundExternalIdConflict();
            }
            throw ex;
        }
        long total = refunds.sumSucceededSettledAmountByBookingId(booking.getId());
        booking.setRefundedVnd(total);
        bookings.saveAndFlush(booking);

        var changes = new LinkedHashMap<String, Object>();
        changes.put("beforeStatus", before);
        changes.put("afterStatus", refund.getStatus());
        changes.put("settledAmountVnd", refund.getSettledAmountVnd());
        changes.put("externalRefundId", externalId);
        changes.put("beforeBookingRefundedVnd", beforeTotal);
        changes.put("afterBookingRefundedVnd", total);
        changes.put("maskedAccountNumberSnapshot", crypto.maskedEncryptedNumber(refund.getBankAccountNumberEncryptedSnapshot()));
        String reason = input.getNote() == null || input.getNote().isBlank()
                ? "Admin xác nhận đã chuyển khoản hoàn tiền thành công" : input.getNote();
        record(admin, refund, "ADMIN_CONFIRM_REFUND_SUCCEEDED", reason, changes, now);
        if (notificationService != null && booking.getCustomer() != null) {
            String formattedAmount = String.format("%,d đ", refund.getSettledAmountVnd() != null ? refund.getSettledAmountVnd() : 0L)
                    .replace(',', '.');
            notificationService.notifyUser(
                    booking.getCustomer().getId(),
                    NotificationType.REFUND_SETTLED,
                    "Hoàn tiền thành công cho đơn " + booking.getBookingCode(),
                    "Nestify đã chuyển khoản hoàn " + formattedAmount + " (mã GD: " + externalId + ").",
                    "/customer/payments?bookingId=" + booking.getId(),
                    "REFUND",
                    refund.getId()
            );
        }
        return detail(refund);
    }

    @Transactional
    public AdminRefundDetailResponse fail(Long adminId, Long refundId, AdminFailRefundRequest input) {
        Account admin = access.requireActiveAdmin(adminId);
        Refund refund = lockOpenRefund(refundId).refund();
        String reason = input.getReason().strip();
        if (reason.length() < 10 || reason.length() > 500) {
            throw new IllegalArgumentException("Lý do sau khi bỏ khoảng trắng phải dài từ 10 đến 500 ký tự.");
        }
        var before = refund.getStatus();
        refund.setStatus(RefundStatus.FAILED);
        refund.setFailureCode(input.getFailureCode());
        refund.setFailureReason(maskInText(refund, reason));
        refund.setProcessedByAdmin(admin);
        refunds.saveAndFlush(refund);
        record(admin, refund, "ADMIN_MARK_REFUND_FAILED", reason, Map.of("beforeStatus", before,
                "afterStatus", refund.getStatus(), "failureCode", refund.getFailureCode()), clock.instant());
        return detail(refund);
    }

    private record LockedRefund(Booking booking, Refund refund) {}

    private LockedRefund lockOpenRefund(Long refundId) {
        if (refundId == null || refundId <= 0) {
            throw PaymentException.refundNotFound();
        }
        Long bookingId = refunds.findBookingIdById(refundId).orElseThrow(PaymentException::refundNotFound);
        Booking booking = lockBooking(bookingId);
        payments.findByBookingIdForUpdate(bookingId);
        Refund refund = refunds.findByBookingIdForUpdate(bookingId).stream().filter(r -> r.getId().equals(refundId))
                .findFirst().orElseThrow(PaymentException::refundNotFound);
        if (!refund.getStatus().isOpen()) {
            throw PaymentException.refundStatusConflict();
        }
        return new LockedRefund(booking, refund);
    }

    private Booking lockBooking(Long bookingId) {
        return bookings.findByIdForUpdate(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt lịch."));
    }

    private String newReference(Long paymentId, Instant now) {
        String prefix = "NR" + VnpayTimeUtil.formatTimestamp(now) + "P" + paymentId + "R";
        String reference;
        do {
            reference = prefix + UUID.randomUUID().toString().substring(0, 8);
        } while (refunds.findByMerchantRefundReference(reference).isPresent());
        return reference;
    }

    private void record(Account admin, Refund refund, String action, String reason, Map<String, ?> changes, Instant now) {
        auditService.record(admin, action, "REFUND", refund.getId().toString(),
                maskInText(refund, reason == null ? null : reason.strip()), changes, now);
    }

    private String maskInText(Refund refund, String text) {
        if (text == null || refund.getBankAccountNumberEncryptedSnapshot() == null) {
            return text;
        }
        String number = crypto.decrypt(refund.getBankAccountNumberEncryptedSnapshot());
        // Account numbers are ASCII alphanumeric. Also mask numbers pasted with spaces.
        String pattern = String.join("\\s*", number.split(""));
        return text.replaceAll("(?iU)" + pattern, BankAccountCryptoService.mask(number));
    }

    private AdminRefundDetailResponse detail(Refund refund) {
        var result = mapper.detail(refund);
        result.setAuditLogs(audits.findByEntityTypeAndEntityIdOrderByCreatedAtDesc("REFUND", refund.getId().toString())
                .stream().map(mapper::toAuditLog).toList());
        return result;
    }
}
