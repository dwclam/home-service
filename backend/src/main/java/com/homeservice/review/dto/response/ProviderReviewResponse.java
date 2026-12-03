package com.homeservice.review.dto.response;

import com.homeservice.review.entity.Review;
import lombok.Builder;
import lombok.Getter;

import java.time.Instant;

@Getter
@Builder
public class ProviderReviewResponse {
    private Long id;
    private Long bookingId;
    private String bookingCode;
    private Long serviceId;
    private String serviceTitle;
    private String customerName;
    private Integer rating;
    private String comment;
    private Instant createdAt;

    // Gọi trong transaction vì booking, service, customer là lazy
    public static ProviderReviewResponse from(Review r) {
        return ProviderReviewResponse.builder()
                .id(r.getId())
                .bookingId(r.getBooking().getId())
                .bookingCode(r.getBooking().getBookingCode())
                .serviceId(r.getBooking().getService().getId())
                .serviceTitle(r.getBooking().getServiceTitleSnapshot())
                .customerName(r.getBooking().getCustomer().getDisplayName())
                .rating(r.getRating())
                .comment(r.getComment())
                .createdAt(r.getCreatedAt())
                .build();
    }
}
