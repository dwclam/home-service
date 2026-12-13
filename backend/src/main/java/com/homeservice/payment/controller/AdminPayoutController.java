package com.homeservice.payment.controller;

import com.homeservice.common.dto.ApiError;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.payment.dto.request.AdminConfirmPayoutRequest;
import com.homeservice.payment.dto.request.AdminFailPayoutRequest;
import com.homeservice.payment.dto.response.AdminPayoutResponse;
import com.homeservice.payment.enums.PayoutStatus;
import com.homeservice.payment.service.PayoutService;
import com.homeservice.security.CurrentAccount;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.Map;

@RestController
@RequestMapping({"/api/v1/admin", "/api/admin"})
@RequiredArgsConstructor
public class AdminPayoutController {
    private final PayoutService payouts;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    @GetMapping("/payouts")
    public StandardResponse<PageResponse<AdminPayoutResponse>> list(@AuthenticationPrincipal CurrentAccount me,
            @RequestParam(required = false) PayoutStatus status, @RequestParam(required = false) Long providerId,
            @RequestParam(required = false) Long bookingId, @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return StandardResponse.success(payouts.listForAdmin(me.getId(), status, providerId, bookingId, keyword, page, size));
    }

    @GetMapping("/payouts/{payoutId}")
    public StandardResponse<AdminPayoutResponse> detail(@AuthenticationPrincipal CurrentAccount me, @PathVariable Long payoutId) {
        return StandardResponse.success(payouts.detailForAdmin(me.getId(), payoutId));
    }

    @PostMapping("/bookings/{bookingId}/payouts")
    @ResponseStatus(HttpStatus.CREATED)
    public StandardResponse<AdminPayoutResponse> create(@AuthenticationPrincipal CurrentAccount me, @PathVariable Long bookingId) {
        return StandardResponse.success("Đã duyệt và lập lệnh chi trả cho Nhà cung cấp", payouts.createForAdmin(me.getId(), bookingId));
    }

    @PostMapping("/payouts/{payoutId}/confirm-succeeded")
    public StandardResponse<AdminPayoutResponse> confirm(@AuthenticationPrincipal CurrentAccount me, @PathVariable Long payoutId,
            @Valid @RequestBody AdminConfirmPayoutRequest request) {
        return StandardResponse.success("Đã xác nhận chi trả cho Nhà cung cấp thành công",
                payouts.confirmForAdmin(me.getId(), payoutId, request));
    }

    @PostMapping("/payouts/{payoutId}/mark-failed")
    public StandardResponse<AdminPayoutResponse> fail(@AuthenticationPrincipal CurrentAccount me, @PathVariable Long payoutId,
            @Valid @RequestBody AdminFailPayoutRequest request) {
        return StandardResponse.success("Đã đánh dấu lệnh chi trả thất bại", payouts.failForAdmin(me.getId(), payoutId, request));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.", Map.of(exception.getName(), "Giá trị không hợp lệ."));
    }
}
