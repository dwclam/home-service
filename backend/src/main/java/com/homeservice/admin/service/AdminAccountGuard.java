package com.homeservice.admin.service;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

// Kiểm tra tài khoản admin còn được phép thao tác ghi (access JWT cũ vẫn dùng được đến khi hết hạn).
@Component
@RequiredArgsConstructor
public class AdminAccountGuard {
    private final AccountRepository accounts;

    // Trả về account admin để ghi audit; chặn admin bị khóa, chưa kích hoạt hoặc sai loại tài khoản
    public Account requireActiveAdmin(Long adminId) {
        Account admin = accounts.findById(adminId)
                .orElseThrow(() -> new AccessDeniedException("Không xác định được tài khoản quản trị."));
        if (admin.getAccountType() != AccountType.ADMIN || admin.getStatus() != AccountStatus.ACTIVE) {
            throw new AccessDeniedException("Tài khoản quản trị chưa được kích hoạt hoặc đã bị khóa.");
        }
        return admin;
    }
}
