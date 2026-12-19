package com.homeservice.payment.repository.specification;

import com.homeservice.payment.dto.request.AdminPaymentSearchFilter;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.entity.Refund;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundStatus;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public final class PaymentTransactionSpecification {

    private PaymentTransactionSpecification() {
    }

    public static Specification<PaymentTransaction> needsAttention() {
        return (root, query, cb) -> cb.or(
                cb.equal(root.get("status"), PaymentStatus.UNKNOWN),
                cb.and(cb.equal(root.get("status"), PaymentStatus.SUCCEEDED),
                        cb.or(cb.equal(root.get("allocationStatus"), PaymentAllocationStatus.UNRESOLVED),
                                cb.isNull(root.get("refundDueVnd"))))
        );
    }

    public static Specification<PaymentTransaction> from(AdminPaymentSearchFilter filter) {
        if (filter != null && filter.getCreatedFrom() != null && filter.getCreatedTo() != null
                && filter.getCreatedFrom().isAfter(filter.getCreatedTo())) {
            throw new IllegalArgumentException("Thời điểm bắt đầu lọc không được sau thời điểm kết thúc.");
        }

        return (root, query, cb) -> {
            if (filter == null) {
                return cb.conjunction();
            }

            List<Predicate> predicates = new ArrayList<>();
            if (filter.getBookingId() != null) {
                predicates.add(cb.equal(root.get("booking").get("id"), filter.getBookingId()));
            }
            if (filter.getCustomerId() != null) {
                predicates.add(cb.equal(root.get("booking").get("customer").get("id"), filter.getCustomerId()));
            }
            if (filter.getKind() != null) {
                predicates.add(cb.equal(root.get("kind"), filter.getKind()));
            }
            if (filter.getStatus() != null) {
                predicates.add(cb.equal(root.get("status"), filter.getStatus()));
            }
            if (filter.getAllocationStatus() != null) {
                predicates.add(cb.equal(root.get("allocationStatus"), filter.getAllocationStatus()));
            }
            if (filter.getRefundReason() != null) {
                predicates.add(cb.equal(root.get("refundReason"), filter.getRefundReason()));
            }
            if (Boolean.TRUE.equals(filter.getPendingRefundObligation())) {
                var settled = query.subquery(Long.class);
                var refund = settled.from(Refund.class);
                settled.select(cb.coalesce(cb.sum(refund.<Long>get("settledAmountVnd")), 0L))
                        .where(cb.equal(refund.get("paymentTransaction"), root),
                                cb.equal(refund.get("status"), RefundStatus.SUCCEEDED));
                predicates.add(cb.equal(root.get("status"), PaymentStatus.SUCCEEDED));
                predicates.add(cb.gt(root.get("refundDueVnd"), settled));
            }
            if (Boolean.TRUE.equals(filter.getNeedsAttention())) {
                predicates.add(needsAttention().toPredicate(root, query, cb));
            }
            if (filter.getKeyword() != null && !filter.getKeyword().trim().isEmpty()) {
                String keyword = filter.getKeyword().trim().toLowerCase(Locale.ROOT)
                        .replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
                String pattern = "%" + keyword + "%";
                var booking = root.get("booking");
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("merchantReference")), pattern, '\\'),
                        cb.like(cb.lower(root.get("externalTransactionId")), pattern, '\\'),
                        cb.like(cb.lower(booking.get("bookingCode")), pattern, '\\'),
                        cb.like(cb.lower(booking.get("customer").get("email")), pattern, '\\')
                ));
            }
            if (filter.getCreatedFrom() != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), filter.getCreatedFrom()));
            }
            if (filter.getCreatedTo() != null) {
                predicates.add(cb.lessThan(root.get("createdAt"), filter.getCreatedTo()));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }
}
