package com.homeservice.earnings.repository;

import com.homeservice.booking.entity.Booking;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

// UC23: truy vấn thu nhập NCC (chỉ đọc). Không đụng repository của Thuỷ và Lâm.
public interface ProviderEarningsRepository extends Repository<Booking, Long> {

    // Phải trả: đơn đã chốt, tính theo thời điểm chốt
    @Query(value = "select cast(coalesce(sum(b.provider_due_vnd), 0) as bigint) from bookings b "
            + "where b.provider_id = :providerId and b.settlement_status = 'FINALIZED' "
            + "and b.settled_at >= :from and b.settled_at < :to", nativeQuery = true)
    Long sumDue(@Param("providerId") Long providerId, @Param("from") Instant from, @Param("to") Instant to);

    // Đã nhận: tổng số thực chuyển của các lần SUCCEEDED
    @Query(value = "select cast(coalesce(sum(p.settled_amount_vnd), 0) as bigint) from payouts p "
            + "where p.provider_id = :providerId and p.status = 'SUCCEEDED' "
            + "and p.settled_at >= :from and p.settled_at < :to", nativeQuery = true)
    Long sumPaid(@Param("providerId") Long providerId, @Param("from") Instant from, @Param("to") Instant to);

    // Đang chuyển: lần chuyển PENDING hoặc UNKNOWN (số yêu cầu, chưa phải tiền đã nhận)
    @Query(value = "select cast(coalesce(sum(p.amount_vnd), 0) as bigint) from payouts p "
            + "where p.provider_id = :providerId and p.status in ('PENDING', 'UNKNOWN') "
            + "and p.requested_at >= :from and p.requested_at < :to", nativeQuery = true)
    Long sumInTransit(@Param("providerId") Long providerId, @Param("from") Instant from, @Param("to") Instant to);

    // Dự kiến: phần NCC = giá đơn − ROUND_HALF_UP(giá đơn × phí nền tảng %), của đơn chưa chốt
    @Query(value = "select cast(coalesce(sum(b.total_amount_vnd "
            + "- round(b.total_amount_vnd * b.platform_fee_percent / 100.0)), 0) as bigint) from bookings b "
            + "where b.provider_id = :providerId "
            + "and b.status in ('CONFIRMED', 'IN_PROGRESS', 'COMPLETED') "
            + "and b.settlement_status <> 'FINALIZED' "
            + "and b.starts_at >= :from and b.starts_at < :to", nativeQuery = true)
    Long sumExpected(@Param("providerId") Long providerId, @Param("from") Instant from, @Param("to") Instant to);

    // Số đơn bị giữ xử lý
    @Query(value = "select count(*) from bookings b "
            + "where b.provider_id = :providerId and b.settlement_status = 'ON_HOLD'", nativeQuery = true)
    Long countOnHold(@Param("providerId") Long providerId);

    // Danh sách đơn đã chốt của NCC, mới chốt trước
    @Query(value = "select b from Booking b "
            + "where b.provider.accountId = :providerId "
            + "and b.settlementStatus = com.homeservice.booking.enums.SettlementStatus.FINALIZED "
            + "and b.settledAt >= :from and b.settledAt < :to "
            + "order by b.settledAt desc, b.id desc",
            countQuery = "select count(b) from Booking b "
                    + "where b.provider.accountId = :providerId "
                    + "and b.settlementStatus = com.homeservice.booking.enums.SettlementStatus.FINALIZED "
                    + "and b.settledAt >= :from and b.settledAt < :to")
    Page<Booking> findFinalizedByProvider(@Param("providerId") Long providerId,
                                          @Param("from") Instant from, @Param("to") Instant to,
                                          Pageable pageable);

    // Tiền chi trả theo từng đơn trong trang. Mỗi dòng: [bookingId, status, tổng amount, tổng settled]
    @Query("select p.booking.id, p.status, sum(p.amountVnd), sum(coalesce(p.settledAmountVnd, 0)) "
            + "from Payout p where p.booking.id in :bookingIds "
            + "and p.status in (com.homeservice.payment.enums.PayoutStatus.SUCCEEDED, "
            + "com.homeservice.payment.enums.PayoutStatus.PENDING, "
            + "com.homeservice.payment.enums.PayoutStatus.UNKNOWN) "
            + "group by p.booking.id, p.status")
    List<Object[]> sumPayoutsByBooking(@Param("bookingIds") Collection<Long> bookingIds);
}
