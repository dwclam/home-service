package com.homeservice.earnings.controller;

import com.homeservice.common.dto.ApiError;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.earnings.dto.response.ProviderEarningBookingResponse;
import com.homeservice.earnings.dto.response.ProviderEarningsSummaryResponse;
import com.homeservice.earnings.service.ProviderEarningsService;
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

// UC23: NCC xem thu nhập. URL không chứa id NCC; id lấy từ token đăng nhập. Bọc StandardResponse.
@RestController
@RequestMapping({"/api/provider/earnings", "/api/v1/provider/earnings"})
@RequiredArgsConstructor
public class ProviderEarningsController {
    private final ProviderEarningsService earnings;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    // GET /api/provider/earnings/summary?from=2026-12-01&to=2026-12-31 (ngày Việt Nam, tùy chọn)
    @GetMapping("/summary")
    public StandardResponse<ProviderEarningsSummaryResponse> summary(
            @AuthenticationPrincipal CurrentAccount me,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return StandardResponse.success(earnings.summary(me.getId(), from, to));
    }

    // GET /api/provider/earnings/bookings?from=&to=&page=&size=
    @GetMapping("/bookings")
    public StandardResponse<PageResponse<ProviderEarningBookingResponse>> bookings(
            @AuthenticationPrincipal CurrentAccount me,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return StandardResponse.success(earnings.bookings(me.getId(), from, to, page, size));
    }

    // Tham số ngày sai định dạng: trả VALIDATION_ERROR giống các controller khác
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.",
                Map.of(exception.getName(), "Giá trị không hợp lệ (ngày dạng yyyy-MM-dd)."));
    }
}