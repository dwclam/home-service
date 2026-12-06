package com.homeservice.booking.exception;

import com.homeservice.common.exception.BusinessException;

/**
 * Thrown after lazy-expiring an overdue booking inside the active transaction so the EXPIRED
 * state commits cleanly without rollback while the caller still receives 400 BUSINESS_ERROR.
 */
public class BookingExpiredException extends BusinessException {

    public BookingExpiredException(String message) {
        super(message);
    }
}
