package com.homeservice.payment.controller;

import com.homeservice.common.dto.ApiError;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.payment.dto.request.FinalizeBookingSettlementRequest;
import com.homeservice.payment.dto.request.ReopenBookingSettlementRequest;
import com.homeservice.payment.dto.response.AdminBookingSettlementResponse;
import com.homeservice.payment.service.AdminBookingSettlementService;
import com.homeservice.security.CurrentAccount;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.Map;

@RestController
@RequestMapping({"/api/v1/admin/bookings", "/api/admin/bookings"})
@RequiredArgsConstructor
public class AdminBookingSettlementController {
    private final AdminBookingSettlementService settlements;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    @GetMapping("/{bookingId}/settlement")
    public StandardResponse<AdminBookingSettlementResponse> detail(@AuthenticationPrincipal CurrentAccount admin,
            @PathVariable Long bookingId) {
        return StandardResponse.success(settlements.detail(adminId(admin), bookingId));
    }

    @PostMapping("/{bookingId}/finalize-settlement")
    public StandardResponse<AdminBookingSettlementResponse> finalizeSettlement(@AuthenticationPrincipal CurrentAccount admin,
            @PathVariable Long bookingId, @Valid @RequestBody(required = false) FinalizeBookingSettlementRequest request) {
        return settlements.finalizeSettlement(adminId(admin), bookingId, request == null ? null : request.getNote());
    }

    @PostMapping("/{bookingId}/reopen-settlement")
    public StandardResponse<AdminBookingSettlementResponse> reopenSettlement(@AuthenticationPrincipal CurrentAccount admin,
            @PathVariable Long bookingId, @Valid @RequestBody ReopenBookingSettlementRequest request) {
        return StandardResponse.success("Đã thu hồi chốt đối soát và mở lại trạng thái nháp",
                settlements.reopenSettlement(adminId(admin), bookingId, request.getReason()));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.",
                Map.of(exception.getName(), "Giá trị không hợp lệ."));
    }

    private Long adminId(CurrentAccount admin) {
        if (admin == null || admin.getId() == null) {
            throw new AccessDeniedException("Không xác định được tài khoản quản trị.");
        }
        return admin.getId();
    }
}
