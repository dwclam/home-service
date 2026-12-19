package com.homeservice.payment.repository.specification;

import com.homeservice.payment.dto.request.AdminRefundSearchFilter;
import com.homeservice.payment.entity.Refund;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;

import java.util.ArrayList;
import java.util.Locale;

public final class RefundSpecification {
    private RefundSpecification() {}

    public static Specification<Refund> from(AdminRefundSearchFilter filter) {
        if (filter.getRequestedFrom() != null && filter.getRequestedTo() != null
                && filter.getRequestedFrom().isAfter(filter.getRequestedTo())) {
            throw new IllegalArgumentException("Thời điểm bắt đầu lọc không được sau thời điểm kết thúc.");
        }
        return (root, query, cb) -> {
            var predicates = new ArrayList<Predicate>();
            var payment = root.get("paymentTransaction");
            var booking = payment.get("booking");
            if (filter.getStatus() != null) {
                predicates.add(cb.equal(root.get("status"), filter.getStatus()));
            }
            if (filter.getBookingId() != null) {
                predicates.add(cb.equal(booking.get("id"), filter.getBookingId()));
            }
            if (filter.getPaymentTransactionId() != null) {
                predicates.add(cb.equal(payment.get("id"), filter.getPaymentTransactionId()));
            }
            if (filter.getCustomerId() != null) {
                predicates.add(cb.equal(booking.get("customer").get("id"), filter.getCustomerId()));
            }
            if (filter.getKeyword() != null && !filter.getKeyword().isBlank()) {
                String escaped = filter.getKeyword().trim().toLowerCase(Locale.ROOT)
                        .replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
                String pattern = "%" + escaped + "%";
                predicates.add(cb.or(cb.like(cb.lower(root.get("merchantRefundReference")), pattern, '\\'),
                        cb.like(cb.lower(root.get("externalRefundId")), pattern, '\\'),
                        cb.like(cb.lower(payment.get("merchantReference")), pattern, '\\'),
                        cb.like(cb.lower(booking.get("bookingCode")), pattern, '\\'),
                        cb.like(cb.lower(booking.get("customer").get("email")), pattern, '\\')));
            }
            if (filter.getRequestedFrom() != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("requestedAt"), filter.getRequestedFrom()));
            }
            if (filter.getRequestedTo() != null) {
                predicates.add(cb.lessThan(root.get("requestedAt"), filter.getRequestedTo()));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }
}
