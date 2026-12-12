package com.homeservice.payment.repository.specification;

import com.homeservice.payment.dto.request.AdminPaymentSearchFilter;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentStatus;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public final class PaymentTransactionSpecification {

    private PaymentTransactionSpecification() {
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
            if (Boolean.TRUE.equals(filter.getNeedsAttention())) {
                predicates.add(cb.or(
                        cb.equal(root.get("status"), PaymentStatus.UNKNOWN),
                        cb.equal(root.get("allocationStatus"), PaymentAllocationStatus.UNRESOLVED),
                        cb.equal(root.get("allocationStatus"), PaymentAllocationStatus.RETURN_REQUIRED),
                        cb.and(cb.isNotNull(root.get("refundDueVnd")), cb.greaterThan(root.get("refundDueVnd"), 0L))
                ));
            }
            if (filter.getKeyword() != null && !filter.getKeyword().trim().isEmpty()) {
                String keyword = filter.getKeyword().trim().toLowerCase(Locale.ROOT)
                        .replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
                String pattern = "%" + keyword + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("merchantReference")), pattern, '\\'),
                        cb.like(cb.lower(root.get("externalTransactionId")), pattern, '\\'),
                        cb.like(cb.lower(root.get("booking").get("bookingCode")), pattern, '\\')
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
