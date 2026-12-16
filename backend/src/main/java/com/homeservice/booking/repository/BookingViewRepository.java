package com.homeservice.booking.repository;

import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.enums.BookingStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

// Repository chỉ để ĐỌC đơn (UC10 cho khách, UC40 cho NCC)
public interface BookingViewRepository extends Repository<Booking, Long> {

    // ----- Khách hàng -----

    // Danh sách đơn của một khách; nạp sẵn NCC vì danh sách hiển thị tên NCC
    @EntityGraph(attributePaths = {"provider"})
    Page<Booking> findByCustomerId(Long customerId, Pageable pageable);

    // Như trên, lọc theo trạng thái
    @EntityGraph(attributePaths = {"provider"})
    Page<Booking> findByCustomerIdAndStatus(Long customerId, BookingStatus status, Pageable pageable);

    @EntityGraph(attributePaths = {"provider"})
    @Query("SELECT b FROM Booking b WHERE b.customer.id = :customerId " +
           "AND b.startsAt < :to AND b.endsAt > :from")
    Page<Booking> findCustomerBookingsInRange(
            @Param("customerId") Long customerId,
            @Param("from") Instant from,
            @Param("to") Instant to,
            Pageable pageable
    );

    @EntityGraph(attributePaths = {"provider"})
    @Query("SELECT b FROM Booking b WHERE b.customer.id = :customerId " +
           "AND b.status = :status " +
           "AND b.startsAt < :to AND b.endsAt > :from")
    Page<Booking> findCustomerBookingsInRangeAndStatus(
            @Param("customerId") Long customerId,
            @Param("status") BookingStatus status,
            @Param("from") Instant from,
            @Param("to") Instant to,
            Pageable pageable
    );

    // Một đơn, chỉ khi đúng là của khách này (người khác sẽ không thấy)
    @EntityGraph(attributePaths = {"customer", "provider"})
    Optional<Booking> findByIdAndCustomerId(Long id, Long customerId);

    // ----- Nhà cung cấp -----

    // Danh sách đơn được giao cho một NCC
    Page<Booking> findByProviderAccountId(Long providerId, Pageable pageable);

    // Như trên, lọc theo trạng thái
    Page<Booking> findByProviderAccountIdAndStatus(Long providerId, BookingStatus status, Pageable pageable);

    // Lọc các đơn của NCC giao với khoảng thời gian [from, to) để hiển thị trên Lịch làm việc
    @Query("SELECT b FROM Booking b WHERE b.provider.accountId = :providerId " +
           "AND b.startsAt < :to AND b.endsAt > :from")
    Page<Booking> findProviderBookingsInRange(
            @Param("providerId") Long providerId,
            @Param("from") Instant from,
            @Param("to") Instant to,
            Pageable pageable
    );

    @Query("SELECT b FROM Booking b WHERE b.provider.accountId = :providerId " +
           "AND b.status = :status " +
           "AND b.startsAt < :to AND b.endsAt > :from")
    Page<Booking> findProviderBookingsInRangeAndStatus(
            @Param("providerId") Long providerId,
            @Param("status") BookingStatus status,
            @Param("from") Instant from,
            @Param("to") Instant to,
            Pageable pageable
    );

    // Một đơn, chỉ khi đúng là đơn được giao cho NCC này
    @EntityGraph(attributePaths = {"customer", "provider"})
    Optional<Booking> findByIdAndProviderAccountId(Long id, Long providerId);
}
