package com.homeservice.favorite.repository;

import com.homeservice.favorite.entity.CustomerFavoriteProvider;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface CustomerFavoriteProviderRepository extends JpaRepository<CustomerFavoriteProvider, Long> {

    List<CustomerFavoriteProvider> findByCustomerIdOrderByCreatedAtDescIdDesc(Long customerId);

    @Query("SELECT f.providerId FROM CustomerFavoriteProvider f WHERE f.customerId = :customerId ORDER BY f.createdAt DESC, f.id DESC")
    List<Long> findProviderIdsByCustomerId(@Param("customerId") Long customerId);

    boolean existsByCustomerIdAndProviderId(Long customerId, Long providerId);

    void deleteByCustomerIdAndProviderId(Long customerId, Long providerId);
}
