package com.homeservice.payment.dto.request;

import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundReason;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.format.annotation.DateTimeFormat;

import java.time.Instant;

@Getter
@Setter
@NoArgsConstructor
public class AdminPaymentSearchFilter {

    private Long bookingId;
    private Long customerId;
    private PaymentKind kind;
    private PaymentStatus status;
    private PaymentAllocationStatus allocationStatus;
    private RefundReason refundReason;
    private Boolean needsAttention;
    private Boolean pendingRefundObligation;
    private String keyword;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private Instant createdFrom;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private Instant createdTo;

    private Integer page = 0;
    private Integer size = 20;

    public Integer getPage() {
        return page == null ? 0 : Math.max(0, page);
    }

    public Integer getSize() {
        return size == null ? 20 : Math.max(1, Math.min(100, size));
    }
}
