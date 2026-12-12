package com.homeservice.payment.dto.request;

import com.homeservice.payment.enums.RefundStatus;
import lombok.Getter;
import lombok.Setter;
import org.springframework.format.annotation.DateTimeFormat;

import java.time.Instant;

@Getter
@Setter
public class AdminRefundSearchFilter {
    private RefundStatus status;
    private Long bookingId;
    private Long paymentTransactionId;
    private Long customerId;
    private String keyword;
    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private Instant requestedFrom;
    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private Instant requestedTo;
    private int page = 0;
    private int size = 20;

    public int getPage() {
        return Math.max(0, page);
    }

    public int getSize() {
        return Math.clamp(size, 1, 100);
    }
}
