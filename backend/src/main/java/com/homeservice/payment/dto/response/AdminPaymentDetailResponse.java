package com.homeservice.payment.dto.response;

import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;

@Getter
@Setter
@NoArgsConstructor
public class AdminPaymentDetailResponse extends AdminPaymentSummaryResponse {

    private Long remainingRefundVnd;
    private AdminRefundBankAccountResponse customerRefundBankAccount;
    private List<AdminRefundSummaryResponse> refunds = List.of();
    private List<AdminGatewayEventResponse> gatewayEvents = List.of();
    private List<PaymentAuditLogResponse> auditLogs = List.of();
}
