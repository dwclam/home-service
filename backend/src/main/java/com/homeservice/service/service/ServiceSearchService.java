package com.homeservice.service.service;

import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.catalog.entity.ServiceImage;
import com.homeservice.catalog.entity.ServiceOffering;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.review.entity.Review;
import com.homeservice.review.repository.ReviewRepository;
import com.homeservice.service.dto.PublicServiceReviewResponse;
import com.homeservice.service.dto.ServiceDetailResponse;
import com.homeservice.service.dto.ServiceSearchRequest;
import com.homeservice.service.dto.ServiceSummaryResponse;
import com.homeservice.service.enums.ServiceSort;
import com.homeservice.service.mapper.ServiceMapper;
import com.homeservice.service.repository.ServiceImageRepository;
import com.homeservice.service.repository.ServiceRepository;
import com.homeservice.service.repository.ServiceSpecifications;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

// Dùng tên đầy đủ vì entity của ta cũng tên là Service
@org.springframework.stereotype.Service
@RequiredArgsConstructor
public class ServiceSearchService {

    private final ServiceRepository serviceRepository;
    private final ServiceMapper serviceMapper;
    private final ServiceImageRepository serviceImageRepository;
    private final ReviewRepository reviewRepository;
    private final BookingRepository bookingRepository;

    private record ReviewAggregate(Double averageRating, long reviewCount) {
        static final ReviewAggregate EMPTY = new ReviewAggregate(null, 0L);
    }

    // UC05: tìm kiếm, lọc dịch vụ công khai cho khách (kèm điểm sao, số đánh giá, số đơn hoàn thành)
    @Transactional(readOnly = true)
    public PageResponse<ServiceSummaryResponse> search(ServiceSearchRequest req) {
        if (req.getMinPrice() != null && req.getMaxPrice() != null
                && req.getMinPrice() > req.getMaxPrice()) {
            throw new BusinessException("Giá thấp nhất không được lớn hơn giá cao nhất");
        }

        ServiceSort sort = req.getSort() == null ? ServiceSort.NEWEST : req.getSort();
        boolean needsAggregateSortOrFilter =
                sort == ServiceSort.RATING_DESC
                        || sort == ServiceSort.POPULAR_DESC
                        || req.getMinRating() != null;

        if (needsAggregateSortOrFilter) {
            return searchWithAggregatedMetrics(req, sort);
        }

        Pageable pageable = PageRequest.of(req.getPage(), req.getSize(), toSort(sort));
        Page<ServiceOffering> page = serviceRepository.findAll(
                ServiceSpecifications.forCustomerSearch(req), pageable);

        if (page.isEmpty()) {
            return new PageResponse<>(List.of(), page.getNumber(), page.getSize(),
                    page.getTotalElements(), page.getTotalPages());
        }

        List<ServiceOffering> content = page.getContent();
        List<Long> serviceIds = content.stream().map(ServiceOffering::getId).toList();
        Map<Long, String> thumbnailByServiceId = loadThumbnailsByServiceIds(serviceIds);
        Map<Long, ReviewAggregate> reviewStatsByServiceId = loadReviewStatsByServiceIds(serviceIds);
        Map<Long, Long> completedByServiceId = loadCompletedCountsByServiceIds(serviceIds);

        List<ServiceSummaryResponse> items = content.stream()
                .map(s -> buildEnrichedSummary(
                        s,
                        thumbnailByServiceId.get(s.getId()),
                        reviewStatsByServiceId.getOrDefault(s.getId(), ReviewAggregate.EMPTY),
                        completedByServiceId.getOrDefault(s.getId(), 0L)
                ))
                .toList();

        return new PageResponse<>(items, page.getNumber(), page.getSize(),
                page.getTotalElements(), page.getTotalPages());
    }

