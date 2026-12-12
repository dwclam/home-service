package com.homeservice.payment.repository;

import com.homeservice.payment.entity.BookingRefundAccount;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface BookingRefundAccountRepository extends JpaRepository<BookingRefundAccount, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT a FROM BookingRefundAccount a WHERE a.bookingId = :bookingId")
    Optional<BookingRefundAccount> findByBookingIdForUpdate(@Param("bookingId") Long bookingId);

    List<BookingRefundAccount> findByBookingIdIn(Collection<Long> bookingIds);
}
