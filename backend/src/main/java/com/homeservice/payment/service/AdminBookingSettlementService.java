package com.homeservice.payment.service;

import com.homeservice.account.entity.Account;
import com.homeservice.admin.service.AdminAccountGuard;
import com.homeservice.audit.service.AdminAuditLogService;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.entity.BookingStatusHistory;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.enums.SettlementStatus;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.booking.repository.BookingStatusHistoryRepository;
import com.homeservice.booking.service.BookingExpirationService;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.common.enums.ActorType;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.DataConflictException;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.payment.dto.response.AdminBookingSettlementResponse;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.entity.Refund;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.repository.PayoutRepository;
import com.homeservice.payment.repository.RefundRepository;
import com.homeservice.payment.util.MoneyMath;
import com.homeservice.payment.util.PaymentTotals;
import com.homeservice.payment.util.RefundTotals;
import com.homeservice.support.enums.ComplaintStatus;
import com.homeservice.support.repository.ComplaintRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static com.homeservice.booking.service.AdminBookingService.ENTITY_TYPE_BOOKING;

@Service
@RequiredArgsConstructor
public class AdminBookingSettlementService {
    private static final Set<BookingStatus> TERMINAL = Set.of(BookingStatus.COMPLETED, BookingStatus.CANCELLED,
            BookingStatus.REJECTED, BookingStatus.EXPIRED);
    private static final List<ComplaintStatus> OPEN_COMPLAINTS = List.of(ComplaintStatus.OPEN, ComplaintStatus.IN_REVIEW);

    private final AdminAccountGuard admins;
    private final BookingRepository bookings;
    private final PaymentTransactionRepository payments;
    private final RefundRepository refunds;
    private final PayoutRepository payouts;
    private final ComplaintRepository complaints;
    private final BookingExpirationService expiration;
    private final BookingStatusHistoryRepository history;
    private final AdminAuditLogService audit;
    private final Clock clock;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public AdminBookingSettlementResponse detail(Long adminId, Long bookingId) {
        admins.requireActiveAdmin(adminId);
        if (bookingId <= 0) {
            throw notFound();
        }
        Booking booking = bookings.findById(bookingId).orElseThrow(this::notFound);
        var receipts = payments.findByBookingIdOrderByCreatedAtAsc(bookingId);
        var paymentIds = receipts.stream().map(PaymentTransaction::getId).toList();
        var refundRows = refunds.findByPaymentTransactionIdInOrderByCreatedAtAsc(paymentIds);
        return review(booking, receipts, refundRows, payouts.existsByBookingId(bookingId));
    }

    @Transactional
    public StandardResponse<AdminBookingSettlementResponse> finalizeSettlement(Long adminId, Long bookingId, String note) {
        Account admin = admins.requireActiveAdmin(adminId);
        Booking booking = bookings.findByIdForUpdate(bookingId).orElseThrow(this::notFound);
        Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
        expiration.expireIfOverdueInCurrentTransaction(booking, now);
        var receipts = payments.findByBookingIdForUpdate(bookingId);
        var refundRows = refunds.findByBookingIdForUpdate(bookingId);
        boolean hasPayout = !payouts.findByBookingIdForUpdate(bookingId).isEmpty();
        var view = review(booking, receipts, refundRows, hasPayout);
        if (booking.getSettlementStatus() == SettlementStatus.FINALIZED) {
            return StandardResponse.success("Đơn đặt lịch đã được chốt đối soát", view);
        }
        if (!view.isCanFinalize()) {
            throw new DataConflictException("Chưa đủ điều kiện chốt đối soát: " + String.join(" ", view.getBlockingReasons()));
        }

        var before = snapshot(booking);
        String cleanNote = note == null || note.isBlank() ? null : note.trim();
        booking.setGrossCollectedVnd(view.getComputedGrossCollectedVnd());
        booking.setRefundedVnd(view.getComputedRefundedVnd());
        booking.setNetRetainedVnd(view.getComputedNetRetainedVnd());
        booking.setPlatformFeeVnd(view.getComputedPlatformFeeVnd());
        booking.setProviderDueVnd(view.getComputedProviderDueVnd());
        booking.setSettlementStatus(SettlementStatus.FINALIZED);
        booking.setSettlementNote(cleanNote);
        booking.setSettledAt(now);
        booking.setSettledByAdmin(admin);
        saveAndAudit(booking, admin, "FINALIZE_SETTLEMENT", before, now);
        populateStoredState(view, booking);
        return StandardResponse.success("Đã chốt đối soát đơn đặt lịch thành công", view);
    }

