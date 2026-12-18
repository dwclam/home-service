package com.homeservice.favorite.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class FavoriteServiceItemResponse {
    private Long id;
    private Long serviceId;
    private String title;
    private Long basePriceVnd;
    private Integer durationMinutes;
    private String thumbnailUrl;

    private Long categoryId;
    private String categoryName;

    private Long providerId;
    private String providerName;
    private String providerCity;

    private Double averageRating;
    private long reviewCount;
    private long completedBookingCount;

    private boolean available;
    private Instant savedAt;
}
