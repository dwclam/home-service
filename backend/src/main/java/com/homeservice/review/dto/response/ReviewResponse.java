package com.homeservice.review.dto.response;

import com.homeservice.review.entity.Review;
import com.homeservice.review.enums.ReviewStatus;
import lombok.Builder;
import lombok.Getter;

import java.time.Instant;

@Getter
@Builder
public class ReviewResponse {
    private Long id;
    private Long bookingId;
    private String bookingCode;
    private String serviceTitle;
    private Integer rating;
    private String comment;
    private ReviewStatus status;
    private Instant createdAt;

    // Gọi trong transaction vì booking của Review là lazy
    public static ReviewResponse from(Review r) {
        return ReviewResponse.builder()
                .id(r.getId())
                .bookingId(r.getBooking().getId())
                .bookingCode(r.getBooking().getBookingCode())
                .serviceTitle(r.getBooking().getServiceTitleSnapshot())
                .rating(r.getRating())
                .comment(r.getComment())
                .status(r.getStatus())
                .createdAt(r.getCreatedAt())
                .build();
    }
}
