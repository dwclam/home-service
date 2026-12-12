package com.homeservice.payment.util;

import com.homeservice.payment.entity.Refund;
import com.homeservice.payment.enums.RefundStatus;

import java.util.List;

/** Settlement and in-flight state for the supplied booking or payment. */
public record RefundTotals(long settledVnd, boolean hasOpenRefund) {
    public static RefundTotals from(List<Refund> refunds) {
        long settled = 0;
        boolean open = false;
        for (Refund refund : refunds) {
            if (refund.getStatus() == RefundStatus.SUCCEEDED && refund.getSettledAmountVnd() != null) {
                settled += refund.getSettledAmountVnd();
            }
            open |= refund.getStatus().isOpen();
        }
        return new RefundTotals(settled, open);
    }
}
