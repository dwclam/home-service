package com.homeservice.payment.dto.response;

import com.homeservice.booking.enums.BookingStatus;
import lombok.Getter;
import lombok.Setter;

/** Reuses the customer history allowlist, with booking context for the paginated collection. */
@Getter
@Setter
public class CustomerPaymentListItemResponse extends CustomerPaymentHistoryItemResponse {

    private Long bookingId;
    private String bookingCode;
    private String serviceTitle;
    private BookingStatus bookingStatus;
    private boolean hasPendingRefund;
}
