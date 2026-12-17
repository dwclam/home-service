package com.homeservice.payment.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** Read-only customer-scoped payment summary totals for the billing overview KPI bar. */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CustomerPaymentSummaryResponse {
    private long totalPaidVnd;
    private long totalRefundedVnd;
    private long pendingPaymentCount;
    private long pendingRefundCount;
    private long totalTransactionCount;
}
