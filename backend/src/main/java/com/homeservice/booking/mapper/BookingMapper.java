package com.homeservice.booking.mapper;

import com.homeservice.booking.dto.response.BookingDetailResponse;
import com.homeservice.booking.dto.response.BookingResponse;
import com.homeservice.booking.entity.Booking;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentStatus;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
public class BookingMapper {

    /**
     * Maps booking fields without fabricating money values from BookingStatus.
     * When payment transaction records are not supplied, estimatedRefundAmountVnd remains null
     * and refundedAmountVnd reflects only the persisted booking.refundedVnd snapshot.
     */
    public BookingDetailResponse toDetailResponse(Booking booking) {
        return toDetailResponse(booking, null);
    }

    /**
     * Maps booking fields together with verified payment transactions so refund obligations
     * come from payment_transactions rather than status/snapshot heuristics.
     */
    public BookingDetailResponse toDetailResponse(Booking booking, List<PaymentTransaction> paymentTransactions) {
        if (booking == null) {
            return null;
        }

        Long estimatedRefund = resolveRefundDueVnd(booking, paymentTransactions);
        Long refundedAmount = booking.getRefundedVnd();

        return BookingDetailResponse.builder()
                .id(booking.getId())
                .version(booking.getVersion())
                .bookingCode(booking.getBookingCode())
                .clientRequestKey(booking.getClientRequestKey())
                .customerId(booking.getCustomer() != null ? booking.getCustomer().getId() : null)
                .customerName(booking.getCustomer() != null ? booking.getCustomer().getDisplayName() : null)
                .providerId(booking.getProvider() != null ? booking.getProvider().getAccountId() : null)
                .providerName(booking.getProvider() != null ? booking.getProvider().getBusinessName() : null)
                .serviceId(booking.getService() != null ? booking.getService().getId() : null)
                .serviceTitle(booking.getServiceTitleSnapshot())
                .durationMinutes(booking.getDurationMinutesSnapshot())
                .startsAt(booking.getStartsAt())
                .endsAt(booking.getEndsAt())
                .status(booking.getStatus())
                .requestExpiresAt(booking.getRequestExpiresAt())
                .acceptedAt(booking.getAcceptedAt())
                .depositDueAt(booking.getDepositDueAt())
                .startedAt(booking.getStartedAt())
                .completedAt(booking.getCompletedAt())
                .balanceDueAt(booking.getBalanceDueAt())
                .totalAmountVnd(booking.getTotalAmountVnd())
                .depositPercent(booking.getDepositPercent())
                .depositAmountVnd(booking.getDepositAmountVnd())
                .balanceAmountVnd(booking.getBalanceAmountVnd())
                .platformFeePercent(booking.getPlatformFeePercent())
                .fullRefundCutoffMinutes(booking.getFullRefundCutoffMinutes() != null ? booking.getFullRefundCutoffMinutes() : 1440)
                .fullRefundPercent(booking.getFullRefundPercent() != null ? booking.getFullRefundPercent() : 100)
                .cancelCutoffMinutes(booking.getCancelCutoffMinutes())
                .earlyRefundPercent(booking.getEarlyRefundPercent())
                .lateRefundPercent(booking.getLateRefundPercent())
                .providerRefundPercent(booking.getProviderRefundPercent())
                .systemRefundPercent(booking.getSystemRefundPercent())
                .settlementStatus(booking.getSettlementStatus())
                .addressId(booking.getAddress() != null ? booking.getAddress().getId() : null)
                .recipientName(booking.getRecipientName())
                .recipientPhone(booking.getRecipientPhone())
                .addressLine(booking.getAddressLine())
                .ward(booking.getWard())
                .city(booking.getCity())
                .addressInstructions(booking.getAddressInstructions())
                .customerNote(booking.getCustomerNote())
                .createdAt(booking.getCreatedAt())
                .terminationKind(booking.getTerminationKind())
                .terminationActorType(booking.getTerminationActorType())
                .terminatedByAccountId(booking.getTerminatedByAccount() != null ? booking.getTerminatedByAccount().getId() : null)
                .terminationReasonCode(booking.getTerminationReasonCode())
                .terminationReason(booking.getTerminationReason())
                .terminatedAt(booking.getTerminatedAt())
                .refundPercent(booking.getRefundPercent())
                .estimatedRefundAmountVnd(estimatedRefund)
                .refundedAmountVnd(refundedAmount)
                .build();
    }

    /**
     * Computes verified refund obligation from payment_transactions.
     * Returns null when payment data is unavailable or any payment is still unresolved
     * (CREATED / PENDING / UNKNOWN, or SUCCEEDED with null refundDueVnd).
     */
    public static Long resolveRefundDueVnd(Booking booking, List<PaymentTransaction> paymentTransactions) {
        if (paymentTransactions == null) {
            return null;
        }
        long totalRefundDue = 0L;
        boolean hasAnySucceeded = false;
        for (PaymentTransaction tx : paymentTransactions) {
            if (tx == null || tx.getStatus() == null) {
                return null;
            }
            PaymentStatus status = tx.getStatus();
            if (status == PaymentStatus.CREATED
                    || status == PaymentStatus.PENDING
                    || status == PaymentStatus.UNKNOWN) {
                return null;
            }
            if (status == PaymentStatus.SUCCEEDED) {
                hasAnySucceeded = true;
                if (tx.getAllocationStatus() == PaymentAllocationStatus.UNRESOLVED
                        || tx.getRefundDueVnd() == null) {
                    return null;
                }
                totalRefundDue += tx.getRefundDueVnd();
            }
        }
        if (hasAnySucceeded || booking.getTerminationKind() != null || booking.getTerminatedAt() != null) {
            return totalRefundDue;
        }
        return null;
    }

    public BookingResponse toSummaryResponse(Booking booking) {
        if (booking == null) {
            return null;
        }

        return BookingResponse.builder()
                .id(booking.getId())
                .version(booking.getVersion())
                .bookingCode(booking.getBookingCode())
                .serviceTitle(booking.getServiceTitleSnapshot())
                .providerId(booking.getProvider() != null ? booking.getProvider().getAccountId() : null)
                .providerName(booking.getProvider() != null ? booking.getProvider().getBusinessName() : null)
                .durationMinutes(booking.getDurationMinutesSnapshot())
                .startsAt(booking.getStartsAt())
                .endsAt(booking.getEndsAt())
                .status(booking.getStatus())
                .totalAmountVnd(booking.getTotalAmountVnd())
                .depositAmountVnd(booking.getDepositAmountVnd())
                .balanceAmountVnd(booking.getBalanceAmountVnd())
                .requestExpiresAt(booking.getRequestExpiresAt())
                .depositDueAt(booking.getDepositDueAt())
                .addressLine(booking.getAddressLine())
                .ward(booking.getWard())
                .city(booking.getCity())
                .createdAt(booking.getCreatedAt())
                .build();
    }
}
