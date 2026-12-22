package com.homeservice.payment.repository;

import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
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
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Repository
public interface PaymentTransactionRepository extends JpaRepository<PaymentTransaction, Long>,
        JpaSpecificationExecutor<PaymentTransaction>, CustomerPaymentOrders {

    @Override
    @EntityGraph(attributePaths = {"booking", "booking.customer"})
    Page<PaymentTransaction> findAll(Specification<PaymentTransaction> specification, Pageable pageable);

    /**
     * In-flight/unresolved payment statuses that block creating a new payment attempt for the same (booking, kind).
     */
    Set<PaymentStatus> OPEN_STATUSES = Set.of(
            PaymentStatus.CREATED,
            PaymentStatus.PENDING,
            PaymentStatus.UNKNOWN
    );

    /**
     * Unconfirmed initial statuses eligible for automatic timeout expiration once {@code expiresAt <= now}.
     * Explicitly excludes {@link PaymentStatus#UNKNOWN}, which must always be reconciled by gateway/admin.
     */
    Set<PaymentStatus> EXPIRABLE_STATUSES = Set.of(
            PaymentStatus.CREATED,
            PaymentStatus.PENDING
    );

    @Query("SELECT p.id FROM PaymentTransaction p " +
           "WHERE p.status IN :statuses " +
           "AND p.expiresAt IS NOT NULL " +
           "AND p.expiresAt <= :now " +
           "ORDER BY p.expiresAt ASC, p.id ASC")
    List<Long> findOverduePaymentIds(
            @Param("statuses") Collection<PaymentStatus> statuses,
            @Param("now") Instant now,
            Pageable pageable
    );

    List<PaymentTransaction> findByBookingId(Long bookingId);

    List<PaymentTransaction> findByBookingIdOrderByCreatedAtAsc(Long bookingId);

    @Query("""
            SELECT p FROM PaymentTransaction p JOIN FETCH p.booking b
            WHERE b.customer.id = :customerId AND b.id IN :bookingIds
            ORDER BY p.createdAt DESC, p.id DESC
            """)
    List<PaymentTransaction> findCustomerPaymentHistory(@Param("customerId") Long customerId,
                                                       @Param("bookingIds") Collection<Long> bookingIds);

    Optional<PaymentTransaction> findByMerchantReference(String merchantReference);

    /**
     * Scalar payment ID lookup for read-only VNPay Return URL redirects without loading entities.
     */
    @Query("SELECT p.id FROM PaymentTransaction p WHERE p.merchantReference = :merchantReference")
    Optional<Long> findIdByMerchantReference(@Param("merchantReference") String merchantReference);

    /**
     * Scalar payment ID lookup by gateway external transaction ID so reconciliation can detect
     * cross-payment collisions without loading unrelated entities into Hibernate's 1st-level cache.
     */
    @Query("SELECT p.id FROM PaymentTransaction p " +
           "WHERE p.processor = :processor AND p.externalTransactionId = :externalTransactionId")
    Optional<Long> findIdByProcessorAndExternalTransactionId(
            @Param("processor") String processor,
            @Param("externalTransactionId") String externalTransactionId
    );

    /**
     * Scalar booking ID lookup for IPN/callback flows so callers lock {@code Booking} FIRST
     * ({@code Booking -> PaymentTransaction}) without loading a {@code PaymentTransaction} entity
     * into Hibernate's persistence context before acquiring the row lock.
     */
    @Query("SELECT p.booking.id FROM PaymentTransaction p WHERE p.merchantReference = :merchantReference")
    Optional<Long> findBookingIdByMerchantReference(@Param("merchantReference") String merchantReference);

    /**
     * Scalar booking ID lookup for {@code /sync} flows so callers lock {@code Booking} FIRST
     * ({@code Booking -> PaymentTransaction}) without populating Hibernate's 1st-level cache beforehand.
     */
    @Query("SELECT p.booking.id FROM PaymentTransaction p WHERE p.id = :id")
    Optional<Long> findBookingIdById(@Param("id") Long id);

    /**
     * Acquires a pessimistic write lock on a payment transaction by merchant reference.
     * <p>
     * <strong>Lock-ordering requirement:</strong> Caller MUST already hold a pessimistic write lock
     * on the owning {@code Booking} ({@code Booking -> PaymentTransaction}) before calling this method
     * to prevent deadlocks with customer/provider/admin cancellation flows. Use
     * {@link #findBookingIdByMerchantReference(String)} first when only {@code merchantReference} is known.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM PaymentTransaction p WHERE p.merchantReference = :merchantReference")
    Optional<PaymentTransaction> findByMerchantReferenceForUpdate(@Param("merchantReference") String merchantReference);

    /**
     * Acquires a pessimistic write lock on a payment transaction by ID.
     * <p>
     * <strong>Lock-ordering requirement:</strong> Caller MUST already hold a pessimistic write lock
     * on the owning {@code Booking} ({@code Booking -> PaymentTransaction}). Use
     * {@link #findBookingIdById(Long)} first when only {@code paymentId} is known.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM PaymentTransaction p WHERE p.id = :id")
    Optional<PaymentTransaction> findByIdForUpdate(@Param("id") Long id);

    @Query("SELECT p FROM PaymentTransaction p " +
           "JOIN FETCH p.booking b " +
           "JOIN FETCH b.customer " +
           "WHERE p.id = :id")
    Optional<PaymentTransaction> findByIdWithBookingAndCustomer(@Param("id") Long id);

    Optional<PaymentTransaction> findByBookingIdAndKindAndClientRequestKey(
            Long bookingId,
            PaymentKind kind,
            UUID clientRequestKey
    );

    List<PaymentTransaction> findByBookingIdAndClientRequestKey(Long bookingId, UUID clientRequestKey);

    Optional<PaymentTransaction> findByProcessorAndExternalTransactionId(
            String processor,
            String externalTransactionId
    );

    Optional<PaymentTransaction> findFirstByBookingIdAndKindAndStatusOrderByCreatedAtDesc(
            Long bookingId,
            PaymentKind kind,
            PaymentStatus status
    );

    Optional<PaymentTransaction> findFirstByBookingIdAndKindAndStatusAndAllocationStatusOrderByCreatedAtDesc(
            Long bookingId,
            PaymentKind kind,
            PaymentStatus status,
            PaymentAllocationStatus allocationStatus
    );

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM PaymentTransaction p " +
           "WHERE p.booking.id = :bookingId " +
           "ORDER BY p.id ASC")
    List<PaymentTransaction> findByBookingIdForUpdate(@Param("bookingId") Long bookingId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM PaymentTransaction p " +
           "WHERE p.booking.id = :bookingId AND p.kind = :kind " +
           "AND p.status = :status AND p.allocationStatus = :allocationStatus " +
           "ORDER BY p.id ASC")
    List<PaymentTransaction> findByBookingIdAndKindAndStatusAndAllocationStatusForUpdate(
            @Param("bookingId") Long bookingId,
            @Param("kind") PaymentKind kind,
            @Param("status") PaymentStatus status,
            @Param("allocationStatus") PaymentAllocationStatus allocationStatus
    );

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM PaymentTransaction p " +
           "WHERE p.booking.id = :bookingId AND p.kind = :kind " +
           "AND p.status IN :statuses " +
           "ORDER BY p.id ASC")
    List<PaymentTransaction> findByBookingIdAndKindAndStatusInForUpdate(
            @Param("bookingId") Long bookingId,
            @Param("kind") PaymentKind kind,
            @Param("statuses") Collection<PaymentStatus> statuses
    );

    boolean existsByBookingIdAndKindAndStatusIn(
            Long bookingId,
            PaymentKind kind,
            Collection<PaymentStatus> statuses
    );

    boolean existsByBookingIdAndKindAndStatusAndAllocationStatus(
            Long bookingId,
            PaymentKind kind,
            PaymentStatus status,
            PaymentAllocationStatus allocationStatus
    );

    @Query("SELECT COALESCE(SUM(p.receivedAmountVnd), 0) FROM PaymentTransaction p " +
           "WHERE p.booking.id = :bookingId " +
           "AND p.status = com.homeservice.payment.enums.PaymentStatus.SUCCEEDED")
    long sumSucceededReceivedAmountByBookingId(@Param("bookingId") Long bookingId);

    @Query("SELECT COALESCE(SUM(p.refundDueVnd), 0) FROM PaymentTransaction p " +
           "WHERE p.booking.id = :bookingId " +
           "AND p.status = com.homeservice.payment.enums.PaymentStatus.SUCCEEDED " +
           "AND p.refundDueVnd IS NOT NULL")
    long sumKnownRefundDueByBookingId(@Param("bookingId") Long bookingId);

    @Query("SELECT CASE WHEN COUNT(p) > 0 THEN true ELSE false END FROM PaymentTransaction p " +
           "WHERE p.booking.id = :bookingId AND (" +
           "  p.status IN (" +
           "    com.homeservice.payment.enums.PaymentStatus.CREATED, " +
           "    com.homeservice.payment.enums.PaymentStatus.PENDING, " +
           "    com.homeservice.payment.enums.PaymentStatus.UNKNOWN" +
           "  ) " +
           "  OR (" +
           "    p.status = com.homeservice.payment.enums.PaymentStatus.SUCCEEDED " +
           "    AND (p.allocationStatus = com.homeservice.payment.enums.PaymentAllocationStatus.UNRESOLVED " +
           "         OR p.refundDueVnd IS NULL)" +
           "  )" +
           ")")
    boolean hasUnresolvedRefundObligationByBookingId(@Param("bookingId") Long bookingId);

    @Query("SELECT COALESCE(SUM(p.receivedAmountVnd), 0) FROM PaymentTransaction p " +
           "WHERE p.booking.customer.id = :customerId " +
           "AND p.status = com.homeservice.payment.enums.PaymentStatus.SUCCEEDED")
    long sumSucceededReceivedAmountByCustomerId(@Param("customerId") Long customerId);

    @Query("SELECT COUNT(p) FROM PaymentTransaction p " +
           "WHERE p.booking.customer.id = :customerId " +
           "AND p.status IN :statuses")
    long countByCustomerIdAndStatusIn(
            @Param("customerId") Long customerId,
            @Param("statuses") Collection<PaymentStatus> statuses
    );

    @Query("SELECT COUNT(p) FROM PaymentTransaction p " +
           "WHERE p.booking.customer.id = :customerId")
    long countByCustomerId(@Param("customerId") Long customerId);
}