    @Transactional
    public AdminBookingSettlementResponse reopenSettlement(Long adminId, Long bookingId, String reason) {
        Account admin = admins.requireActiveAdmin(adminId);
        String cleanReason = reason.trim();
        if (cleanReason.length() < 5) {
            throw new BusinessException("Lý do thu hồi chốt đối soát phải từ 5 đến 500 ký tự.");
        }
        Booking booking = bookings.findByIdForUpdate(bookingId).orElseThrow(this::notFound);
        var receipts = payments.findByBookingIdForUpdate(bookingId);
        var refundRows = refunds.findByBookingIdForUpdate(bookingId);
        boolean hasPayout = !payouts.findByBookingIdForUpdate(bookingId).isEmpty();
        if (!hasFinalizedSnapshot(booking)) {
            throw new DataConflictException("Đơn đặt lịch chưa được chốt đối soát nên không cần thu hồi bản chốt.");
        }
        if (hasPayout) {
            throw new DataConflictException("Đơn đặt lịch đã phát sinh lệnh chi trả cho Nhà cung cấp, không được phép thu hồi bản chốt đối soát.");
        }
        var before = snapshot(booking);
        booking.setSettlementStatus(SettlementStatus.DRAFT);
        booking.setSettlementNote(cleanReason);
        booking.setSettledAt(null);
        booking.setSettledByAdmin(null);
        booking.setGrossCollectedVnd(null);
        booking.setRefundedVnd(RefundTotals.from(refundRows).settledVnd());
        booking.setNetRetainedVnd(null);
        booking.setPlatformFeeVnd(null);
        booking.setProviderDueVnd(null);
        saveAndAudit(booking, admin, "REOPEN_SETTLEMENT", before, clock.instant().truncatedTo(ChronoUnit.MICROS));
        return review(booking, receipts, refundRows, hasPayout);
    }

    private AdminBookingSettlementResponse review(Booking booking, List<PaymentTransaction> receipts,
                                                  List<Refund> refundRows, boolean hasPayout) {
        PaymentTotals paid = PaymentTotals.from(receipts);
        RefundTotals returns = RefundTotals.from(refundRows);
        long openComplaints = complaints.countByBookingIdAndStatusIn(booking.getId(), OPEN_COMPLAINTS);
        int percent = booking.getPlatformFeePercent() == null ? 20 : booking.getPlatformFeePercent();
        long net = paid.paidVnd() - returns.settledVnd();
        Long remaining = paid.refundDueVnd() == null ? null : Math.max(0L, paid.refundDueVnd() - returns.settledVnd());
        var view = new AdminBookingSettlementResponse();
        view.setBookingId(booking.getId());
        view.setBookingCode(booking.getBookingCode());
        view.setBookingStatus(booking.getStatus());
        view.setTotalAmountVnd(booking.getTotalAmountVnd());
        view.setPlatformFeePercent(percent);
        view.setComputedGrossCollectedVnd(paid.paidVnd());
        view.setComputedRefundedVnd(returns.settledVnd());
        view.setComputedTotalRefundDueVnd(paid.refundDueVnd());
        view.setComputedRemainingRefundVnd(remaining);
        view.setComputedNetRetainedVnd(net);
        if (net >= 0) {
            long fee = MoneyMath.percentageHalfUp(net, percent);
            view.setComputedPlatformFeeVnd(fee);
            view.setComputedProviderDueVnd(net - fee);
        }
        view.setHasPayout(hasPayout);
        view.setUnresolvedComplaintCount(openComplaints);
        List<String> reasons = blockingReasons(booking, receipts, paid, returns, remaining, openComplaints);
        // An excess on one receipt can conceal a shortfall on another in the booking total.
        if (paid.refundDueVnd() != null && returns.settledVnd() <= paid.refundDueVnd()) {
            var byPayment = refundRows.stream().collect(Collectors.groupingBy(Refund::getPaymentTransaction));
            byPayment.forEach((payment, attempts) -> {
                if (payment.getRefundDueVnd() != null && RefundTotals.from(attempts).settledVnd() > payment.getRefundDueVnd()) {
                    reasons.add("Giao dịch thu " + payment.getId() + " đã được hoàn vượt nghĩa vụ riêng; cần đối chiếu lại.");
                }
            });
        }
        view.setBlockingReasons(reasons);
        populateStoredState(view, booking);
        return view;
    }

