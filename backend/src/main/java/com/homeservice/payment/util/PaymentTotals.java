package com.homeservice.payment.util;

import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;

import java.util.List;

/** Verified receipts and refund obligations for one booking, before subtracting actual refunds. */
public record PaymentTotals(long paidVnd, Long refundDueVnd, boolean depositPaid,
                            boolean balancePaid, boolean hasOpenPayment) {

    public static PaymentTotals from(List<PaymentTransaction> payments) {
        if (payments == null) {
            return new PaymentTotals(0L, null, false, false, false);
        }
        long paid = 0L;
        long refundDue = 0L;
        boolean depositPaid = false;
        boolean balancePaid = false;
        boolean open = false;
        boolean incomplete = false;

        for (PaymentTransaction payment : payments) {
            if (payment == null || payment.getStatus() == null) {
                incomplete = true;
                continue;
            }
            switch (payment.getStatus()) {
                case CREATED, PENDING, UNKNOWN -> open = true;
                case SUCCEEDED -> {
                    Long received = payment.getReceivedAmountVnd();
                    Long due = payment.getRefundDueVnd();
                    if (received != null) {
                        paid += received;
                    }
                    if (received == null || due == null || payment.getAllocationStatus() == PaymentAllocationStatus.UNRESOLVED) {
                        incomplete = true;
                    } else {
                        refundDue += due;
                    }
                    if (payment.getAllocationStatus() == PaymentAllocationStatus.APPLIED) {
                        depositPaid |= payment.getKind() == PaymentKind.DEPOSIT;
                        balancePaid |= payment.getKind() == PaymentKind.BALANCE;
                    }
                }
                case FAILED, EXPIRED -> { /* No receipt. */ }
            }
        }
        return new PaymentTotals(paid, open || incomplete ? null : refundDue, depositPaid, balancePaid, open);
    }
}
