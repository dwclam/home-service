package com.homeservice.payment.dto.response;

import com.homeservice.booking.enums.BookingStatus;
import lombok.Builder;
import lombok.Getter;

import java.util.List;

/** One booking in the customer's payment history, including all attempts, newest first. */
@Getter
@Builder
public class CustomerPaymentOrderResponse {
    private Long bookingId;
    private String bookingCode;
    private String serviceTitle;
    private BookingStatus bookingStatus;
    private long totalPaidVnd;
    private boolean depositPaid;
    private boolean balancePaid;
    private List<CustomerPaymentHistoryItemResponse> payments;
}
