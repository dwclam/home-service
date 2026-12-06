package com.homeservice.payment.exception;

import org.springframework.http.HttpStatus;

/**
 * Thrown when a payment operation discovers an overdue booking under pessimistic lock and commits
 * lazy {@code EXPIRED} transition in the same transaction ({@code noRollbackFor = BookingExpiredPaymentException.class}).
 */
public class BookingExpiredPaymentException extends PaymentException {

    public BookingExpiredPaymentException(String message) {
        super(HttpStatus.CONFLICT, CODE_BOOKING_EXPIRED, message);
    }
}