    private PageResponse<ServiceSummaryResponse> searchWithAggregatedMetrics(
            ServiceSearchRequest req,
            ServiceSort sort
    ) {
        List<ServiceOffering> allMatching = serviceRepository.findAll(
                ServiceSpecifications.forCustomerSearch(req));

        if (allMatching.isEmpty()) {
            return new PageResponse<>(List.of(), req.getPage(), req.getSize(), 0L, 0);
        }

        List<Long> allIds = allMatching.stream().map(ServiceOffering::getId).toList();
        Map<Long, ReviewAggregate> reviewStatsByServiceId = loadReviewStatsByServiceIds(allIds);
        Map<Long, Long> completedByServiceId = loadCompletedCountsByServiceIds(allIds);

        Integer minRating = req.getMinRating();
        List<ServiceOffering> filtered = minRating == null
                ? allMatching
                : allMatching.stream()
                .filter(s -> {
                    ReviewAggregate agg = reviewStatsByServiceId.getOrDefault(s.getId(), ReviewAggregate.EMPTY);
                    return agg.reviewCount() > 0
                            && agg.averageRating() != null
                            && agg.averageRating() >= minRating;
                })
                .toList();

        if (filtered.isEmpty()) {
            return new PageResponse<>(List.of(), req.getPage(), req.getSize(), 0L, 0);
        }

        Comparator<ServiceOffering> comparator = buildMemoryComparator(
                sort, reviewStatsByServiceId, completedByServiceId);
        List<ServiceOffering> sorted = filtered.stream().sorted(comparator).toList();

        long totalElements = sorted.size();
        int size = req.getSize();
        int pageNum = req.getPage();
        int totalPages = (int) Math.ceil((double) totalElements / size);
        int fromIdx = pageNum * size;
        if (fromIdx >= sorted.size()) {
            return new PageResponse<>(List.of(), pageNum, size, totalElements, totalPages);
        }
        int toIdx = Math.min(fromIdx + size, sorted.size());
        List<ServiceOffering> pageSlice = sorted.subList(fromIdx, toIdx);

        List<Long> sliceIds = pageSlice.stream().map(ServiceOffering::getId).toList();
        Map<Long, String> thumbnailByServiceId = loadThumbnailsByServiceIds(sliceIds);

        List<ServiceSummaryResponse> items = pageSlice.stream()
                .map(s -> buildEnrichedSummary(
                        s,
                        thumbnailByServiceId.get(s.getId()),
                        reviewStatsByServiceId.getOrDefault(s.getId(), ReviewAggregate.EMPTY),
                        completedByServiceId.getOrDefault(s.getId(), 0L)
                ))
                .toList();

        return new PageResponse<>(items, pageNum, size, totalElements, totalPages);
    }

    // UC06: xem chi tiết một dịch vụ công khai (kèm điểm sao, phân bố sao & số đơn hoàn thành)
    @Transactional(readOnly = true)
    public ServiceDetailResponse getDetail(Long id) {
        ServiceOffering s = serviceRepository.findOne(ServiceSpecifications.visibleToCustomerById(id))
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy dịch vụ"));

        List<ServiceImage> images = serviceImageRepository.findByServiceIdOrderBySortOrderAsc(s.getId());
        ServiceDetailResponse detail = serviceMapper.toDetail(s, images);

        Map<Integer, Long> breakdown = initEmptyBreakdown();
        long totalReviews = 0L;
        long weightedSum = 0L;
        for (Object[] row : reviewRepository.countVisibleByRatingForService(s.getId())) {
            int star = ((Number) row[0]).intValue();
            long count = ((Number) row[1]).longValue();
            if (star >= 1 && star <= 5) {
                breakdown.put(star, count);
                totalReviews += count;
                weightedSum += star * count;
            }
        }
        detail.setReviewCount(totalReviews);
        detail.setAverageRating(totalReviews > 0 ? round1Decimal((double) weightedSum / totalReviews) : null);
        detail.setRatingBreakdown(breakdown);

        Map<Long, Long> completedMap = loadCompletedCountsByServiceIds(List.of(s.getId()));
        detail.setCompletedBookingCount(completedMap.getOrDefault(s.getId(), 0L));

        return detail;
    }

    // Danh sách đánh giá công khai (chỉ VISIBLE) cho trang chi tiết dịch vụ
    @Transactional(readOnly = true)
    public PageResponse<PublicServiceReviewResponse> getPublicReviews(
            Long serviceId,
            Integer rating,
            int page,
            int size
    ) {
        if (page < 0 || size < 1 || size > 20) {
            throw new BusinessException("Tham số phân trang đánh giá không hợp lệ (page >= 0, size 1..20).");
        }
        if (rating != null && (rating < 1 || rating > 5)) {
            throw new BusinessException("Số sao lọc phải từ 1 đến 5.");
        }

        // Xác minh dịch vụ đang công khai hợp lệ
        serviceRepository.findOne(ServiceSpecifications.visibleToCustomerById(serviceId))
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy dịch vụ"));

        Page<Review> reviewPage = reviewRepository.searchPublicByServiceId(
                serviceId, rating, PageRequest.of(page, size));

        List<PublicServiceReviewResponse> items = reviewPage.getContent().stream()
                .map(r -> PublicServiceReviewResponse.builder()
                        .id(r.getId())
                        .rating(r.getRating())
                        .comment(r.getComment())
                        .customerName(
                                r.getBooking() != null && r.getBooking().getCustomer() != null
                                        ? r.getBooking().getCustomer().getDisplayName()
                                        : "Khách hàng"
                        )
                        .createdAt(r.getCreatedAt())
                        .build())
                .toList();

        return new PageResponse<>(items, reviewPage.getNumber(), reviewPage.getSize(),
                reviewPage.getTotalElements(), reviewPage.getTotalPages());
    }

    private ServiceSummaryResponse buildEnrichedSummary(
            ServiceOffering s,
            String thumbnailUrl,
            ReviewAggregate reviewAggregate,
            long completedBookingCount
    ) {
        ServiceSummaryResponse summary = serviceMapper.toSummary(s, thumbnailUrl);
        summary.setAverageRating(reviewAggregate.averageRating());
        summary.setReviewCount(reviewAggregate.reviewCount());
        summary.setCompletedBookingCount(completedBookingCount);
        return summary;
    }

