package com.homeservice.favorite.service;

import com.homeservice.account.enums.AccountStatus;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.catalog.entity.ServiceImage;
import com.homeservice.catalog.entity.ServiceOffering;
import com.homeservice.catalog.enums.ServiceStatus;
import com.homeservice.catalog.repository.ServiceOfferingRepository;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.favorite.dto.FavoriteIdsResponse;
import com.homeservice.favorite.dto.FavoriteProviderItemResponse;
import com.homeservice.favorite.dto.FavoriteServiceItemResponse;
import com.homeservice.favorite.entity.CustomerFavoriteProvider;
import com.homeservice.favorite.entity.CustomerFavoriteService;
import com.homeservice.favorite.repository.CustomerFavoriteProviderRepository;
import com.homeservice.favorite.repository.CustomerFavoriteServiceRepository;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.repository.ProviderProfileRepository;
import com.homeservice.review.repository.ReviewRepository;
import com.homeservice.service.repository.ServiceImageRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class FavoriteService {

    private final CustomerFavoriteServiceRepository favoriteServiceRepository;
    private final CustomerFavoriteProviderRepository favoriteProviderRepository;
    private final ServiceOfferingRepository serviceOfferingRepository;
    private final ServiceImageRepository serviceImageRepository;
    private final ProviderProfileRepository providerProfileRepository;
    private final ReviewRepository reviewRepository;
    private final BookingRepository bookingRepository;

    private record RatingStats(Double averageRating, long reviewCount) {
        static final RatingStats EMPTY = new RatingStats(null, 0L);
    }

    @Transactional(readOnly = true)
    public FavoriteIdsResponse getFavoriteIds(Long customerId) {
        return FavoriteIdsResponse.builder()
                .serviceIds(favoriteServiceRepository.findServiceIdsByCustomerId(customerId))
                .providerIds(favoriteProviderRepository.findProviderIdsByCustomerId(customerId))
                .build();
    }

    @Transactional
    public void saveFavoriteService(Long customerId, Long serviceId) {
        if (!serviceOfferingRepository.existsById(serviceId)) {
            throw new ResourceNotFoundException("Không tìm thấy gói dịch vụ.");
        }
        if (favoriteServiceRepository.existsByCustomerIdAndServiceId(customerId, serviceId)) {
            return;
        }
        CustomerFavoriteService entity = new CustomerFavoriteService();
        entity.setCustomerId(customerId);
        entity.setServiceId(serviceId);
        try {
            favoriteServiceRepository.saveAndFlush(entity);
        } catch (DataIntegrityViolationException ignored) {
            // Đã tồn tại do yêu cầu đồng thời (idempotent)
        }
    }

    @Transactional
    public void removeFavoriteService(Long customerId, Long serviceId) {
        favoriteServiceRepository.deleteByCustomerIdAndServiceId(customerId, serviceId);
    }

    @Transactional
    public void saveFavoriteProvider(Long customerId, Long providerId) {
        if (!providerProfileRepository.existsById(providerId)) {
            throw new ResourceNotFoundException("Không tìm thấy hồ sơ nhà cung cấp.");
        }
        if (favoriteProviderRepository.existsByCustomerIdAndProviderId(customerId, providerId)) {
            return;
        }
        CustomerFavoriteProvider entity = new CustomerFavoriteProvider();
        entity.setCustomerId(customerId);
        entity.setProviderId(providerId);
        try {
            favoriteProviderRepository.saveAndFlush(entity);
        } catch (DataIntegrityViolationException ignored) {
            // Đã tồn tại do yêu cầu đồng thời (idempotent)
        }
    }

    @Transactional
    public void removeFavoriteProvider(Long customerId, Long providerId) {
        favoriteProviderRepository.deleteByCustomerIdAndProviderId(customerId, providerId);
    }

    @Transactional(readOnly = true)
    public List<FavoriteServiceItemResponse> listFavoriteServices(Long customerId) {
        List<CustomerFavoriteService> favs = favoriteServiceRepository.findByCustomerIdOrderByCreatedAtDescIdDesc(customerId);
        if (favs.isEmpty()) {
            return List.of();
        }

        List<Long> serviceIds = favs.stream().map(CustomerFavoriteService::getServiceId).toList();
        Map<Long, ServiceOffering> serviceMap = new HashMap<>();
        for (ServiceOffering s : serviceOfferingRepository.findAllByIdInWithDetails(serviceIds)) {
            serviceMap.put(s.getId(), s);
        }

        Map<Long, String> thumbnails = loadThumbnails(serviceIds);
        Map<Long, RatingStats> ratings = loadRatingStats(reviewRepository.aggregateVisibleStatsByServiceIds(serviceIds));
        Map<Long, Long> completedCounts = loadCountMap(bookingRepository.countCompletedByServiceIds(serviceIds));

        List<FavoriteServiceItemResponse> result = new ArrayList<>();
        for (CustomerFavoriteService fav : favs) {
            ServiceOffering s = serviceMap.get(fav.getServiceId());
            if (s == null) {
                continue;
            }
            ProviderProfile provider = s.getProvider();
            boolean isAvailable = s.getStatus() == ServiceStatus.PUBLISHED
                    && s.getCategory() != null
                    && Boolean.TRUE.equals(s.getCategory().getIsActive())
                    && isProviderActiveAndVisible(provider);

            RatingStats stats = ratings.getOrDefault(s.getId(), RatingStats.EMPTY);
            result.add(FavoriteServiceItemResponse.builder()
                    .id(s.getId())
                    .serviceId(s.getId())
                    .title(s.getTitle())
                    .basePriceVnd(s.getBasePriceVnd())
                    .durationMinutes(s.getDurationMinutes())
                    .thumbnailUrl(thumbnails.get(s.getId()))
                    .categoryId(s.getCategory() != null ? s.getCategory().getId() : null)
                    .categoryName(s.getCategory() != null ? s.getCategory().getName() : null)
                    .providerId(provider != null ? provider.getAccountId() : null)
                    .providerName(provider != null ? provider.getBusinessName() : null)
                    .providerCity(provider != null ? provider.getCity() : null)
                    .averageRating(stats.averageRating())
                    .reviewCount(stats.reviewCount())
                    .completedBookingCount(completedCounts.getOrDefault(s.getId(), 0L))
                    .available(isAvailable)
                    .savedAt(fav.getCreatedAt())
                    .build());
        }
        return result;
    }

    @Transactional(readOnly = true)
    public List<FavoriteProviderItemResponse> listFavoriteProviders(Long customerId) {
        List<CustomerFavoriteProvider> favs = favoriteProviderRepository.findByCustomerIdOrderByCreatedAtDescIdDesc(customerId);
        if (favs.isEmpty()) {
            return List.of();
        }

        List<Long> providerIds = favs.stream().map(CustomerFavoriteProvider::getProviderId).toList();
        Map<Long, ProviderProfile> providerMap = new HashMap<>();
        for (ProviderProfile p : providerProfileRepository.findAllByAccountIdInWithAccount(providerIds)) {
            providerMap.put(p.getAccountId(), p);
        }

        Map<Long, RatingStats> ratings = loadRatingStats(reviewRepository.aggregateVisibleStatsByProviderIds(providerIds));
        Map<Long, Long> completedCounts = loadCountMap(bookingRepository.countCompletedByProviderIds(providerIds));
        Map<Long, Long> activeServiceCounts = loadCountMap(serviceOfferingRepository.countPublishedByProviderIds(providerIds));

        List<FavoriteProviderItemResponse> result = new ArrayList<>();
        for (CustomerFavoriteProvider fav : favs) {
            ProviderProfile p = providerMap.get(fav.getProviderId());
            if (p == null) {
                continue;
            }
            RatingStats stats = ratings.getOrDefault(p.getAccountId(), RatingStats.EMPTY);
            result.add(FavoriteProviderItemResponse.builder()
                    .providerId(p.getAccountId())
                    .businessName(p.getBusinessName())
                    .logoUrl(p.getLogoUrl())
                    .city(p.getCity())
                    .address(p.getAddress())
                    .bio(p.getBio())
                    .averageRating(stats.averageRating())
                    .reviewCount(stats.reviewCount())
                    .completedBookingCount(completedCounts.getOrDefault(p.getAccountId(), 0L))
                    .activeServiceCount(activeServiceCounts.getOrDefault(p.getAccountId(), 0L))
                    .available(isProviderActiveAndVisible(p))
                    .savedAt(fav.getCreatedAt())
                    .build());
        }
        return result;
    }

    private boolean isProviderActiveAndVisible(ProviderProfile provider) {
        return provider != null
                && Boolean.TRUE.equals(provider.getIsVisible())
                && provider.getAccount() != null
                && provider.getAccount().getStatus() == AccountStatus.ACTIVE
                && !Boolean.TRUE.equals(provider.getAccount().getMustChangePassword());
    }

    private Map<Long, String> loadThumbnails(Collection<Long> serviceIds) {
        Map<Long, String> map = new LinkedHashMap<>();
        for (ServiceImage img : serviceImageRepository.findByServiceIdInOrderByServiceIdAscSortOrderAscIdAsc(serviceIds)) {
            map.putIfAbsent(img.getService().getId(), img.getImageUrl());
        }
        return map;
    }

    private Map<Long, RatingStats> loadRatingStats(List<Object[]> rows) {
        Map<Long, RatingStats> map = new HashMap<>();
        if (rows == null) return map;
        for (Object[] row : rows) {
            Long id = ((Number) row[0]).longValue();
            Double avg = row[1] != null ? Math.round(((Number) row[1]).doubleValue() * 10.0) / 10.0 : null;
            long count = row[2] != null ? ((Number) row[2]).longValue() : 0L;
            map.put(id, new RatingStats(avg, count));
        }
        return map;
    }

    private Map<Long, Long> loadCountMap(List<Object[]> rows) {
        Map<Long, Long> map = new HashMap<>();
        if (rows == null) return map;
        for (Object[] row : rows) {
            Long id = ((Number) row[0]).longValue();
            long count = row[1] != null ? ((Number) row[1]).longValue() : 0L;
            map.put(id, count);
        }
        return map;
    }
}
