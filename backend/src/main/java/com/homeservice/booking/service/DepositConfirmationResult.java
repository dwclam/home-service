package com.homeservice.booking.service;

import com.homeservice.booking.enums.BookingStatus;

/**
 * Internal booking-payment contract outcome when a verified deposit payment is applied under lock.
 */
public record DepositConfirmationResult(
        Outcome outcome,
        BookingStatus bookingStatus,
        Integer refundPercent
) {
    public enum Outcome {
        CONFIRMED,
        EXPIRED_ON_CHECK,
        ALREADY_CONFIRMED,
        CANCELLED,
        EXPIRED,
        REJECTED,
        INVALID_PHASE
    }
}
