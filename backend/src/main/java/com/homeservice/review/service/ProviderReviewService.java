package com.homeservice.review.service;

import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.provider.service.ProviderAccountGuard;
import com.homeservice.review.dto.response.ProviderReviewResponse;
import com.homeservice.review.dto.response.ProviderReviewSummaryResponse;
import com.homeservice.review.entity.Review;
import com.homeservice.review.repository.ReviewRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

// UC25: NCC xem đánh giá của mình (chỉ đọc). Chỉ đánh giá VISIBLE của đơn thuộc NCC này.
@Service
@RequiredArgsConstructor
public class ProviderReviewService {
    private final ReviewRepository reviews;
    private final ProviderAccountGuard providerGuard;

    @Transactional(readOnly = true)
    public PageResponse<ProviderReviewResponse> list(Long providerId, Long serviceId, Integer rating,
                                                     int page, int size) {
        providerGuard.requireActive(providerId);
        if (page < 0 || size < 1 || size > 50) {
            throw new BusinessException("page phải từ 0 và size từ 1 đến 50.");
        }
        if (rating != null && (rating < 1 || rating > 5)) {
            throw new BusinessException("rating phải từ 1 đến 5.");
        }
        Page<Review> result = reviews.searchForProvider(providerId, serviceId, rating, PageRequest.of(page, size));
        return new PageResponse<>(
                result.getContent().stream().map(ProviderReviewResponse::from).toList(),
                result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public ProviderReviewSummaryResponse summary(Long providerId, Long serviceId) {
        providerGuard.requireActive(providerId);
        List<Object[]> rows = reviews.countByRatingForProvider(providerId, serviceId);

        // Luôn đủ 5 mức sao, mức không có thì bằng 0
        Map<Integer, Long> counts = new LinkedHashMap<>();
        for (int star = 1; star <= 5; star++) {
            counts.put(star, 0L);
        }
        long total = 0;
        long sum = 0;
        for (Object[] row : rows) {
            int star = ((Number) row[0]).intValue();
            long count = ((Number) row[1]).longValue();
            counts.put(star, count);
            total += count;
            sum += (long) star * count;
        }
        double average = total == 0 ? 0.0
                : BigDecimal.valueOf(sum).divide(BigDecimal.valueOf(total), 1, RoundingMode.HALF_UP).doubleValue();

        return ProviderReviewSummaryResponse.builder()
                .totalReviews(total)
                .averageRating(average)
                .ratingCounts(counts)
                .build();
    }
}
