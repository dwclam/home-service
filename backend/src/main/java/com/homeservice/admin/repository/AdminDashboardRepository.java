package com.homeservice.admin.repository;

import com.homeservice.booking.entity.Booking;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

// UC32: truy vấn tổng hợp cho dashboard admin (chỉ đọc). Mọi công thức nằm ở file này.
public interface AdminDashboardRepository extends Repository<Booking, Long> {

    // Đơn tạo trong kỳ, nhóm theo trạng thái. Mỗi dòng: [status, số lượng]
    @Query(value = "select b.status, count(*) from bookings b "
            + "where b.created_at >= :from and b.created_at < :to group by b.status", nativeQuery = true)
    List<Object[]> countBookingsByStatus(@Param("from") Instant from, @Param("to") Instant to);

    // Giá trị đơn hoàn thành, theo completed_at
    @Query(value = "select cast(coalesce(sum(b.total_amount_vnd), 0) as bigint) from bookings b "
            + "where b.status = 'COMPLETED' and b.completed_at >= :from and b.completed_at < :to",
            nativeQuery = true)
    Long sumCompletedValue(@Param("from") Instant from, @Param("to") Instant to);

    // Tiền khách thực trả, theo thời điểm xác minh thực thu
    @Query(value = "select cast(coalesce(sum(p.received_amount_vnd), 0) as bigint) from payment_transactions p "
            + "where p.status = 'SUCCEEDED' and p.succeeded_at >= :from and p.succeeded_at < :to",
            nativeQuery = true)
    Long sumCollected(@Param("from") Instant from, @Param("to") Instant to);

    // Tiền đã hoàn thành công, theo thời điểm xác minh hoàn
    @Query(value = "select cast(coalesce(sum(r.settled_amount_vnd), 0) as bigint) from refunds r "
            + "where r.status = 'SUCCEEDED' and r.settled_at >= :from and r.settled_at < :to",
            nativeQuery = true)
    Long sumRefunded(@Param("from") Instant from, @Param("to") Instant to);

    // Hoa hồng Nestify của đối soát đã chốt, theo settled_at
    @Query(value = "select cast(coalesce(sum(b.platform_fee_vnd), 0) as bigint) from bookings b "
            + "where b.settlement_status = 'FINALIZED' and b.settled_at >= :from and b.settled_at < :to",
            nativeQuery = true)
    Long sumPlatformFee(@Param("from") Instant from, @Param("to") Instant to);

    // Phần NCC được hưởng của đối soát đã chốt, theo settled_at
    @Query(value = "select cast(coalesce(sum(b.provider_due_vnd), 0) as bigint) from bookings b "
            + "where b.settlement_status = 'FINALIZED' and b.settled_at >= :from and b.settled_at < :to",
            nativeQuery = true)
    Long sumProviderDue(@Param("from") Instant from, @Param("to") Instant to);

    // NCC thực nhận: lần chuyển SUCCEEDED, theo settled_at
    @Query(value = "select cast(coalesce(sum(p.settled_amount_vnd), 0) as bigint) from payouts p "
            + "where p.status = 'SUCCEEDED' and p.settled_at >= :from and p.settled_at < :to",
            nativeQuery = true)
    Long sumProviderPaid(@Param("from") Instant from, @Param("to") Instant to);

    // Khách còn phải trả 70% trong hạn (đơn COMPLETED chưa có khoản BALANCE thu thành công)
    @Query(value = "select cast(coalesce(sum(b.balance_amount_vnd), 0) as bigint) from bookings b "
            + "where b.status = 'COMPLETED' and b.balance_due_at >= :now "
            + "and not exists (select 1 from payment_transactions p where p.booking_id = b.id "
            + "and p.kind = 'BALANCE' and p.status = 'SUCCEEDED' and p.allocation_status = 'APPLIED')",
            nativeQuery = true)
    Long sumCustomerOwedInTerm(@Param("now") Instant now);

    // Khách còn phải trả 70% đã quá hạn
    @Query(value = "select cast(coalesce(sum(b.balance_amount_vnd), 0) as bigint) from bookings b "
            + "where b.status = 'COMPLETED' and b.balance_due_at < :now "
            + "and not exists (select 1 from payment_transactions p where p.booking_id = b.id "
            + "and p.kind = 'BALANCE' and p.status = 'SUCCEEDED' and p.allocation_status = 'APPLIED')",
            nativeQuery = true)
    Long sumCustomerOwedOverdue(@Param("now") Instant now);

    // Đang chuyển cho NCC (toàn thời gian): lần chuyển PENDING hoặc UNKNOWN
    @Query(value = "select cast(coalesce(sum(p.amount_vnd), 0) as bigint) from payouts p "
            + "where p.status in ('PENDING', 'UNKNOWN')", nativeQuery = true)
    Long sumProviderInTransit();

    // Các mục cần kiểm tra
    @Query(value = "select count(*) from bookings b where b.settlement_status = 'ON_HOLD'", nativeQuery = true)
    Long countOnHoldBookings();

    @Query(value = "select count(*) from payment_transactions p where p.status = 'UNKNOWN'", nativeQuery = true)
    Long countUnknownPayments();

    @Query(value = "select count(*) from refunds r where r.status = 'UNKNOWN'", nativeQuery = true)
    Long countUnknownRefunds();

    @Query(value = "select count(*) from payouts p where p.status = 'UNKNOWN'", nativeQuery = true)
    Long countUnknownPayouts();
}
