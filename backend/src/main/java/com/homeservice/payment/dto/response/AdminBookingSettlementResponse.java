package com.homeservice.payment.dto.response;

import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.enums.SettlementStatus;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.List;

@Getter
@Setter
public class AdminBookingSettlementResponse {
    private Long bookingId;
    private String bookingCode;
    private BookingStatus bookingStatus;
    private SettlementStatus settlementStatus;
    private Long totalAmountVnd;
    private Integer platformFeePercent;
    private Long grossCollectedVnd;
    private Long refundedVnd;
    private Long netRetainedVnd;
    private Long platformFeeVnd;
    private Long providerDueVnd;
    private Long computedGrossCollectedVnd;
    private Long computedRefundedVnd;
    private Long computedTotalRefundDueVnd;
    private Long computedRemainingRefundVnd;
    private Long computedNetRetainedVnd;
    private Long computedPlatformFeeVnd;
    private Long computedProviderDueVnd;
    private Long unresolvedComplaintCount;
    private boolean hasPayout;
    private boolean canFinalize;
    private boolean canReopen;
    private List<String> blockingReasons;
    private String settlementNote;
    private Instant settledAt;
    private Long settledByAdminId;
}
