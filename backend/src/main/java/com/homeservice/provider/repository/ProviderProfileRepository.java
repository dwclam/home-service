package com.homeservice.provider.repository;

import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.BankVerificationStatus;
import com.homeservice.provider.enums.ProviderApplicationStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface ProviderProfileRepository extends JpaRepository<ProviderProfile, Long> {
    Optional<ProviderProfile> findByAccountId(Long accountId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM ProviderProfile p WHERE p.accountId = :accountId")
    Optional<ProviderProfile> findByAccountIdForUpdate(@Param("accountId") Long accountId);

    @Query("SELECT p FROM ProviderProfile p JOIN FETCH p.account WHERE p.accountId = :accountId")
    Optional<ProviderProfile> findByAccountIdWithAccount(@Param("accountId") Long accountId);

    @Query("SELECT p FROM ProviderProfile p JOIN FETCH p.account WHERE p.accountId IN :accountIds")
    List<ProviderProfile> findAllByAccountIdInWithAccount(@Param("accountIds") Collection<Long> accountIds);

    // The composite email identity join otherwise triggers a secondary SELECT per account.
    @EntityGraph(attributePaths = {"account", "account.emailIdentity"})
    @Query("""
            SELECT p FROM ProviderProfile p JOIN p.account a
            WHERE (:status IS NULL OR p.bankVerificationStatus = :status)
              AND (:hasKeyword = false
                   OR LOWER(p.businessName) LIKE :pattern ESCAPE '\\'
                   OR LOWER(a.email) LIKE :pattern ESCAPE '\\'
                   OR LOWER(a.displayName) LIKE :pattern ESCAPE '\\'
                   OR LOWER(COALESCE(p.bankCode, '')) LIKE :pattern ESCAPE '\\')
            """)
    Page<ProviderProfile> searchBankAccounts(@Param("status") BankVerificationStatus status,
                                            @Param("hasKeyword") boolean hasKeyword,
                                            @Param("pattern") String pattern, Pageable pageable);

    Optional<ProviderProfile> findByApplicationId(Long applicationId);

    boolean existsByAccountIdAndApplication_StatusAndApplication_Email(
            Long accountId, ProviderApplicationStatus applicationStatus, String email);
}
