package com.homeservice.payment.dto.response;

import com.homeservice.payment.enums.RefundStatus;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/** Customer-visible refund result; internal admin and gateway evidence stay private. */
@Getter
@Setter
public class CustomerRefundItemResponse {

    private Long id;
    private String processor;
    private String externalRefundId;
    private String bankNameSnapshot;
    private String maskedAccountNumberSnapshot;
    private String accountHolderNameSnapshot;
    private String merchantRefundReference;
    private Long amountVnd;
    private Long settledAmountVnd;
    private RefundStatus status;
    private Instant requestedAt;
    private Instant settledAt;
    private String failureReason;
    private Instant createdAt;
}
