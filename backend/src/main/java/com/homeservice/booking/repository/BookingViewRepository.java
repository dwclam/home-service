package com.homeservice.booking.repository;

import com.homeservice.booking.dto.response.BookingPaymentDue;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.enums.BookingStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;

// Repository chỉ để ĐỌC đơn (UC10 cho khách, UC40 cho NCC)
public interface BookingViewRepository extends Repository<Booking, Long> {

    // ----- Khách hàng -----

    // MD09: chỉ khoản BALANCE thành công đã phân bổ mới tất toán đơn.
    String PAYMENT_DUE = """
            ((b.status = 'PENDING_DEPOSIT' and b.depositDueAt > :now)
              or (b.status = 'COMPLETED' and not exists (
                select 1 from PaymentTransaction p where p.booking = b
                and p.kind = 'BALANCE' and p.status = 'SUCCEEDED' and p.allocationStatus = 'APPLIED'
              )))
            """;

    @Query("""
            select new com.homeservice.booking.dto.response.BookingPaymentDue(
              b.id, b.bookingCode, b.status,
              case when b.status = 'COMPLETED' then b.balanceAmountVnd else b.depositAmountVnd end,
              case when b.status = 'COMPLETED' then b.balanceDueAt else b.depositDueAt end)
            from Booking b where b.customer.id = :customerId and
            """ + PAYMENT_DUE)
    List<BookingPaymentDue> findCustomerPaymentsDue(@Param("customerId") Long customerId, @Param("now") Instant now);

    // Nhóm theo đầu ngày tại Việt Nam trước khi phân trang. Ép sang DATE trên H2 sẽ dùng lại múi giờ phiên.
    @EntityGraph(attributePaths = {"provider"})
    @Query("""
            select b from Booking b
            where b.customer.id = :customerId
              and (:upcoming = false or b.startsAt > :now)
              and (case when (b.status = 'PENDING_DEPOSIT' and b.depositDueAt <= :now)
                          or (b.status = 'PENDING_PROVIDER' and b.requestExpiresAt <= :now)
                        then :includeExpired
                        when b.status in :statuses then true else false end) = true
              and (:keyword = '' or locate(lower(:keyword), lower(concat(
                b.bookingCode, ' ', b.serviceTitleSnapshot, ' ', b.provider.businessName, ' ',
                b.addressLine, ' ', coalesce(b.ward, ''), ' ', b.city))) > 0)
              and (:dueOnly = false or
            """ + PAYMENT_DUE + """
              )
            order by case when :upcoming = false then
                sql('date_trunc(''day'', ? at time zone ''Asia/Ho_Chi_Minh'')', b.startsAt) end desc,
              b.startsAt asc, b.id asc
            """)
    Page<Booking> findCustomerAgenda(@Param("customerId") Long customerId,
                                     @Param("statuses") Set<BookingStatus> statuses,
                                     @Param("includeExpired") boolean includeExpired,
                                     @Param("keyword") String keyword,
                                     @Param("dueOnly") boolean dueOnly,
                                     @Param("upcoming") boolean upcoming,
                                     @Param("now") Instant now,
                                     Pageable pageable);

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
