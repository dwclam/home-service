package com.homeservice.payment.entity;

import com.homeservice.booking.entity.Booking;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "booking_refund_accounts", check = {
        @CheckConstraint(name = "ck_refund_account_bank_name", constraint = "TRIM(bank_name) <> ''"),
        @CheckConstraint(name = "ck_refund_account_number", constraint = "TRIM(account_number_encrypted) <> ''"),
        @CheckConstraint(name = "ck_refund_account_holder", constraint = "TRIM(account_holder_name) <> ''")
})
@Getter
@Setter
public class BookingRefundAccount {
    @Id
    @Column(name = "booking_id")
    private Long bookingId;

    @OneToOne(fetch = FetchType.LAZY)
    @MapsId
    @JoinColumn(name = "booking_id")
    private Booking booking;

    @Column(name = "bank_name", length = 100, nullable = false)
    private String bankName;

    @Column(name = "account_number_encrypted", columnDefinition = "TEXT", nullable = false)
    private String accountNumberEncrypted;

    @Column(name = "account_holder_name", length = 150, nullable = false)
    private String accountHolderName;

    @Column(name = "submitted_by_customer_id", nullable = false)
    private Long submittedByCustomerId;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
