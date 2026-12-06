package com.homeservice.admin.repository;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

// UC29: repository riêng của admin, không sửa AccountRepository của Lâm.
public interface AdminUserRepository extends JpaRepository<Account, Long> {

    // type, status: null nghĩa là không lọc.
    // keyword: service luôn truyền dạng pattern viết thường, ví dụ "%abc%" ("%" khi không tìm).
    // Sắp xếp do Pageable quyết định (service truyền).
    @Query("select a from Account a "
            + "where (:type is null or a.accountType = :type) "
            + "and (:status is null or a.status = :status) "
            + "and (lower(a.email) like :keyword or lower(a.displayName) like :keyword)")
    Page<Account> search(@Param("type") AccountType type,
                         @Param("status") AccountStatus status,
                         @Param("keyword") String keyword,
                         Pageable pageable);
}
