package com.homeservice.booking.dto.response;

import com.homeservice.booking.enums.BookingStatus;
import lombok.AllArgsConstructor;
import lombok.Getter;

import java.time.Instant;

@Getter
@AllArgsConstructor
public class BookingPaymentDue {
    private final Long bookingId;
    private final String bookingCode;
    private final BookingStatus status;
    private final Long amountVnd;
    private final Instant dueAt;
}
