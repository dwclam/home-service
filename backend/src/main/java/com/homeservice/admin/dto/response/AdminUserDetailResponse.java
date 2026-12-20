package com.homeservice.admin.dto.response;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import lombok.Builder;
import lombok.Getter;

import java.time.Instant;
import java.util.List;

// Chi tiết một tài khoản: có thêm thông tin xác thực và khóa. Không có passwordHash.
@Getter
@Builder
public class AdminUserDetailResponse {
    private Long id;
    private String email;
    private String displayName;
    private String phone;
    private AccountType accountType;
    private AccountStatus status;
    private Instant emailVerifiedAt;
    private Boolean mustChangePassword;
    private Instant lastLoginAt;
    private Instant suspendedAt;
    private String suspensionReason;
    private Instant createdAt;
    private Instant updatedAt;

    // Chỉ GET chi tiết trả lịch sử, giữ nguyên phản hồi khi khóa và mở khóa.
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private List<AdminUserSuspensionEvent> suspensionHistory;

    public static AdminUserDetailResponse from(Account a) {
        return from(a, null);
    }

    public static AdminUserDetailResponse from(Account a, List<AdminUserSuspensionEvent> history) {
        return AdminUserDetailResponse.builder()
                .id(a.getId())
                .email(a.getEmail())
                .displayName(a.getDisplayName())
                .phone(a.getPhone())
                .accountType(a.getAccountType())
                .status(a.getStatus())
                .emailVerifiedAt(a.getEmailVerifiedAt())
                .mustChangePassword(a.getMustChangePassword())
                .lastLoginAt(a.getLastLoginAt())
                .suspendedAt(a.getSuspendedAt())
                .suspensionReason(a.getSuspensionReason())
                .suspensionHistory(history)
                .createdAt(a.getCreatedAt())
                .updatedAt(a.getUpdatedAt())
                .build();
    }
}
