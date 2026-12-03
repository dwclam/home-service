package com.homeservice.review.repository;

import com.homeservice.review.entity.Review;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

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
}
