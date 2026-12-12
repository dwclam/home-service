package com.homeservice.payment.dto.response;

import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundReason;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Getter
@Setter
@NoArgsConstructor
public class AdminPaymentSummaryResponse {

    private Long id;
    private Long bookingId;
    private String bookingCode;
    private BookingStatus bookingStatus;
    private Long customerId;
    private String customerEmail;
    private String customerDisplayName;
    private PaymentKind kind;
    private String processor;
    private String merchantReference;
    private String externalTransactionId;
    private Long expectedAmountVnd;
    private Long receivedAmountVnd;
    private Long processingFeeVnd;
    private PaymentStatus status;
    private PaymentAllocationStatus allocationStatus;
    private Long refundDueVnd;
    private long refundedAmountVnd;
    private boolean hasPendingRefund;
    private boolean refundBankAccountSubmitted;
    private RefundReason refundReason;
    private Instant expiresAt;
    private Instant gatewayPaidAt;
    private Instant succeededAt;
    private String failureReason;
    private Instant createdAt;
    private Instant updatedAt;
}
