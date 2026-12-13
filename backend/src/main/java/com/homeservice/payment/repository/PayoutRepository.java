package com.homeservice.payment.repository;

import com.homeservice.payment.entity.Payout;
import com.homeservice.payment.enums.PayoutStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface PayoutRepository extends JpaRepository<Payout, Long> {
    boolean existsByBookingId(Long bookingId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM Payout p WHERE p.booking.id = :bookingId ORDER BY p.id ASC")
    List<Payout> findByBookingIdForUpdate(@Param("bookingId") Long bookingId);

    @Query("SELECT b.provider.accountId FROM Booking b WHERE b.id = :bookingId")
    Optional<Long> findBookingProviderId(@Param("bookingId") Long bookingId);

    @Query("SELECT p.booking.id FROM Payout p WHERE p.id = :payoutId")
    Optional<Long> findBookingIdById(@Param("payoutId") Long payoutId);

    @Query("SELECT p.id FROM Payout p WHERE p.transferChannelKey = :channel AND p.reconciliationKey = :key")
    Optional<Long> findIdByTransferChannelKeyAndReconciliationKey(@Param("channel") String channel, @Param("key") String key);

    @Query("SELECT p.id FROM Payout p WHERE p.transferChannelKey = :channel AND p.externalTransferReference = :ref")
    Optional<Long> findIdByTransferChannelKeyAndExternalTransferReference(@Param("channel") String channel, @Param("ref") String ref);

    @EntityGraph(attributePaths = {"booking", "provider", "provider.account"})
    Optional<Payout> findWithDetailsById(Long id);

    @EntityGraph(attributePaths = {"booking", "provider", "provider.account"})
    @Query("""
            SELECT p FROM Payout p
            WHERE (:status IS NULL OR p.status = :status)
              AND (:providerId IS NULL OR p.provider.accountId = :providerId)
              AND (:bookingId IS NULL OR p.booking.id = :bookingId)
              AND (:hasKeyword = false
                   OR LOWER(p.booking.bookingCode) LIKE :pattern ESCAPE '\\'
                   OR LOWER(p.merchantTransferReference) LIKE :pattern ESCAPE '\\'
                   OR LOWER(p.externalTransferReference) LIKE :pattern ESCAPE '\\'
                   OR LOWER(p.provider.businessName) LIKE :pattern ESCAPE '\\'
                   OR LOWER(p.provider.account.email) LIKE :pattern ESCAPE '\\')
            """)
    Page<Payout> searchForAdmin(@Param("status") PayoutStatus status, @Param("providerId") Long providerId,
                                @Param("bookingId") Long bookingId, @Param("hasKeyword") boolean hasKeyword,
                                @Param("pattern") String pattern, Pageable pageable);

    @EntityGraph(attributePaths = "booking")
    @Query("SELECT p FROM Payout p WHERE p.provider.accountId = :providerId AND (:status IS NULL OR p.status = :status)")
    Page<Payout> findByProviderAccountId(@Param("providerId") Long providerId, @Param("status") PayoutStatus status,
                                         Pageable pageable);
}
