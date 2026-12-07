package com.homeservice.report.dto.response;

import com.homeservice.booking.enums.SettlementStatus;
import lombok.Builder;
import lombok.Getter;

import java.time.Instant;

@Getter
@Builder
public class CompletedBookingReportRow {
    private Long bookingId;
    private String bookingCode;
    private Instant completedAt;
    private Long providerId;
    private String providerName;
    private String serviceTitle;
    // Giá trị snapshot của đơn (không suy ra đã thu tiền)
    private Long totalAmountVnd;
    // Chỉ có sau khi đối soát được chốt; chưa chốt thì null
    private Long platformFeeVnd;
    private Long providerDueVnd;
    private SettlementStatus settlementStatus;
}