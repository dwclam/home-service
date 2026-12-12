package com.homeservice.review.dto.response;

import com.homeservice.review.entity.Review;
import com.homeservice.review.enums.ReviewStatus;
import lombok.Builder;
import lombok.Getter;

import java.time.Instant;

@Getter
@Builder
public class AdminReviewResponse {
    private Long id;
    private Long bookingId;
    private String bookingCode;
    private Long serviceId;
    private String serviceTitle;
    private Long providerId;
    private String providerName;
    private Long customerId;
    private String customerName;
    private String customerEmail;
    private Integer rating;
    private String comment;
    private ReviewStatus status;
    private Long hiddenByAdminId;
    private Instant hiddenAt;
    private String hiddenReason;
    private Instant createdAt;
    private Instant updatedAt;

    // Gọi trong transaction vì booking, khách, NCC, admin là lazy
    public static AdminReviewResponse from(Review r) {
        var booking = r.getBooking();
        return AdminReviewResponse.builder()
                .id(r.getId())
                .bookingId(booking.getId())
                .bookingCode(booking.getBookingCode())
                .serviceId(booking.getService().getId())
                .serviceTitle(booking.getServiceTitleSnapshot())
                .providerId(booking.getProvider().getAccountId())
                .providerName(booking.getProvider().getAccount().getDisplayName())
                .customerId(booking.getCustomer().getId())
                .customerName(booking.getCustomer().getDisplayName())
                .customerEmail(booking.getCustomer().getEmail())
                .rating(r.getRating())
                .comment(r.getComment())
                .status(r.getStatus())
                .hiddenByAdminId(r.getHiddenByAdmin() == null ? null : r.getHiddenByAdmin().getId())
                .hiddenAt(r.getHiddenAt())
                .hiddenReason(r.getHiddenReason())
                .createdAt(r.getCreatedAt())
                .updatedAt(r.getUpdatedAt())
                .build();
    }
}
