package com.homeservice.payment.repository.specification;

import com.homeservice.payment.dto.request.AdminGatewayEventSearchFilter;
import com.homeservice.payment.entity.GatewayEvent;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public final class GatewayEventSpecification {

    private GatewayEventSpecification() {
    }

    public static Specification<GatewayEvent> from(AdminGatewayEventSearchFilter filter) {
        if (filter != null && filter.getReceivedFrom() != null && filter.getReceivedTo() != null
                && filter.getReceivedFrom().isAfter(filter.getReceivedTo())) {
            throw new IllegalArgumentException("Thời điểm bắt đầu lọc không được sau thời điểm kết thúc.");
        }

        return (root, query, cb) -> {
            if (filter == null) {
                return cb.conjunction();
            }

            List<Predicate> predicates = new ArrayList<>();
            if (filter.getProcessingStatus() != null) {
                predicates.add(cb.equal(root.get("processingStatus"), filter.getProcessingStatus()));
            }
            if (filter.getEventType() != null) {
                predicates.add(cb.equal(root.get("eventType"), filter.getEventType()));
            }
            if (filter.getPaymentTransactionId() != null) {
                predicates.add(cb.equal(root.get("paymentTransaction").get("id"), filter.getPaymentTransactionId()));
            }
            if (Boolean.TRUE.equals(filter.getOrphanOnly())) {
                predicates.add(cb.isNull(root.get("paymentTransaction")));
                predicates.add(cb.isNull(root.get("refund")));
            }
            if (filter.getKeyword() != null && !filter.getKeyword().trim().isEmpty()) {
                String keyword = filter.getKeyword().trim().toLowerCase(Locale.ROOT)
                        .replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
                String pattern = "%" + keyword + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("merchantReference")), pattern, '\\'),
                        cb.like(cb.lower(root.get("externalReference")), pattern, '\\'),
                        cb.like(cb.lower(root.get("eventKey")), pattern, '\\')
                ));
            }
            if (filter.getReceivedFrom() != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("receivedAt"), filter.getReceivedFrom()));
            }
            if (filter.getReceivedTo() != null) {
                predicates.add(cb.lessThan(root.get("receivedAt"), filter.getReceivedTo()));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }
}
