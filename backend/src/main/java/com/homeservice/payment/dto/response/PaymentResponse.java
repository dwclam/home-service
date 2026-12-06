package com.homeservice.payment.dto.response;

import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundReason;

import java.time.Instant;
import java.util.UUID;

/**
 * Response payload (wrapped in StandardResponse) for POST /api/v1/customer/bookings/{bookingId}/payments.
 * Returns paymentUrl only while the attempt is still payable; finalized attempts return verified status with paymentUrl = null.
 */
public class PaymentResponse {

    private Long id;
    private Long bookingId;
    private BookingStatus bookingStatus;
    private PaymentKind kind;
    private String processor;
    private String environment;
    private String merchantReference;
    private UUID clientRequestKey;
    private Long expectedAmountVnd;
    private Long receivedAmountVnd;
    private PaymentStatus status;
    private PaymentAllocationStatus allocationStatus;
    private Long refundDueVnd;
    private RefundReason refundReason;
    private String paymentUrl;
    private Instant expiresAt;
    private Instant gatewayPaidAt;
    private Instant succeededAt;
    private String failureReason;
    private Instant createdAt;
    private Instant updatedAt;

    public PaymentResponse() {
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

    public UUID getClientRequestKey() {
        return clientRequestKey;
    }

    public void setClientRequestKey(UUID clientRequestKey) {
        this.clientRequestKey = clientRequestKey;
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

    public String getPaymentUrl() {
        return paymentUrl;
    }

    public void setPaymentUrl(String paymentUrl) {
        this.paymentUrl = paymentUrl;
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

    @Override
    public String toString() {
        return "PaymentResponse{"
                + "id=" + id
                + ", bookingId=" + bookingId
                + ", bookingStatus=" + bookingStatus
                + ", kind=" + kind
                + ", processor='" + processor + '\''
                + ", environment='" + environment + '\''
                + ", merchantReference='" + merchantReference + '\''
                + ", expectedAmountVnd=" + expectedAmountVnd
                + ", receivedAmountVnd=" + receivedAmountVnd
                + ", status=" + status
                + ", allocationStatus=" + allocationStatus
                + ", refundDueVnd=" + refundDueVnd
                + ", paymentUrl=" + (paymentUrl != null ? "[REDACTED]" : "null")
                + '}';
    }
}
