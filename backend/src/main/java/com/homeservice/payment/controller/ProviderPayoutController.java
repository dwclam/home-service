package com.homeservice.payment.controller;

import com.homeservice.common.dto.ApiError;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.payment.dto.response.ProviderPayoutResponse;
import com.homeservice.payment.enums.PayoutStatus;
import com.homeservice.payment.service.PayoutService;
import com.homeservice.security.CurrentAccount;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.Map;

@RestController
@RequestMapping({"/api/v1/provider/payouts", "/api/provider/payouts"})
@RequiredArgsConstructor
public class ProviderPayoutController {
    private final PayoutService payouts;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    @GetMapping
    public StandardResponse<PageResponse<ProviderPayoutResponse>> list(@AuthenticationPrincipal CurrentAccount me,
            @RequestParam(required = false) PayoutStatus status, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return StandardResponse.success(payouts.listForProvider(me.getId(), status, page, size));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.", Map.of(exception.getName(), "Giá trị không hợp lệ."));
    }
}
