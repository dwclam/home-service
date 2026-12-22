package com.homeservice.payment.repository;

import com.homeservice.payment.dto.request.CustomerPaymentSearchFilter;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.repository.specification.CustomerPaymentSpecification;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.Path;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.support.PageableExecutionUtils;

import java.time.Instant;
import java.util.List;

@RequiredArgsConstructor
class CustomerPaymentOrdersImpl implements CustomerPaymentOrders {
    private final EntityManager entityManager;

    @Override
    public Page<Long> findPaymentBookingIds(Long customerId, CustomerPaymentSearchFilter filter) {
        var match = CustomerPaymentSpecification.from(customerId, filter);
        var page = PageRequest.of(filter.getPage(), filter.getSize());
        var cb = entityManager.getCriteriaBuilder();
        var query = cb.createQuery(Long.class);
        var payment = query.from(PaymentTransaction.class);
        Path<Long> bookingId = payment.get("booking").get("id");

        // Page bookings, never individual attempts. The ID breaks ties between equal timestamps.
        query.select(bookingId)
                .where(match.toPredicate(payment, query, cb))
                .groupBy(bookingId)
                .orderBy(cb.desc(cb.greatest(payment.<Instant>get("createdAt"))), cb.desc(bookingId));
        List<Long> ids = page.getOffset() > Integer.MAX_VALUE ? List.of() : entityManager.createQuery(query)
                .setFirstResult((int) page.getOffset())
                .setMaxResults(page.getPageSize())
                .getResultList();
        return PageableExecutionUtils.getPage(ids, page, () -> countBookings(match));
    }

    private long countBookings(Specification<PaymentTransaction> match) {
        var cb = entityManager.getCriteriaBuilder();
        var query = cb.createQuery(Long.class);
        var payment = query.from(PaymentTransaction.class);
        query.select(cb.countDistinct(payment.get("booking").get("id")))
                .where(match.toPredicate(payment, query, cb));
        return entityManager.createQuery(query).getSingleResult();
    }
}
