package com.homeservice.review.dto.response;

import lombok.Builder;
import lombok.Getter;

import java.util.Map;

@Getter
@Builder
public class ProviderReviewSummaryResponse {
    private long totalReviews;
    // Làm tròn 1 chữ số thập phân; 0 khi chưa có đánh giá
    private double averageRating;
    // Khóa "1" đến "5", luôn đủ 5 mức (mức không có thì bằng 0)
    private Map<Integer, Long> ratingCounts;
}
