package com.homeservice.address.repository;

import com.homeservice.account.entity.CustomerAddress;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface AddressRepository extends JpaRepository<CustomerAddress, Long> {

    // Danh sách chưa lưu trữ: mặc định lên đầu, rồi mới nhất trước
    @Query("select a from CustomerAddress a "
            + "where a.customer.id = :customerId and a.archivedAt is null "
            + "order by a.isDefault desc, a.createdAt desc, a.id desc")
    List<CustomerAddress> findActiveByCustomer(@Param("customerId") Long customerId);

    // Đúng chủ: địa chỉ của người khác không tìm thấy
    Optional<CustomerAddress> findByIdAndCustomerId(Long id, Long customerId);

    // Các địa chỉ đang là mặc định còn hiệu lực (bình thường tối đa 1)
    @Query("select a from CustomerAddress a "
            + "where a.customer.id = :customerId and a.isDefault = true and a.archivedAt is null")
    List<CustomerAddress> findActiveDefaults(@Param("customerId") Long customerId);

    long countByCustomerIdAndArchivedAtIsNull(Long customerId);
}