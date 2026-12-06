package com.homeservice.report.repository;

import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.enums.SettlementStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

// UC34: truy vấn báo cáo (chỉ đọc). Công thức và mốc thời gian giữ cùng cách với dashboard UC32.
public interface ReportRepository extends Repository<Booking, Long> {

    // Ba nguồn tiền thành công, cùng dạng cột. kind/status ép về text vì cột trong DB có thể là kiểu enum.
    String MONEY_UNION =
            "select 'PAYMENT' as txn_type, p.id as id, p.booking_id as booking_id, cast(p.kind as text) as detail, "
                    + "p.received_amount_vnd as amount_vnd, p.succeeded_at as occurred_at, p.merchant_reference as reference "
                    + "from payment_transactions p where p.status = 'SUCCEEDED' "
                    + "union all "
                    + "select 'REFUND', r.id, pt.booking_id, 'REFUND', r.settled_amount_vnd, r.settled_at, "
                    + "r.merchant_refund_reference "
                    + "from refunds r join payment_transactions pt on pt.id = r.payment_transaction_id "
                    + "where r.status = 'SUCCEEDED' "
                    + "union all "
                    + "select 'PAYOUT', po.id, po.booking_id, 'PAYOUT', po.settled_amount_vnd, po.settled_at, "
                    + "po.merchant_transfer_reference "
                    + "from payouts po where po.status = 'SUCCEEDED'";

    // ---------- Báo cáo đơn hoàn thành (lọc theo completed_at) ----------

    @Query(value = "select b from Booking b join fetch b.provider p join fetch p.account "
            + "where b.status = com.homeservice.booking.enums.BookingStatus.COMPLETED "
            + "and b.completedAt >= :from and b.completedAt < :to "
            + "and (:settlementStatus is null or b.settlementStatus = :settlementStatus) "
            + "and (:providerId is null or p.accountId = :providerId) "
            + "order by b.completedAt desc, b.id desc",
            countQuery = "select count(b) from Booking b "
                    + "where b.status = com.homeservice.booking.enums.BookingStatus.COMPLETED "
                    + "and b.completedAt >= :from and b.completedAt < :to "
                    + "and (:settlementStatus is null or b.settlementStatus = :settlementStatus) "
                    + "and (:providerId is null or b.provider.accountId = :providerId)")
    Page<Booking> searchCompleted(@Param("from") Instant from, @Param("to") Instant to,
                                  @Param("settlementStatus") SettlementStatus settlementStatus,
                                  @Param("providerId") Long providerId, Pageable pageable);

    // Một dòng: [số đơn, tổng giá trị, tổng hoa hồng, tổng phần NCC]
    @Query("select count(b), coalesce(sum(b.totalAmountVnd), 0L), coalesce(sum(b.platformFeeVnd), 0L), "
            + "coalesce(sum(b.providerDueVnd), 0L) from Booking b "
            + "where b.status = com.homeservice.booking.enums.BookingStatus.COMPLETED "
            + "and b.completedAt >= :from and b.completedAt < :to "
            + "and (:settlementStatus is null or b.settlementStatus = :settlementStatus) "
            + "and (:providerId is null or b.provider.accountId = :providerId)")
    List<Object[]> totalsCompleted(@Param("from") Instant from, @Param("to") Instant to,
                                   @Param("settlementStatus") SettlementStatus settlementStatus,
                                   @Param("providerId") Long providerId);

    // ---------- Báo cáo giao dịch tiền (lọc theo thời điểm giao dịch thành công) ----------

    // Mỗi dòng: [loại, id, bookingId, chi tiết, số tiền, thời điểm, mã tham chiếu]
    @Query(value = "select t.txn_type, t.id, t.booking_id, t.detail, t.amount_vnd, t.occurred_at, t.reference "
            + "from (" + MONEY_UNION + ") t "
            + "where t.occurred_at >= :from and t.occurred_at < :to "
            + "and (cast(:type as text) is null or t.txn_type = cast(:type as text)) "
            + "order by t.occurred_at desc, t.id desc limit :limit offset :offset", nativeQuery = true)
    List<Object[]> searchMoney(@Param("from") Instant from, @Param("to") Instant to,
                               @Param("type") String type,
                               @Param("limit") int limit, @Param("offset") long offset);

    @Query(value = "select count(*) from (" + MONEY_UNION + ") t "
            + "where t.occurred_at >= :from and t.occurred_at < :to "
            + "and (cast(:type as text) is null or t.txn_type = cast(:type as text))", nativeQuery = true)
    Long countMoney(@Param("from") Instant from, @Param("to") Instant to, @Param("type") String type);

    // Mỗi dòng: [loại, số giao dịch, tổng số tiền]
    @Query(value = "select t.txn_type, count(*), cast(coalesce(sum(t.amount_vnd), 0) as bigint) "
            + "from (" + MONEY_UNION + ") t "
            + "where t.occurred_at >= :from and t.occurred_at < :to "
            + "and (cast(:type as text) is null or t.txn_type = cast(:type as text)) "
            + "group by t.txn_type", nativeQuery = true)
    List<Object[]> totalsMoney(@Param("from") Instant from, @Param("to") Instant to,
                               @Param("type") String type);
}