    private Map<Long, String> loadThumbnailsByServiceIds(Collection<Long> serviceIds) {
        Map<Long, String> map = new HashMap<>();
        if (serviceIds == null || serviceIds.isEmpty()) return map;
        for (ServiceImage img : serviceImageRepository
                .findByServiceIdInOrderByServiceIdAscSortOrderAscIdAsc(serviceIds)) {
            map.putIfAbsent(img.getService().getId(), img.getImageUrl());
        }
        return map;
    }

    private Map<Long, ReviewAggregate> loadReviewStatsByServiceIds(Collection<Long> serviceIds) {
        Map<Long, ReviewAggregate> map = new HashMap<>();
        if (serviceIds == null || serviceIds.isEmpty()) return map;
        for (Object[] row : reviewRepository.aggregateVisibleStatsByServiceIds(serviceIds)) {
            Long serviceId = ((Number) row[0]).longValue();
            Double avg = row[1] == null ? null : round1Decimal(((Number) row[1]).doubleValue());
            long count = row[2] == null ? 0L : ((Number) row[2]).longValue();
            map.put(serviceId, new ReviewAggregate(count > 0 ? avg : null, count));
        }
        return map;
    }

    private Map<Long, Long> loadCompletedCountsByServiceIds(Collection<Long> serviceIds) {
        Map<Long, Long> map = new HashMap<>();
        if (serviceIds == null || serviceIds.isEmpty()) return map;
        for (Object[] row : bookingRepository.countCompletedByServiceIds(serviceIds)) {
            Long serviceId = ((Number) row[0]).longValue();
            long count = row[1] == null ? 0L : ((Number) row[1]).longValue();
            map.put(serviceId, count);
        }
        return map;
    }

    private Comparator<ServiceOffering> buildMemoryComparator(
            ServiceSort sort,
            Map<Long, ReviewAggregate> reviewStats,
            Map<Long, Long> completedCounts
    ) {
        return switch (sort) {
            case RATING_DESC -> Comparator
                    .comparing((ServiceOffering s) -> {
                        ReviewAggregate agg = reviewStats.getOrDefault(s.getId(), ReviewAggregate.EMPTY);
                        return agg.averageRating() == null ? -1.0 : agg.averageRating();
                    }, Comparator.reverseOrder())
                    .thenComparing((ServiceOffering s) ->
                            reviewStats.getOrDefault(s.getId(), ReviewAggregate.EMPTY).reviewCount(), Comparator.reverseOrder())
                    .thenComparing((ServiceOffering s) ->
                            completedCounts.getOrDefault(s.getId(), 0L), Comparator.reverseOrder())
                    .thenComparing(ServiceOffering::getId, Comparator.reverseOrder());

            case POPULAR_DESC -> Comparator
                    .comparing((ServiceOffering s) ->
                            completedCounts.getOrDefault(s.getId(), 0L), Comparator.reverseOrder())
                    .thenComparing((ServiceOffering s) ->
                            reviewStats.getOrDefault(s.getId(), ReviewAggregate.EMPTY).reviewCount(), Comparator.reverseOrder())
                    .thenComparing((ServiceOffering s) -> {
                        ReviewAggregate agg = reviewStats.getOrDefault(s.getId(), ReviewAggregate.EMPTY);
                        return agg.averageRating() == null ? -1.0 : agg.averageRating();
                    }, Comparator.reverseOrder())
                    .thenComparing(ServiceOffering::getId, Comparator.reverseOrder());

            case PRICE_ASC -> Comparator
                    .comparing(ServiceOffering::getBasePriceVnd)
                    .thenComparing(ServiceOffering::getId, Comparator.reverseOrder());

            case PRICE_DESC -> Comparator
                    .comparing(ServiceOffering::getBasePriceVnd, Comparator.reverseOrder())
                    .thenComparing(ServiceOffering::getId, Comparator.reverseOrder());

            case NEWEST -> Comparator
                    .comparing(ServiceOffering::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder()))
                    .thenComparing(ServiceOffering::getId, Comparator.reverseOrder());
        };
    }

    private Sort toSort(ServiceSort sort) {
        ServiceSort s = (sort == null) ? ServiceSort.NEWEST : sort;
        return switch (s) {
            case PRICE_ASC -> Sort.by(Sort.Order.asc("basePriceVnd"), Sort.Order.desc("id"));
            case PRICE_DESC -> Sort.by(Sort.Order.desc("basePriceVnd"), Sort.Order.desc("id"));
            default -> Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id"));
        };
    }

    private static Map<Integer, Long> initEmptyBreakdown() {
        Map<Integer, Long> map = new LinkedHashMap<>();
        for (int star = 5; star >= 1; star--) {
            map.put(star, 0L);
        }
        return map;
    }

    private static double round1Decimal(double value) {
        return Math.round(value * 10.0) / 10.0;
    }
}