    private List<String> blockingReasons(Booking booking, List<PaymentTransaction> receipts, PaymentTotals paid,
                                         RefundTotals returns, Long remaining, long openComplaints) {
        List<String> reasons = new ArrayList<>();
        if (booking.getSettlementStatus() == SettlementStatus.ON_HOLD) {
            reasons.add("Đơn đặt lịch đang ở trạng thái tạm giữ đối soát (ON_HOLD).");
        }
        if (!TERMINAL.contains(booking.getStatus())) {
            reasons.add("Đơn đặt lịch chưa ở trạng thái kết thúc (trạng thái hiện tại: " + booking.getStatus() + ").");
        }
        if (booking.getStatus() == BookingStatus.COMPLETED) {
            if (!paid.depositPaid()) {
                reasons.add("Đơn hoàn thành nhưng chưa ghi nhận khoản đặt cọc hợp lệ (DEPOSIT APPLIED).");
            }
            if (!paid.balancePaid()) {
                reasons.add("Đơn hoàn thành nhưng khách hàng chưa thanh toán đủ 70% phần còn lại (BALANCE APPLIED).");
            }
            long applied = receipts.stream().filter(p -> p.getStatus() == PaymentStatus.SUCCEEDED
                            && p.getAllocationStatus() == PaymentAllocationStatus.APPLIED && p.getReceivedAmountVnd() != null)
                    .mapToLong(PaymentTransaction::getReceivedAmountVnd).sum();
            if (applied != booking.getTotalAmountVnd()) {
                reasons.add("Tổng tiền áp dụng vào nghĩa vụ đơn không khớp tổng giá trị hợp đồng.");
            }
        }
        if (paid.hasOpenPayment()) {
            reasons.add("Đơn đang có giao dịch thanh toán chờ xác minh (CREATED/PENDING/UNKNOWN). Vui lòng đồng bộ hoặc đối soát trước khi chốt.");
        } else if (paid.refundDueVnd() == null) {
            reasons.add("Đơn có giao dịch thu chưa xác định xong phân bổ hoặc nghĩa vụ hoàn tiền (UNRESOLVED).");
        }
        if (returns.hasOpenRefund()) {
            reasons.add("Đơn đang có lệnh hoàn tiền chờ xử lý (PENDING/UNKNOWN).");
        }
        if (remaining != null && remaining > 0) {
            reasons.add("Đơn còn nghĩa vụ hoàn tiền cho khách chưa hoàn tất (" + remaining + " VND).");
        }
        if (returns.settledVnd() > paid.paidVnd() || (paid.refundDueVnd() != null && returns.settledVnd() > paid.refundDueVnd())) {
            reasons.add("Tổng tiền đã hoàn vượt quá nghĩa vụ hoàn hoặc tổng thực thu; cần kiểm tra ngoại lệ.");
        }
        if (openComplaints > 0) {
            reasons.add("Đơn đang có " + openComplaints + " khiếu nại chưa xử lý xong (OPEN/IN_REVIEW).");
        }
        return reasons;
    }

    private void populateStoredState(AdminBookingSettlementResponse view, Booking booking) {
        view.setSettlementStatus(booking.getSettlementStatus());
        view.setSettlementNote(booking.getSettlementNote());
        view.setSettledAt(booking.getSettledAt());
        view.setSettledByAdminId(booking.getSettledByAdmin() == null ? null : booking.getSettledByAdmin().getId());
        view.setGrossCollectedVnd(booking.getGrossCollectedVnd());
        view.setRefundedVnd(booking.getRefundedVnd());
        view.setNetRetainedVnd(booking.getNetRetainedVnd());
        view.setPlatformFeeVnd(booking.getPlatformFeeVnd());
        view.setProviderDueVnd(booking.getProviderDueVnd());
        view.setCanFinalize(booking.getSettlementStatus() == SettlementStatus.DRAFT && view.getBlockingReasons().isEmpty());
        view.setCanReopen(hasFinalizedSnapshot(booking) && !view.isHasPayout());
    }

    private boolean hasFinalizedSnapshot(Booking booking) {
        return booking.getSettlementStatus() == SettlementStatus.FINALIZED
                || (booking.getSettlementStatus() == SettlementStatus.ON_HOLD && booking.getSettledAt() != null);
    }

    private Map<String, Object> snapshot(Booking booking) {
        var state = new LinkedHashMap<String, Object>();
        state.put("settlementStatus", booking.getSettlementStatus());
        state.put("settlementNote", booking.getSettlementNote());
        state.put("settledAt", booking.getSettledAt());
        state.put("settledByAdminId", booking.getSettledByAdmin() == null ? null : booking.getSettledByAdmin().getId());
        state.put("grossCollectedVnd", booking.getGrossCollectedVnd());
        state.put("refundedVnd", booking.getRefundedVnd());
        state.put("netRetainedVnd", booking.getNetRetainedVnd());
        state.put("platformFeeVnd", booking.getPlatformFeeVnd());
        state.put("providerDueVnd", booking.getProviderDueVnd());
        return state;
    }

    private void saveAndAudit(Booking booking, Account admin, String action, Map<String, Object> before, Instant now) {
        bookings.saveAndFlush(booking);
        String note = booking.getSettlementNote();
        var entry = new BookingStatusHistory();
        entry.setBooking(booking);
        entry.setFromStatus(booking.getStatus());
        entry.setToStatus(booking.getStatus());
        entry.setActorType(ActorType.ADMIN);
        entry.setActorAccount(admin);
        entry.setReasonCode(action);
        entry.setNote(note == null ? "Đã chốt đối soát đơn đặt lịch" : note);
        entry.setCreatedAt(now);
        history.save(entry);
        audit.record(admin, action, ENTITY_TYPE_BOOKING, booking.getId().toString(), note,
                Map.of("before", before, "after", snapshot(booking)), now);
    }

    private ResourceNotFoundException notFound() {
        return new ResourceNotFoundException("Không tìm thấy đơn đặt lịch.");
    }
}
