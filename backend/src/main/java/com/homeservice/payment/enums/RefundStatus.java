package com.homeservice.payment.enums;

public enum RefundStatus {
    PENDING,
    UNKNOWN,
    SUCCEEDED,
    FAILED;

    public boolean isOpen() {
        return this == PENDING || this == UNKNOWN;
    }
}
