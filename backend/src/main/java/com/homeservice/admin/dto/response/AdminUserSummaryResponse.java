package com.homeservice.admin.dto.response;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import lombok.Builder;
import lombok.Getter;

import java.time.Instant;

// Một dòng trong danh sách người dùng của admin. Không có passwordHash.
@Getter
@Builder
public class AdminUserSummaryResponse {
    private Long id;
    private String email;
    private String displayName;
    private String phone;
    private AccountType accountType;
    private AccountStatus status;
    private Instant lastLoginAt;
    private Instant createdAt;

    // Chuyển từ entity sang DTO
    public static AdminUserSummaryResponse from(Account a) {
        return AdminUserSummaryResponse.builder()
                .id(a.getId())
                .email(a.getEmail())
                .displayName(a.getDisplayName())
                .phone(a.getPhone())
                .accountType(a.getAccountType())
                .status(a.getStatus())
                .lastLoginAt(a.getLastLoginAt())
                .createdAt(a.getCreatedAt())
                .build();
    }
}
