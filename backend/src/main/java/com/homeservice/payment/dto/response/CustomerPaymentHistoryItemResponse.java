package com.homeservice.payment.dto.response;

import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundReason;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.List;

/** Explicit allowlist of payment fields visible in customer history. */
@Getter
@Setter
public class CustomerPaymentHistoryItemResponse {

    private Long id;
    private PaymentKind kind;
    private String processor;
    private String environment;
    private String merchantReference;
    private Long expectedAmountVnd;
    private Long receivedAmountVnd;
    private PaymentStatus status;
    private PaymentAllocationStatus allocationStatus;
    private Long refundDueVnd;
    private long refundedAmountVnd;
    private Long remainingRefundVnd;
    private RefundReason refundReason;
    private Instant expiresAt;
    private Instant gatewayPaidAt;
    private Instant succeededAt;
    private String failureReason;
    private Instant createdAt;
    private Instant updatedAt;
    private List<CustomerRefundItemResponse> refunds;
}
