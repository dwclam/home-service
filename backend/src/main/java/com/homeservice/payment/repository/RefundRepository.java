package com.homeservice.payment.repository;

import com.homeservice.payment.entity.Refund;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.repository.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.List;

/** Read-only refund queries for customer history and admin reconciliation (PAY-08). */
@Transactional(readOnly = true)
public interface RefundRepository extends Repository<Refund, Long> {

    @EntityGraph(attributePaths = {"paymentTransaction", "processedByAdmin"})
    List<Refund> findByPaymentTransactionIdInOrderByCreatedAtAsc(Collection<Long> paymentTransactionIds);
}
