package com.homeservice.favorite.repository;

import com.homeservice.favorite.entity.CustomerFavoriteService;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface CustomerFavoriteServiceRepository extends JpaRepository<CustomerFavoriteService, Long> {

    List<CustomerFavoriteService> findByCustomerIdOrderByCreatedAtDescIdDesc(Long customerId);

    @Query("SELECT f.serviceId FROM CustomerFavoriteService f WHERE f.customerId = :customerId ORDER BY f.createdAt DESC, f.id DESC")
    List<Long> findServiceIdsByCustomerId(@Param("customerId") Long customerId);

    boolean existsByCustomerIdAndServiceId(Long customerId, Long serviceId);

    void deleteByCustomerIdAndServiceId(Long customerId, Long serviceId);

    void deleteByServiceId(Long serviceId);
}
