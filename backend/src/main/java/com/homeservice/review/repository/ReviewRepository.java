package com.homeservice.review.repository;

import com.homeservice.review.entity.Review;
import com.homeservice.review.enums.ReviewStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ReviewRepository extends JpaRepository<Review, Long> {

    // UC12: mỗi đơn có tối đa một đánh giá
    Optional<Review> findByBookingId(Long bookingId);

    boolean existsByBookingId(Long bookingId);

    // UC25: danh sách đánh giá VISIBLE của NCC, lọc tùy chọn theo dịch vụ và số sao.
    // Sắp xếp trong query (mới nhất trước) nên Pageable truyền vào không có sort.
    @Query(value = "select r from Review r join fetch r.booking b join fetch b.customer "
            + "where b.provider.accountId = :providerId "
            + "and r.status = com.homeservice.review.enums.ReviewStatus.VISIBLE "
            + "and (:serviceId is null or b.service.id = :serviceId) "
            + "and (:rating is null or r.rating = :rating) "
            + "order by r.createdAt desc, r.id desc",
            countQuery = "select count(r) from Review r "
                    + "where r.booking.provider.accountId = :providerId "
                    + "and r.status = com.homeservice.review.enums.ReviewStatus.VISIBLE "
                    + "and (:serviceId is null or r.booking.service.id = :serviceId) "
                    + "and (:rating is null or r.rating = :rating)")
    Page<Review> searchForProvider(@Param("providerId") Long providerId,
                                   @Param("serviceId") Long serviceId,
                                   @Param("rating") Integer rating,
                                   Pageable pageable);

    // UC25: đếm theo từng mức sao để tính thống kê. Mỗi dòng là [rating, số lượng].
    @Query("select r.rating, count(r) from Review r "
            + "where r.booking.provider.accountId = :providerId "
            + "and r.status = com.homeservice.review.enums.ReviewStatus.VISIBLE "
            + "and (:serviceId is null or r.booking.service.id = :serviceId) "
            + "group by r.rating")
    List<Object[]> countByRatingForProvider(@Param("providerId") Long providerId,
                                            @Param("serviceId") Long serviceId);

    // UC52: khóa dòng đánh giá khi admin ẩn/hiện, tránh hai admin ghi đè nhau
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from Review r where r.id = :id")
    Optional<Review> findByIdForUpdate(@Param("id") Long id);

    // UC52: danh sách cho admin, lọc tùy chọn theo trạng thái, số sao, NCC; mới nhất trước.
    @Query(value = "select r from Review r join fetch r.booking b join fetch b.customer "
            + "join fetch b.provider p join fetch p.account "
            + "where (:status is null or r.status = :status) "
            + "and (:rating is null or r.rating = :rating) "
            + "and (:providerId is null or p.accountId = :providerId) "
            + "order by r.createdAt desc, r.id desc",
            countQuery = "select count(r) from Review r "
                    + "where (:status is null or r.status = :status) "
                    + "and (:rating is null or r.rating = :rating) "
                    + "and (:providerId is null or r.booking.provider.accountId = :providerId)")
    Page<Review> searchForAdmin(@Param("status") ReviewStatus status,
                                @Param("rating") Integer rating,
                                @Param("providerId") Long providerId,
                                Pageable pageable);

    // Thống kê batch điểm sao trung bình & tổng đánh giá VISIBLE theo danh sách serviceId (tránh N+1)
    @Query("select b.service.id, avg(r.rating), count(r) from Review r join r.booking b "
            + "where b.service.id in :serviceIds "
            + "and r.status = com.homeservice.review.enums.ReviewStatus.VISIBLE "
            + "group by b.service.id")
    List<Object[]> aggregateVisibleStatsByServiceIds(@Param("serviceIds") Collection<Long> serviceIds);

    // Thống kê batch điểm sao trung bình & tổng đánh giá VISIBLE theo danh sách providerId (tránh N+1)
    @Query("select b.provider.accountId, avg(r.rating), count(r) from Review r join r.booking b "
            + "where b.provider.accountId in :providerIds "
            + "and r.status = com.homeservice.review.enums.ReviewStatus.VISIBLE "
            + "group by b.provider.accountId")
    List<Object[]> aggregateVisibleStatsByProviderIds(@Param("providerIds") Collection<Long> providerIds);

    // Đếm đánh giá VISIBLE theo từng mức sao (1..5) cho một gói dịch vụ công khai
    @Query("select r.rating, count(r) from Review r "
            + "where r.booking.service.id = :serviceId "
            + "and r.status = com.homeservice.review.enums.ReviewStatus.VISIBLE "
            + "group by r.rating")
    List<Object[]> countVisibleByRatingForService(@Param("serviceId") Long serviceId);

    // Danh sách đánh giá VISIBLE công khai của một gói dịch vụ (mới nhất trước)
    @Query(value = "select r from Review r join fetch r.booking b join fetch b.customer "
            + "where b.service.id = :serviceId "
            + "and r.status = com.homeservice.review.enums.ReviewStatus.VISIBLE "
            + "and (:rating is null or r.rating = :rating) "
            + "order by r.createdAt desc, r.id desc",
            countQuery = "select count(r) from Review r "
                    + "where r.booking.service.id = :serviceId "
                    + "and r.status = com.homeservice.review.enums.ReviewStatus.VISIBLE "
                    + "and (:rating is null or r.rating = :rating)")
    Page<Review> searchPublicByServiceId(@Param("serviceId") Long serviceId,
                                         @Param("rating") Integer rating,
                                         Pageable pageable);
}