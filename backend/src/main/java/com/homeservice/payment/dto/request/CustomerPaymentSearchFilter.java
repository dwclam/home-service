package com.homeservice.payment.dto.request;

import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;
import org.springframework.format.annotation.DateTimeFormat;

import java.time.Instant;

/** Customer history filters. The account ID is supplied exclusively by the authenticated principal. */
@Getter
@Setter
public class CustomerPaymentSearchFilter {

    @Positive(message = "Booking ID phải là số nguyên dương.")
    private Long bookingId;

    @Size(max = 100, message = "Từ khóa tìm kiếm tối đa 100 ký tự.")
    private String keyword;

    private PaymentKind kind;
    private PaymentStatus status;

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
