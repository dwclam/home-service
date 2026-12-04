package com.homeservice.provider.repository;

import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.ProviderApplicationStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface ProviderProfileRepository extends JpaRepository<ProviderProfile, Long> {
    Optional<ProviderProfile> findByAccountId(Long accountId);

    @Query("SELECT p FROM ProviderProfile p JOIN FETCH p.account WHERE p.accountId = :accountId")
    Optional<ProviderProfile> findByAccountIdWithAccount(@Param("accountId") Long accountId);

    Optional<ProviderProfile> findByApplicationId(Long applicationId);

    boolean existsByAccountIdAndApplication_StatusAndApplication_Email(
            Long accountId, ProviderApplicationStatus applicationStatus, String email);
}
