package com.homeservice.payment.controller;

import com.homeservice.common.dto.ApiError;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.payment.dto.request.AdminGatewayEventSearchFilter;
import com.homeservice.payment.dto.request.AdminPaymentSearchFilter;
import com.homeservice.payment.dto.request.AdminResolveUnknownPaymentRequest;
import com.homeservice.payment.dto.response.AdminGatewayEventResponse;
import com.homeservice.payment.dto.response.AdminPaymentDetailResponse;
import com.homeservice.payment.dto.response.AdminPaymentSummaryResponse;
import com.homeservice.payment.service.AdminPaymentService;
import com.homeservice.security.CurrentAccount;
import jakarta.servlet.http.HttpServletRequest;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.Map;

/** Admin writes retain the shared SecurityConfig requirement for BOTH Bearer and CSRF. */
@RestController
@RequestMapping({"/api/v1/admin", "/api/admin"})
@RequiredArgsConstructor
public class AdminPaymentController {

    private final AdminPaymentService payments;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    @GetMapping("/payments")
    public StandardResponse<PageResponse<AdminPaymentSummaryResponse>> listPayments(
            @AuthenticationPrincipal CurrentAccount admin, @ModelAttribute AdminPaymentSearchFilter filter) {
        return StandardResponse.success(payments.listPaymentsForAdmin(admin.getId(), filter));
    }

    @GetMapping("/payments/{paymentId}")
    public StandardResponse<AdminPaymentDetailResponse> paymentDetail(
            @AuthenticationPrincipal CurrentAccount admin, @PathVariable Long paymentId) {
        return StandardResponse.success(payments.getPaymentDetailForAdmin(admin.getId(), paymentId));
    }

    @GetMapping("/gateway-events")
    public StandardResponse<PageResponse<AdminGatewayEventResponse>> listGatewayEvents(
            @AuthenticationPrincipal CurrentAccount admin, @ModelAttribute AdminGatewayEventSearchFilter filter) {
        return StandardResponse.success(payments.listGatewayEventsForAdmin(admin.getId(), filter));
    }

    @PostMapping("/payments/{paymentId}/sync")
    public StandardResponse<AdminPaymentDetailResponse> syncPayment(
            @AuthenticationPrincipal CurrentAccount admin, @PathVariable Long paymentId, HttpServletRequest request) {
        return StandardResponse.success("Đồng bộ trạng thái giao dịch thanh toán thành công",
                payments.syncPaymentForAdmin(admin.getId(), paymentId, request.getRemoteAddr()));
    }

    @PostMapping("/gateway-events/{eventId}/reprocess")
    public StandardResponse<AdminGatewayEventResponse> reprocessEvent(
            @AuthenticationPrincipal CurrentAccount admin, @PathVariable Long eventId) {
        return StandardResponse.success("Xử lý lại sự kiện cổng thanh toán hoàn tất",
                payments.reprocessGatewayEventForAdmin(admin.getId(), eventId));
    }

    @PostMapping("/payments/{paymentId}/resolve-failed")
    public StandardResponse<AdminPaymentDetailResponse> resolveFailed(
            @AuthenticationPrincipal CurrentAccount admin, @PathVariable Long paymentId,
            @Valid @RequestBody AdminResolveUnknownPaymentRequest request) {
        return StandardResponse.success("Đã đóng giao dịch UNKNOWN thành FAILED sau đối soát",
                payments.resolveUnknownPaymentAsFailed(admin.getId(), paymentId, request.getReason()));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.",
                Map.of(exception.getName(), "Giá trị không hợp lệ."));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidArgument(IllegalArgumentException exception) {
        return new ApiError("VALIDATION_ERROR", exception.getMessage());
    }
}
