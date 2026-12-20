package com.homeservice.admin.service;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.admin.dto.response.AdminUserDetailResponse;
import com.homeservice.admin.dto.response.AdminUserSummaryResponse;
import com.homeservice.admin.repository.AdminUserRepository;
import com.homeservice.audit.service.AdminAuditLogService;
import com.homeservice.auth.repository.RefreshTokenRepository;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;

// UC29: admin xem, khóa, mở khóa tài khoản.
@Service
@RequiredArgsConstructor
public class AdminUserService {
    private final AccountRepository accounts;            // tìm theo id, khóa dòng (của Lâm)
    private final AdminUserRepository adminUsers;        // query danh sách (của mình)
    private final RefreshTokenRepository refreshTokens;  // thu hồi refresh token
    private final AdminAuditLogService audit;            // ghi nhật ký admin
    private final Clock clock;
    private final AdminAccountGuard adminGuard;

    // Danh sách: lọc tùy chọn theo loại, trạng thái, từ khóa; mới nhất trước.
    @Transactional(readOnly = true)
    public PageResponse<AdminUserSummaryResponse> list(AccountType type, AccountStatus status,
                                                       String keyword, int page, int size) {
        if (page < 0 || size < 1 || size > 50) {
            throw new BusinessException("page phải từ 0 và size từ 1 đến 50.");
        }
        // Repository cần keyword không null, dạng pattern viết thường
        String pattern = (keyword == null || keyword.isBlank())
                ? "%"
                : "%" + keyword.trim().toLowerCase(Locale.ROOT) + "%";
        var pageable = PageRequest.of(page, size,
                Sort.by(Sort.Direction.DESC, "createdAt").and(Sort.by(Sort.Direction.DESC, "id")));
        Page<Account> result = adminUsers.search(type, status, pattern, pageable);
        return new PageResponse<>(
                result.getContent().stream().map(AdminUserSummaryResponse::from).toList(),
                result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public AdminUserDetailResponse detail(Long id, boolean includeSuspensionHistory) {
        Account account = findOrThrow(id);
        return includeSuspensionHistory
                ? AdminUserDetailResponse.from(account, adminUsers.findSuspensionHistory(id.toString()))
                : AdminUserDetailResponse.from(account);
    }

    // Khóa: chỉ ACTIVE, không khóa admin, không tự khóa mình, lý do bắt buộc.
    @Transactional
    public AdminUserDetailResponse suspend(Long adminId, Long id, String reason) {
        if (adminId.equals(id)) {
            throw new BusinessException("Không thể tự khóa tài khoản của chính mình.");
        }
        Account admin = adminGuard.requireActiveAdmin(adminId);
        // Khóa dòng để nối tiếp với login/refresh đang chạy cùng account
        Account target = accounts.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản."));
        if (target.getAccountType() == AccountType.ADMIN) {
            throw new BusinessException("Không thể khóa tài khoản admin.");
        }
        if (target.getStatus() != AccountStatus.ACTIVE) {
            throw new BusinessException("Chỉ khóa được tài khoản đang hoạt động.");
        }
        String cleanReason = reason.trim();
        Instant now = clock.instant();
        AccountStatus before = target.getStatus();
        target.setStatus(AccountStatus.SUSPENDED);
        target.setSuspendedAt(now);
        target.setSuspensionReason(cleanReason);
        // Thu hồi mọi refresh token (query tự flush thay đổi trên trước)
        refreshTokens.revokeByAccountId(target.getId(), now);
        audit.record(admin, "ACCOUNT_SUSPEND", "ACCOUNT", String.valueOf(target.getId()), cleanReason,
                Map.of("status", Map.of("from", before.name(), "to", AccountStatus.SUSPENDED.name())), now);
        return AdminUserDetailResponse.from(target);
    }

    // Mở khóa: chỉ SUSPENDED; lý do không bắt buộc.
    @Transactional
    public AdminUserDetailResponse unsuspend(Long adminId, Long id, String reason) {
        Account admin = adminGuard.requireActiveAdmin(adminId);
        Account target = accounts.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản."));
        if (target.getStatus() != AccountStatus.SUSPENDED) {
            throw new BusinessException("Tài khoản không ở trạng thái bị khóa.");
        }
        String cleanReason = (reason == null || reason.isBlank()) ? null : reason.trim();
        Instant now = clock.instant();
        AccountStatus before = target.getStatus();
        target.setStatus(AccountStatus.ACTIVE);
        target.setSuspendedAt(null);
        target.setSuspensionReason(null);
        audit.record(admin, "ACCOUNT_UNSUSPEND", "ACCOUNT", String.valueOf(target.getId()), cleanReason,
                Map.of("status", Map.of("from", before.name(), "to", AccountStatus.ACTIVE.name())), now);
        return AdminUserDetailResponse.from(target);
    }

    private Account findOrThrow(Long id) {
        return accounts.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản."));
    }
}
