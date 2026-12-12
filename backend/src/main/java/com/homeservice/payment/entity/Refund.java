package com.homeservice.payment.entity;

import com.homeservice.account.entity.Account;
import com.homeservice.payment.enums.RefundFailureCode;
import com.homeservice.payment.enums.RefundStatus;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Entity
@Table(name = "refunds",
        indexes = {
                @Index(name = "idx_refunds_payment_status", columnList = "payment_transaction_id, status"),
                @Index(name = "idx_refunds_status_requested_at", columnList = "status, requested_at")
        },
        uniqueConstraints = @UniqueConstraint(name = "uk_refunds_processor_external_refund_id",
                columnNames = {"processor", "external_refund_id"}),
        check = {
                @CheckConstraint(name = "ck_refunds_processor_nonblank",
                        constraint = "TRIM(processor) <> ''"),
                @CheckConstraint(name = "ck_refunds_merchant_ref_nonblank",
                        constraint = "TRIM(merchant_refund_reference) <> ''"),
                @CheckConstraint(name = "ck_refunds_amount_pos",
                        constraint = "amount_vnd > 0"),
                @CheckConstraint(name = "ck_refunds_settled_amount_pos",
                        constraint = "settled_amount_vnd IS NULL OR settled_amount_vnd > 0"),
                @CheckConstraint(name = "ck_refunds_fee_nonneg",
                        constraint = "processing_fee_vnd IS NULL OR processing_fee_vnd >= 0"),
                @CheckConstraint(name = "ck_refunds_succeeded_fields",
                        constraint = "status <> 'SUCCEEDED' OR (settled_amount_vnd IS NOT NULL AND settled_amount_vnd > 0 AND settled_at IS NOT NULL)"),
                @CheckConstraint(name = "ck_refunds_settled_only_succeeded",
                        constraint = "status = 'SUCCEEDED' OR (settled_amount_vnd IS NULL AND settled_at IS NULL)"),
                @CheckConstraint(name = "ck_refunds_external_id_nonblank",
                        constraint = "external_refund_id IS NULL OR TRIM(external_refund_id) <> ''")
        })
@Getter
@Setter
@NoArgsConstructor
public class Refund {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "payment_transaction_id", nullable = false)
    private PaymentTransaction paymentTransaction;

    @Column(name = "processor", length = 30, nullable = false)
    private String processor;

    @Column(name = "merchant_refund_reference", length = 100, nullable = false, unique = true)
    private String merchantRefundReference;

    @Column(name = "external_refund_id", length = 150)
    private String externalRefundId;

    @Column(name = "amount_vnd", nullable = false)
    private Long amountVnd;

    @Column(name = "settled_amount_vnd")
    private Long settledAmountVnd;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false)
    private RefundStatus status = RefundStatus.PENDING;

    @Column(name = "processing_fee_vnd")
    private Long processingFeeVnd;

    @Column(name = "requested_at", nullable = false)
    private Instant requestedAt;

    @Column(name = "settled_at")
    private Instant settledAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "processed_by_admin_id")
    private Account processedByAdmin;

    @Column(name = "bank_name_snapshot", length = 100, updatable = false)
    private String bankNameSnapshot;

    @Column(name = "bank_account_number_encrypted_snapshot", columnDefinition = "TEXT", updatable = false)
    private String bankAccountNumberEncryptedSnapshot;

    @Column(name = "bank_account_holder_name_snapshot", length = 150, updatable = false)
    private String bankAccountHolderNameSnapshot;

    @Enumerated(EnumType.STRING)
    @Column(name = "failure_code", length = 40)
    private RefundFailureCode failureCode;

    @Column(name = "failure_reason", columnDefinition = "TEXT")
    private String failureReason;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    public void prePersist() {
        Instant now = Instant.now();
        if (this.createdAt == null) {
            this.createdAt = now;
        }
        if (this.updatedAt == null) {
            this.updatedAt = now;
        }
        if (this.status == null) {
            this.status = RefundStatus.PENDING;
        }
    }

    @PreUpdate
    public void preUpdate() {
        this.updatedAt = Instant.now();
    }
}
