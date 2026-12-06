package com.homeservice.chat.repository;

import com.homeservice.chat.entity.Conversation;
import com.homeservice.chat.enums.ConversationType;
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
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface ConversationRepository extends JpaRepository<Conversation, Long>, JpaSpecificationExecutor<Conversation> {

    @Override
    @EntityGraph(attributePaths = {"customer", "provider", "provider.account"})
    Page<Conversation> findAll(@Nullable Specification<Conversation> spec, Pageable pageable);

    Optional<Conversation> findByComplaintId(Long complaintId);

    Optional<Conversation> findByComplaintIdAndType(Long complaintId, ConversationType type);

    List<Conversation> findByComplaintIdIn(Collection<Long> complaintIds);

    @Query("SELECT c FROM Conversation c " +
           "JOIN FETCH c.customer " +
           "LEFT JOIN FETCH c.provider p " +
           "LEFT JOIN FETCH p.account " +
           "WHERE c.type = :type " +
           "AND c.customer.id = :customerId " +
           "AND p.accountId = :providerId")
    Optional<Conversation> findByTypeAndCustomerIdAndProviderAccountId(
            @Param("type") ConversationType type,
            @Param("customerId") Long customerId,
            @Param("providerId") Long providerId
    );

    @Query("SELECT c FROM Conversation c " +
           "JOIN FETCH c.customer " +
           "LEFT JOIN FETCH c.provider p " +
           "LEFT JOIN FETCH p.account " +
           "WHERE c.id = :id")
    Optional<Conversation> findByIdWithDetails(@Param("id") Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM Conversation c WHERE c.id = :id")
    Optional<Conversation> findByIdForUpdate(@Param("id") Long id);
}
