package com.homeservice.booking.dto.response;

import com.homeservice.common.dto.PageResponse;
import lombok.AllArgsConstructor;
import lombok.Getter;

import java.time.Instant;
import java.util.List;

@Getter
@AllArgsConstructor
public class BookingAgendaResponse {
    private final PageResponse<BookingResponse> bookings;
    private final List<BookingPaymentDue> paymentsDue;
    private final Instant serverTime;
}
