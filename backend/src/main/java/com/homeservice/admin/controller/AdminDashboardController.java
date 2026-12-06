package com.homeservice.admin.controller;

import com.homeservice.admin.dto.response.AdminDashboardResponse;
import com.homeservice.admin.service.AdminDashboardService;
import com.homeservice.common.dto.ApiError;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.security.CurrentAccount;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.time.LocalDate;
import java.util.Map;

// UC32: dashboard admin. Bọc StandardResponse.
@RestController
@RequestMapping({"/api/admin/dashboard", "/api/v1/admin/dashboard"})
@RequiredArgsConstructor
public class AdminDashboardController {
    private final AdminDashboardService dashboard;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    // GET /api/admin/dashboard?from=2026-12-01&to=2026-12-31 (ngày Việt Nam, tùy chọn)
    @GetMapping
    public StandardResponse<AdminDashboardResponse> get(
            @AuthenticationPrincipal CurrentAccount admin,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return StandardResponse.success(dashboard.get(admin.getId(), from, to));
    }

    // Tham số ngày sai định dạng: trả VALIDATION_ERROR giống các controller khác
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.",
                Map.of(exception.getName(), "Giá trị không hợp lệ (ngày dạng yyyy-MM-dd)."));
    }
}
