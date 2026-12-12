package com.homeservice.payment.dto.response;

import com.homeservice.payment.enums.RefundStatus;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Getter
@Setter
@NoArgsConstructor
public class AdminRefundSummaryResponse {

    private Long id;
    private String processor;
    private String merchantRefundReference;
    private String externalRefundId;
    private Long amountVnd;
    private Long settledAmountVnd;
    private Long processingFeeVnd;
    private RefundStatus status;
    private Instant requestedAt;
    private Instant settledAt;
    private Long processedByAdminId;
    private String processedByAdminEmail;
    private String failureReason;
    private Instant createdAt;
    private Instant updatedAt;
}
