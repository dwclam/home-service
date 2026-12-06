package com.homeservice.payment.repository;

import com.homeservice.payment.entity.GatewayEvent;
import com.homeservice.payment.enums.GatewayEventProcessingStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface GatewayEventRepository extends JpaRepository<GatewayEvent, Long> {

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
