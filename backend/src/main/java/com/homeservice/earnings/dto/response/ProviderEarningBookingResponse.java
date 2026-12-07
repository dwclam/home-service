package com.homeservice.earnings.dto.response;

import lombok.Builder;
import lombok.Getter;

import java.time.Instant;

@Getter
@Builder
public class ProviderEarningBookingResponse {
    private Long bookingId;
    private String bookingCode;
    private String serviceTitle;
    private Instant settledAt;
    private long grossCollectedVnd;
    private long refundedVnd;
    private long netRetainedVnd;
    private long platformFeeVnd;
    // Phần NCC được hưởng của đơn này
    private long providerDueVnd;
    // Đã thực nhận / đang chuyển / còn phải trả của riêng đơn này
    private long paidVnd;
    private long inTransitVnd;
    private long outstandingVnd;
}
