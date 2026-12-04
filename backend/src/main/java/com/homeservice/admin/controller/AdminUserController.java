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

// UC29: API admin quản lý người dùng. Trả thẳng DTO, danh sách trả PageResponse.
@RestController
@RequestMapping({"/api/admin/users", "/api/v1/admin/users"})
@RequiredArgsConstructor
public class AdminUserController {
    private final AdminUserService users;

    // Dữ liệu tài khoản không được cache
    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    // GET /api/admin/users?type=&status=&keyword=&page=&size=
    @GetMapping
    public PageResponse<AdminUserSummaryResponse> list(
            @RequestParam(required = false) AccountType type,
            @RequestParam(required = false) AccountStatus status,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return users.list(type, status, keyword, page, size);
    }

    @GetMapping("/{id}")
    public AdminUserDetailResponse detail(@PathVariable Long id) {
        return users.detail(id);
    }

    // Khóa: body bắt buộc có reason
    @PostMapping("/{id}/suspend")
    public AdminUserDetailResponse suspend(@AuthenticationPrincipal CurrentAccount admin,
                                           @PathVariable Long id,
                                           @Valid @RequestBody SuspendUserRequest request) {
        return users.suspend(admin.getId(), id, request.getReason());
    }

    // Mở khóa: body không bắt buộc
    @PostMapping("/{id}/unsuspend")
    public AdminUserDetailResponse unsuspend(@AuthenticationPrincipal CurrentAccount admin,
                                             @PathVariable Long id,
                                             @Valid @RequestBody(required = false) UnsuspendUserRequest request) {
        return users.unsuspend(admin.getId(), id, request == null ? null : request.getReason());
    }

    // type/status sai giá trị hoặc id không phải số: trả VALIDATION_ERROR giống controller duyệt NCC
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.",
                Map.of(exception.getName(), "Giá trị không hợp lệ."));
    }
}
