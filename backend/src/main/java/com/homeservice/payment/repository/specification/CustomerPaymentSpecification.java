package com.homeservice.payment.repository.specification;

import com.homeservice.payment.dto.request.CustomerPaymentSearchFilter;
import com.homeservice.payment.entity.PaymentTransaction;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Mandatory ownership predicate is kept separate from admin search and cannot be overridden by query parameters. */
public final class CustomerPaymentSpecification {

    private CustomerPaymentSpecification() { }

    public static Specification<PaymentTransaction> from(Long customerId, CustomerPaymentSearchFilter filter) {
        if (filter.getCreatedFrom() != null && filter.getCreatedTo() != null
                && filter.getCreatedFrom().isAfter(filter.getCreatedTo())) {
            throw new IllegalArgumentException("Thời gian bắt đầu lọc không được sau thời gian kết thúc.");
        }
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            predicates.add(cb.equal(root.get("booking").get("customer").get("id"), customerId));
            if (filter.getBookingId() != null) {
                predicates.add(cb.equal(root.get("booking").get("id"), filter.getBookingId()));
            }
            if (filter.getKeyword() != null && !filter.getKeyword().trim().isEmpty()) {
                String trimmed = filter.getKeyword().trim();
                String escaped = trimmed.toLowerCase(Locale.ROOT)
                        .replace("\\", "\\\\")
                        .replace("%", "\\%")
                        .replace("_", "\\_");
                String likePattern = "%" + escaped + "%";

                List<Predicate> keywordPredicates = new ArrayList<>();
                keywordPredicates.add(cb.like(cb.lower(root.get("booking").get("bookingCode")), likePattern, '\\'));
                keywordPredicates.add(cb.like(cb.lower(root.get("booking").get("serviceTitleSnapshot")), likePattern, '\\'));
                keywordPredicates.add(cb.like(cb.lower(root.get("merchantReference")), likePattern, '\\'));

                if (trimmed.matches("^[1-9]\\d{0,17}$")) {
                    try {
                        long parsedBookingId = Long.parseLong(trimmed);
                        keywordPredicates.add(cb.equal(root.get("booking").get("id"), parsedBookingId));
                    } catch (NumberFormatException ignored) {
                        // Ignore overflow and continue with text search predicates
                    }
                }
                predicates.add(cb.or(keywordPredicates.toArray(Predicate[]::new)));
            }
            if (filter.getKind() != null) {
                predicates.add(cb.equal(root.get("kind"), filter.getKind()));
            }
            if (filter.getStatus() != null) {
                predicates.add(cb.equal(root.get("status"), filter.getStatus()));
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
