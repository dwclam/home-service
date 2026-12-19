package com.homeservice.booking.repository;

import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.enums.BookingStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface BookingRepository extends JpaRepository<Booking, Long>, JpaSpecificationExecutor<Booking> {

    @Override
    @EntityGraph(attributePaths = {"customer", "provider", "provider.account", "service"})
    Page<Booking> findAll(@Nullable Specification<Booking> spec, Pageable pageable);

    @Query("SELECT b FROM Booking b " +
           "LEFT JOIN FETCH b.customer " +
           "LEFT JOIN FETCH b.provider p " +
           "LEFT JOIN FETCH p.account " +
           "LEFT JOIN FETCH b.service " +
           "LEFT JOIN FETCH b.address " +
           "LEFT JOIN FETCH b.settledByAdmin " +
           "LEFT JOIN FETCH b.terminatedByAccount " +
           "WHERE b.id = :id")
    Optional<Booking> findByIdWithDetails(@Param("id") Long id);

    /**
     * Scalar customer ID lookup so callers can verify booking ownership BEFORE acquiring
     * a pessimistic write lock on {@code Booking} without loading a {@code Booking} entity
     * into Hibernate's 1st-level cache.
     */
    @Query("SELECT b.customer.id FROM Booking b WHERE b.id = :id")
    Optional<Long> findCustomerIdById(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT b FROM Booking b WHERE b.id = :id")
    Optional<Booking> findByIdForUpdate(@Param("id") Long id);

    Optional<Booking> findByCustomerIdAndClientRequestKey(Long customerId, UUID clientRequestKey);

    boolean existsByBookingCode(String bookingCode);

    boolean existsByServiceId(Long serviceId);

    @Query(value = "SELECT COUNT(*) > 0 FROM bookings b " +
                   "WHERE b.customer_id = :customerId " +
                   "AND b.status = 'COMPLETED' " +
                   "AND b.balance_due_at < :now " +
                   "AND NOT EXISTS (" +
                   "    SELECT 1 FROM payment_transactions p " +
                   "    WHERE p.booking_id = b.id " +
                   "    AND p.kind = 'BALANCE' " +
                   "    AND p.status = 'SUCCEEDED' " +
                   "    AND p.allocation_status = 'APPLIED'" +
                   ")", nativeQuery = true)
    boolean hasOverdueBalance(@Param("customerId") Long customerId, @Param("now") Instant now);

    @Query(value = "SELECT COUNT(*) > 0 FROM bookings b " +
                   "WHERE b.provider_id = :providerId " +
                   "AND (" +
                   "    b.status IN ('CONFIRMED', 'IN_PROGRESS') " +
                   "    OR (b.status = 'PENDING_DEPOSIT' AND b.deposit_due_at > :now)" +
                   ") " +
                   "AND b.starts_at < :endsAt AND b.ends_at > :startsAt", nativeQuery = true)
    boolean hasOverlappingExclusiveBooking(
            @Param("providerId") Long providerId,
            @Param("startsAt") Instant startsAt,
            @Param("endsAt") Instant endsAt,
            @Param("now") Instant now
    );

    @Query(value = "SELECT b.* FROM bookings b " +
                   "WHERE b.provider_id = :providerId " +
                   "AND (" +
                   "    b.status IN ('CONFIRMED', 'IN_PROGRESS') " +
                   "    OR (b.status = 'PENDING_DEPOSIT' AND b.deposit_due_at > :now)" +
                   ") " +
                   "AND b.starts_at < :endsAt AND b.ends_at > :startsAt " +
                   "LIMIT 1", nativeQuery = true)
    Optional<Booking> findFirstOverlappingExclusiveBooking(
            @Param("providerId") Long providerId,
            @Param("startsAt") Instant startsAt,
            @Param("endsAt") Instant endsAt,
            @Param("now") Instant now
    );

    @Query(value = "SELECT b.* FROM bookings b " +
                   "WHERE b.provider_id = :providerId " +
                   "AND b.id != :excludedBookingId " +
                   "AND (" +
                   "    b.status IN ('CONFIRMED', 'IN_PROGRESS') " +
                   "    OR (b.status = 'PENDING_DEPOSIT' AND b.deposit_due_at > :now)" +
                   ") " +
                   "AND b.starts_at < :endsAt AND b.ends_at > :startsAt " +
                   "LIMIT 1", nativeQuery = true)
    Optional<Booking> findFirstOverlappingExclusiveBookingExcluding(
            @Param("providerId") Long providerId,
            @Param("startsAt") Instant startsAt,
            @Param("endsAt") Instant endsAt,
            @Param("excludedBookingId") Long excludedBookingId,
            @Param("now") Instant now
    );

    @Query(value = "SELECT b.* FROM bookings b " +
                   "WHERE b.provider_id = :providerId " +
                   "AND (" +
                   "    b.status IN ('CONFIRMED', 'IN_PROGRESS') " +
                   "    OR (b.status = 'PENDING_DEPOSIT' AND b.deposit_due_at > :now)" +
                   ") " +
                   "AND b.starts_at < :slotEndsAt AND b.ends_at > :slotStartsAt " +
                   "AND NOT EXISTS (" +
                   "    SELECT 1 FROM provider_availability pa " +
                   "    WHERE pa.provider_id = :providerId " +
                   "    AND pa.id != :excludedSlotId " +
                   "    AND pa.state = 'AVAILABLE' " +
                   "    AND pa.starts_at <= b.starts_at " +
                   "    AND pa.ends_at >= b.ends_at" +
                   ") " +
                   "LIMIT 1", nativeQuery = true)
    Optional<Booking> findOrphanedBookingIfSlotRemoved(
            @Param("providerId") Long providerId,
            @Param("slotStartsAt") Instant slotStartsAt,
            @Param("slotEndsAt") Instant slotEndsAt,
            @Param("excludedSlotId") Long excludedSlotId,
            @Param("now") Instant now
    );

    @Query("SELECT b FROM Booking b WHERE b.provider.accountId = :providerId AND b.status = :status AND b.id != :excludedBookingId")
    Optional<Booking> findFirstByProviderIdAndStatusExcluding(
            @Param("providerId") Long providerId,
            @Param("status") BookingStatus status,
            @Param("excludedBookingId") Long excludedBookingId
    );

    /**
     * Tìm danh sách đơn PENDING_PROVIDER đã quá hạn phản hồi của NCC (requestExpiresAt < now).
     */
    List<Booking> findByStatusAndRequestExpiresAtBefore(
            BookingStatus status,
            Instant now,
            Pageable pageable
    );

    /**
     * Tìm danh sách đơn PENDING_PROVIDER đến hoặc quá hạn phản hồi của NCC (requestExpiresAt <= now).
     */
    List<Booking> findByStatusAndRequestExpiresAtLessThanEqual(
            BookingStatus status,
            Instant now,
            Pageable pageable
    );

    /**
     * Tìm danh sách đơn PENDING_DEPOSIT đã quá hạn thanh toán tiền cọc (depositDueAt < now).
     */
    List<Booking> findByStatusAndDepositDueAtBefore(
            BookingStatus status,
            Instant now,
            Pageable pageable
    );

    /**
     * Tìm danh sách đơn PENDING_DEPOSIT đến hoặc quá hạn thanh toán tiền cọc (depositDueAt <= now).
     */
    List<Booking> findByStatusAndDepositDueAtLessThanEqual(
            BookingStatus status,
            Instant now,
            Pageable pageable
    );

    /**
     * Tìm các đơn PENDING_DEPOSIT đã quá hạn cọc của NCC đang chồng lấn với khung giờ [startsAt, endsAt]
     * để giải phóng lịch (nhả lịch) ngay lập tức khi xét duyệt đơn cạnh tranh.
     */
    @Query("SELECT b FROM Booking b WHERE b.provider.accountId = :providerId " +
           "AND b.status = 'PENDING_DEPOSIT' AND b.depositDueAt <= :now " +
           "AND b.startsAt < :endsAt AND b.endsAt > :startsAt")
    List<Booking> findOverduePendingDepositOverlapping(
            @Param("providerId") Long providerId,
            @Param("startsAt") Instant startsAt,
            @Param("endsAt") Instant endsAt,
            @Param("now") Instant now
    );

    /**
     * Khóa bi quan theo thứ tự ID tăng dần các đơn PENDING_DEPOSIT quá hạn cọc chồng lấn khung giờ [startsAt, endsAt].
     * Caller phải khóa ProviderProfile trước khi gọi để giữ thứ tự khóa nhất quán: ProviderProfile -> Booking -> Payment.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT b FROM Booking b WHERE b.provider.accountId = :providerId " +
           "AND b.status = 'PENDING_DEPOSIT' AND b.depositDueAt <= :now " +
           "AND b.startsAt < :endsAt AND b.endsAt > :startsAt " +
           "ORDER BY b.id ASC")
    List<Booking> findOverduePendingDepositOverlappingForUpdate(
            @Param("providerId") Long providerId,
            @Param("startsAt") Instant startsAt,
            @Param("endsAt") Instant endsAt,
            @Param("now") Instant now
    );

    /**
     * UC38 — Lấy danh sách các booking đang chiếm lịch (exclusive bookings) của NCC
     * trong phạm vi [from, to). Dùng để tính lịch rảnh thực tế bằng cách trừ đi các khoảng này.
     * Exclusive bookings bao gồm:
     * - CONFIRMED hoặc IN_PROGRESS
     * - PENDING_DEPOSIT và deposit_due_at > now (đơn đang giữ chỗ còn hạn cọc)
     */
    @Query("SELECT b FROM Booking b " +
           "WHERE b.provider.accountId = :providerId " +
           "AND (" +
           "    b.status IN (com.homeservice.booking.enums.BookingStatus.CONFIRMED, com.homeservice.booking.enums.BookingStatus.IN_PROGRESS) " +
           "    OR (b.status = com.homeservice.booking.enums.BookingStatus.PENDING_DEPOSIT AND b.depositDueAt > :now)" +
           ") " +
           "AND b.startsAt < :to AND b.endsAt > :from " +
           "ORDER BY b.startsAt ASC")
    List<Booking> findExclusiveBookingsInRange(
            @Param("providerId") Long providerId,
            @Param("from") Instant from,
            @Param("to") Instant to,
            @Param("now") Instant now
    );

    /**
     * UC13 / UC24 — Kiểm tra cặp Khách hàng – Nhà cung cấp đã từng có ít nhất 1 đơn đặt lịch với nhau hay chưa.
     */
    boolean existsByCustomerIdAndProviderAccountId(Long customerId, Long providerId);

    /**
     * Đếm batch số đơn đã hoàn thành (COMPLETED) theo danh sách serviceId để hiển thị chỉ số tin cậy công khai.
     */
    @Query("SELECT b.service.id, COUNT(b) FROM Booking b " +
           "WHERE b.service.id IN :serviceIds " +
           "AND b.status = com.homeservice.booking.enums.BookingStatus.COMPLETED " +
           "GROUP BY b.service.id")
    List<Object[]> countCompletedByServiceIds(@Param("serviceIds") java.util.Collection<Long> serviceIds);

    @Query("SELECT b.provider.accountId, COUNT(b) FROM Booking b " +
           "WHERE b.provider.accountId IN :providerIds " +
           "AND b.status = com.homeservice.booking.enums.BookingStatus.COMPLETED " +
           "GROUP BY b.provider.accountId")
    List<Object[]> countCompletedByProviderIds(@Param("providerIds") java.util.Collection<Long> providerIds);
}
