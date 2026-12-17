package com.homeservice.payment.repository;

import com.homeservice.payment.entity.Refund;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface RefundRepository extends JpaRepository<Refund, Long>, JpaSpecificationExecutor<Refund> {
    @EntityGraph(attributePaths = {"paymentTransaction", "processedByAdmin"})
    List<Refund> findByPaymentTransactionIdInOrderByCreatedAtAsc(Collection<Long> paymentTransactionIds);

    @Override
    @EntityGraph(attributePaths = {"paymentTransaction.booking.customer", "processedByAdmin"})
    Page<Refund> findAll(Specification<Refund> spec, Pageable pageable);

    @EntityGraph(attributePaths = {"paymentTransaction.booking.customer", "processedByAdmin"})
    Optional<Refund> findWithDetailsById(Long id);

    @Query("SELECT r.paymentTransaction.booking.id FROM Refund r WHERE r.id = :refundId")
    Optional<Long> findBookingIdById(@Param("refundId") Long refundId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM Refund r WHERE r.paymentTransaction.booking.id = :bookingId ORDER BY r.id ASC")
    List<Refund> findByBookingIdForUpdate(@Param("bookingId") Long bookingId);

    @Query("SELECT r.id FROM Refund r WHERE r.processor = :processor AND r.externalRefundId = :externalRefundId")
    Optional<Long> findIdByProcessorAndExternalRefundId(@Param("processor") String processor,
                                                       @Param("externalRefundId") String externalRefundId);

    Optional<Refund> findByMerchantRefundReference(String merchantRefundReference);

    @Query("""
            SELECT COALESCE(SUM(r.settledAmountVnd), 0) FROM Refund r
            WHERE r.paymentTransaction.booking.id = :bookingId
              AND r.status = com.homeservice.payment.enums.RefundStatus.SUCCEEDED
            """)
    long sumSucceededSettledAmountByBookingId(@Param("bookingId") Long bookingId);

    @Query("""
            SELECT COALESCE(SUM(r.settledAmountVnd), 0) FROM Refund r
            WHERE r.paymentTransaction.booking.customer.id = :customerId
              AND r.status = com.homeservice.payment.enums.RefundStatus.SUCCEEDED
            """)
    long sumSucceededSettledAmountByCustomerId(@Param("customerId") Long customerId);

    @Query("""
            SELECT COUNT(r) FROM Refund r
            WHERE r.paymentTransaction.booking.customer.id = :customerId
              AND r.status IN (
                com.homeservice.payment.enums.RefundStatus.PENDING,
                com.homeservice.payment.enums.RefundStatus.UNKNOWN
              )
            """)
    long countOpenRefundsByCustomerId(@Param("customerId") Long customerId);
}
