package com.homeservice.payment.dto.request;

import com.homeservice.payment.enums.PaymentKind;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

/**
 * Request payload for POST /api/v1/customer/bookings/{bookingId}/payments.
 * Amount, customer ownership, and callback URLs are always derived server-side.
 */
public class CreatePaymentRequest {

    @NotNull(message = "Loại thanh toán không được để trống.")
    private PaymentKind kind;

    @NotNull(message = "Khóa chống tạo lặp không được để trống.")
    private UUID clientRequestKey;

    public CreatePaymentRequest() {
    }

    public CreatePaymentRequest(PaymentKind kind, UUID clientRequestKey) {
        this.kind = kind;
        this.clientRequestKey = clientRequestKey;
    }

    public PaymentKind getKind() {
        return kind;
    }

    public void setKind(PaymentKind kind) {
        this.kind = kind;
    }

    public UUID getClientRequestKey() {
        return clientRequestKey;
    }

    public void setClientRequestKey(UUID clientRequestKey) {
        this.clientRequestKey = clientRequestKey;
    }
}
