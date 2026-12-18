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
public class FavoriteProviderItemResponse {
    private Long providerId;
    private String businessName;
    private String logoUrl;
    private String city;
    private String address;
    private String bio;

    private Double averageRating;
    private long reviewCount;
    private long completedBookingCount;
    private long activeServiceCount;

    private boolean available;
    private Instant savedAt;
}
