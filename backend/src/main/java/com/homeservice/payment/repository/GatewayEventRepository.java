package com.homeservice.payment.repository;

import com.homeservice.payment.entity.GatewayEvent;
import com.homeservice.payment.enums.GatewayEventProcessingStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface GatewayEventRepository extends JpaRepository<GatewayEvent, Long>, JpaSpecificationExecutor<GatewayEvent> {

    @Override
    @EntityGraph(attributePaths = {"paymentTransaction", "refund"})
    Page<GatewayEvent> findAll(Specification<GatewayEvent> specification, Pageable pageable);

    @EntityGraph(attributePaths = {"paymentTransaction", "refund"})
    @Query("SELECT e FROM GatewayEvent e " +
           "WHERE e.paymentTransaction.id = :paymentId " +
           "OR (e.processor = :processor AND e.merchantReference = :merchantReference) " +
           "ORDER BY e.receivedAt ASC, e.id ASC")
    List<GatewayEvent> findRelatedToPayment(
            @Param("paymentId") Long paymentId,
            @Param("processor") String processor,
            @Param("merchantReference") String merchantReference
    );

    Optional<GatewayEvent> findByProcessorAndEventKey(String processor, String eventKey);

    boolean existsByProcessorAndEventKey(String processor, String eventKey);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT e FROM GatewayEvent e WHERE e.processor = :processor AND e.eventKey = :eventKey")
    Optional<GatewayEvent> findByProcessorAndEventKeyForUpdate(
            @Param("processor") String processor,
            @Param("eventKey") String eventKey
    );

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT e FROM GatewayEvent e WHERE e.id = :id")
    Optional<GatewayEvent> findByIdForUpdate(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT e FROM GatewayEvent e WHERE e.paymentTransaction.id = :paymentId " +
           "AND e.eventType = com.homeservice.payment.enums.GatewayEventType.PAYMENT " +
           "AND e.processingStatus = com.homeservice.payment.enums.GatewayEventProcessingStatus.NEEDS_REVIEW ORDER BY e.id")
    List<GatewayEvent> findPaymentEventsNeedingReviewForUpdate(@Param("paymentId") Long paymentId);

    @Query("SELECT e.id FROM GatewayEvent e WHERE e.paymentTransaction.id = :paymentId " +
           "AND e.processor = :processor AND e.merchantReference = :merchantReference " +
           "AND e.externalReference IS NOT DISTINCT FROM :externalReference " +
           "AND e.eventType = com.homeservice.payment.enums.GatewayEventType.PAYMENT " +
           "AND e.processingStatus = com.homeservice.payment.enums.GatewayEventProcessingStatus.APPLIED")
    List<Long> findAppliedPaymentEventIds(@Param("paymentId") Long paymentId, @Param("processor") String processor,
            @Param("merchantReference") String merchantReference, @Param("externalReference") String externalReference);

    List<GatewayEvent> findByPaymentTransactionIdOrderByReceivedAtAsc(Long paymentTransactionId);

    List<GatewayEvent> findByProcessorAndMerchantReferenceOrderByReceivedAtAsc(
            String processor,
            String merchantReference
    );

    List<GatewayEvent> findByProcessingStatusInOrderByReceivedAtAsc(
            Collection<GatewayEventProcessingStatus> statuses,
            Pageable pageable
    );
}
