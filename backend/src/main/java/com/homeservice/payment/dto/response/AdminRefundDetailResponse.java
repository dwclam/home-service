package com.homeservice.payment.dto.response;

import com.homeservice.payment.enums.RefundReason;
import lombok.Getter;
import lombok.Setter;

import java.util.List;

@Getter
@Setter
public class AdminRefundDetailResponse extends AdminRefundSummaryResponse {
    private String accountNumberSnapshot;

    private Long paymentExpectedAmountVnd;

    private Long paymentReceivedAmountVnd;

    private Long paymentRefundDueVnd;

    private RefundReason paymentRefundReason;

    private List<PaymentAuditLogResponse> auditLogs;
}
