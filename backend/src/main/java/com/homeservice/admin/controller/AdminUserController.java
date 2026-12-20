package com.homeservice.admin.controller;

import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.admin.dto.request.SuspendUserRequest;
import com.homeservice.admin.dto.request.UnsuspendUserRequest;
import com.homeservice.admin.dto.response.AdminUserDetailResponse;
import com.homeservice.admin.dto.response.AdminUserSummaryResponse;
import com.homeservice.admin.service.AdminUserService;
import com.homeservice.common.dto.ApiError;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.security.CurrentAccount;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.Map;

// UC29: API admin quản lý người dùng. Bọc StandardResponse.
@RestController
@RequestMapping({"/api/admin/users", "/api/v1/admin/users"})
@RequiredArgsConstructor
public class AdminUserController {
    private final AdminUserService users;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    @GetMapping
    public StandardResponse<PageResponse<AdminUserSummaryResponse>> list(
            @RequestParam(required = false) AccountType type,
            @RequestParam(required = false) AccountStatus status,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return StandardResponse.success(users.list(type, status, keyword, page, size));
    }

    @GetMapping("/{id}")
    public StandardResponse<AdminUserDetailResponse> detail(
            @PathVariable Long id,
            @RequestParam(defaultValue = "false") boolean includeSuspensionHistory) {
        return StandardResponse.success(users.detail(id, includeSuspensionHistory));
    }

    @PostMapping("/{id}/suspend")
    public StandardResponse<AdminUserDetailResponse> suspend(@AuthenticationPrincipal CurrentAccount admin,
                                                             @PathVariable Long id,
                                                             @Valid @RequestBody SuspendUserRequest request) {
        return StandardResponse.success("Đã khóa tài khoản",
                users.suspend(admin.getId(), id, request.getReason()));
    }

    @PostMapping("/{id}/unsuspend")
    public StandardResponse<AdminUserDetailResponse> unsuspend(@AuthenticationPrincipal CurrentAccount admin,
                                                               @PathVariable Long id,
                                                               @Valid @RequestBody(required = false) UnsuspendUserRequest request) {
        return StandardResponse.success("Đã mở khóa tài khoản",
                users.unsuspend(admin.getId(), id, request == null ? null : request.getReason()));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.",
                Map.of(exception.getName(), "Giá trị không hợp lệ."));
    }
}
