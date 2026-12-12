package com.homeservice.payment.mapper;

import com.homeservice.booking.entity.Booking;
import com.homeservice.payment.dto.response.PaymentDetailResponse;
import com.homeservice.payment.dto.response.PaymentResponse;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.gateway.PaymentGateway;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class PaymentMapper {

    private final PaymentGateway gateway;

    public PaymentResponse toPaymentResponse(
            PaymentTransaction tx,
            Booking booking,
            String environment,
            String paymentUrl
    ) {
        PaymentResponse r = new PaymentResponse();
        r.setId(tx.getId());
        r.setBookingId(booking != null ? booking.getId() : (tx.getBooking() != null ? tx.getBooking().getId() : null));
        r.setBookingStatus(booking != null ? booking.getStatus() : (tx.getBooking() != null ? tx.getBooking().getStatus() : null));
        r.setKind(tx.getKind());
        r.setProcessor(tx.getProcessor());
        r.setEnvironment(environment);
        r.setMerchantReference(tx.getMerchantReference());
        r.setClientRequestKey(tx.getClientRequestKey());
        r.setExpectedAmountVnd(tx.getExpectedAmountVnd());
        r.setReceivedAmountVnd(tx.getReceivedAmountVnd());
        r.setStatus(tx.getStatus());
        r.setAllocationStatus(tx.getAllocationStatus());
        r.setRefundDueVnd(tx.getRefundDueVnd());
        r.setRefundReason(tx.getRefundReason());
        r.setPaymentUrl(paymentUrl);
        r.setExpiresAt(tx.getExpiresAt());
        r.setGatewayPaidAt(tx.getGatewayPaidAt());
        r.setSucceededAt(tx.getSucceededAt());
        r.setFailureReason(gateway.toCustomerFailureMessage(tx.getStatus(), tx.getFailureReason()));
        r.setCreatedAt(tx.getCreatedAt());
        r.setUpdatedAt(tx.getUpdatedAt());
        return r;
    }

    public PaymentDetailResponse toDetailResponse(PaymentTransaction tx, String environment) {
        Booking booking = tx.getBooking();
        PaymentDetailResponse r = new PaymentDetailResponse();
        r.setId(tx.getId());
        r.setBookingId(booking != null ? booking.getId() : null);
        r.setBookingStatus(booking != null ? booking.getStatus() : null);
        r.setKind(tx.getKind());
        r.setProcessor(tx.getProcessor());
        r.setEnvironment(environment);
        r.setMerchantReference(tx.getMerchantReference());
        r.setExpectedAmountVnd(tx.getExpectedAmountVnd());
        r.setReceivedAmountVnd(tx.getReceivedAmountVnd());
        r.setStatus(tx.getStatus());
        r.setAllocationStatus(tx.getAllocationStatus());
        r.setRefundDueVnd(tx.getRefundDueVnd());
        r.setRefundReason(tx.getRefundReason());
        r.setExpiresAt(tx.getExpiresAt());
        r.setGatewayPaidAt(tx.getGatewayPaidAt());
        r.setSucceededAt(tx.getSucceededAt());
        r.setFailureReason(gateway.toCustomerFailureMessage(tx.getStatus(), tx.getFailureReason()));
        r.setCreatedAt(tx.getCreatedAt());
        r.setUpdatedAt(tx.getUpdatedAt());
        return r;
    }
}
