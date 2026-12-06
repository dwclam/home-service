package com.homeservice.payment.dto.response;

import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundReason;

import java.time.Instant;

/**
 * Verified payment detail payload (wrapped in StandardResponse) for
 * GET /api/v1/customer/payments/{paymentId} and POST /api/v1/customer/payments/{paymentId}/sync.
 * Never exposes gateway paymentUrl, raw gateway payload, signatures, or merchant secrets.
 */
public class PaymentDetailResponse {

    private Long id;
    private Long bookingId;
    private BookingStatus bookingStatus;
    private PaymentKind kind;
    private String processor;
    private String environment;
    private String merchantReference;
    private Long expectedAmountVnd;
    private Long receivedAmountVnd;
    private PaymentStatus status;
    private PaymentAllocationStatus allocationStatus;
    private Long refundDueVnd;
    private RefundReason refundReason;
    private Instant expiresAt;
    private Instant gatewayPaidAt;
    private Instant succeededAt;
    private String failureReason;
    private Instant createdAt;
    private Instant updatedAt;

    public PaymentDetailResponse() {
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public Long getBookingId() {
        return bookingId;
    }

    public void setBookingId(Long bookingId) {
        this.bookingId = bookingId;
    }

    public BookingStatus getBookingStatus() {
        return bookingStatus;
    }

    public void setBookingStatus(BookingStatus bookingStatus) {
        this.bookingStatus = bookingStatus;
    }

    public PaymentKind getKind() {
        return kind;
    }

    public void setKind(PaymentKind kind) {
        this.kind = kind;
    }

    public String getProcessor() {
        return processor;
    }

    public void setProcessor(String processor) {
        this.processor = processor;
    }

    public String getEnvironment() {
        return environment;
    }

    public void setEnvironment(String environment) {
        this.environment = environment;
    }

    public String getMerchantReference() {
        return merchantReference;
    }

    public void setMerchantReference(String merchantReference) {
        this.merchantReference = merchantReference;
    }

    public Long getExpectedAmountVnd() {
        return expectedAmountVnd;
    }

    public void setExpectedAmountVnd(Long expectedAmountVnd) {
        this.expectedAmountVnd = expectedAmountVnd;
    }

    public Long getReceivedAmountVnd() {
        return receivedAmountVnd;
    }

    public void setReceivedAmountVnd(Long receivedAmountVnd) {
        this.receivedAmountVnd = receivedAmountVnd;
    }

    public PaymentStatus getStatus() {
        return status;
    }

    public void setStatus(PaymentStatus status) {
        this.status = status;
    }

    public PaymentAllocationStatus getAllocationStatus() {
        return allocationStatus;
    }

    public void setAllocationStatus(PaymentAllocationStatus allocationStatus) {
        this.allocationStatus = allocationStatus;
    }

    public Long getRefundDueVnd() {
        return refundDueVnd;
    }

    public void setRefundDueVnd(Long refundDueVnd) {
        this.refundDueVnd = refundDueVnd;
    }

    public RefundReason getRefundReason() {
        return refundReason;
    }

    public void setRefundReason(RefundReason refundReason) {
        this.refundReason = refundReason;
    }

    public Instant getExpiresAt() {
        return expiresAt;
    }

    public void setExpiresAt(Instant expiresAt) {
        this.expiresAt = expiresAt;
    }

    public Instant getGatewayPaidAt() {
        return gatewayPaidAt;
    }

    public void setGatewayPaidAt(Instant gatewayPaidAt) {
        this.gatewayPaidAt = gatewayPaidAt;
    }

    public Instant getSucceededAt() {
        return succeededAt;
    }

    public void setSucceededAt(Instant succeededAt) {
        this.succeededAt = succeededAt;
    }

    public String getFailureReason() {
        return failureReason;
    }

    public void setFailureReason(String failureReason) {
        this.failureReason = failureReason;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
