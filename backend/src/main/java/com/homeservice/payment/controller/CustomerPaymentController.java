package com.homeservice.payment.controller;

import com.homeservice.common.dto.ApiError;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.payment.dto.request.CreatePaymentRequest;
import com.homeservice.payment.dto.request.CustomerPaymentSearchFilter;
import com.homeservice.payment.dto.request.UpsertRefundBankAccountRequest;
import com.homeservice.payment.dto.response.CustomerBookingPaymentsResponse;
import com.homeservice.payment.dto.response.CustomerPaymentListItemResponse;
import com.homeservice.payment.dto.response.CustomerPaymentOrderResponse;
import com.homeservice.payment.dto.response.CustomerPaymentSummaryResponse;
import com.homeservice.payment.dto.response.CustomerRefundBankAccountResponse;
import com.homeservice.payment.dto.response.PaymentDetailResponse;
import com.homeservice.payment.dto.response.PaymentResponse;
import com.homeservice.payment.service.CustomerPaymentService;
import com.homeservice.payment.service.CustomerPaymentSyncService;
import com.homeservice.payment.service.CustomerRefundAccountService;
import com.homeservice.security.CurrentAccount;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Authenticated customer payment endpoints under {@code /api/v1/customer} (UC09, UC43, UC45).
 */
@RestController
@RequestMapping("/api/v1/customer")
public class CustomerPaymentController {

    private final CustomerPaymentService customerPaymentService;
    private final CustomerPaymentSyncService customerPaymentSyncService;

    private final CustomerRefundAccountService refundAccounts;

    public CustomerPaymentController(
            CustomerPaymentService customerPaymentService,
            CustomerPaymentSyncService customerPaymentSyncService,
            CustomerRefundAccountService refundAccounts
    ) {
        this.refundAccounts = refundAccounts;
        this.customerPaymentService = customerPaymentService;
        this.customerPaymentSyncService = customerPaymentSyncService;
    }

    @PostMapping("/bookings/{bookingId}/payments")
    public ResponseEntity<StandardResponse<PaymentResponse>> createPayment(
            @AuthenticationPrincipal CurrentAccount currentAccount,
            @PathVariable Long bookingId,
            @Valid @RequestBody CreatePaymentRequest request,
            HttpServletRequest servletRequest
    ) {
        String clientIp = servletRequest != null ? servletRequest.getRemoteAddr() : "127.0.0.1";
        CustomerPaymentService.CreatePaymentOutcome outcome = customerPaymentService.createPaymentAttempt(
                currentAccount != null ? currentAccount.getId() : null,
                bookingId,
                request,
                clientIp
        );

        HttpStatus status = outcome.created() ? HttpStatus.CREATED : HttpStatus.OK;
        String message = outcome.created()
                ? "Khởi tạo lượt thanh toán thành công"
                : "Trả lại lượt thanh toán đã khởi tạo";

        return ResponseEntity.status(status)
                .cacheControl(CacheControl.noStore())
                .body(StandardResponse.success(message, outcome.response()));
    }

    @PutMapping("/bookings/{bookingId}/refund-bank-account")
    public ResponseEntity<StandardResponse<CustomerRefundBankAccountResponse>> upsertRefundBankAccount(
            @AuthenticationPrincipal CurrentAccount customer, @PathVariable Long bookingId,
            @Valid @RequestBody UpsertRefundBankAccountRequest request) {
        var account = refundAccounts.upsert(customer == null ? null : customer.getId(), bookingId, request);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(StandardResponse.success(account));
    }

    @GetMapping("/bookings/{bookingId}/payments")
    public ResponseEntity<StandardResponse<CustomerBookingPaymentsResponse>> getBookingPayments(
            @AuthenticationPrincipal CurrentAccount currentAccount,
            @PathVariable Long bookingId
    ) {
        CustomerBookingPaymentsResponse history = customerPaymentService.getBookingPaymentsForCustomer(
                currentAccount != null ? currentAccount.getId() : null,
                bookingId
        );
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(StandardResponse.success("Lấy lịch sử thanh toán và hoàn tiền của đơn thành công", history));
    }

    @GetMapping("/payments")
    public ResponseEntity<StandardResponse<PageResponse<CustomerPaymentListItemResponse>>> getPayments(
            @AuthenticationPrincipal CurrentAccount currentAccount,
            @Valid @ModelAttribute CustomerPaymentSearchFilter filter
    ) {
        PageResponse<CustomerPaymentListItemResponse> history = customerPaymentService.getPaymentsForCustomer(
                currentAccount != null ? currentAccount.getId() : null, filter);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(StandardResponse.success("Lấy danh sách lịch sử thanh toán và hoàn tiền thành công", history));
    }

    @GetMapping("/payments/by-booking")
    public ResponseEntity<StandardResponse<PageResponse<CustomerPaymentOrderResponse>>> getPaymentsByBooking(
            @AuthenticationPrincipal CurrentAccount currentAccount,
            @Valid @ModelAttribute CustomerPaymentSearchFilter filter
    ) {
        var history = customerPaymentService.getPaymentsByBooking(
                currentAccount != null ? currentAccount.getId() : null, filter);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(StandardResponse.success(history));
    }

    @GetMapping("/payments/summary")
    public ResponseEntity<StandardResponse<CustomerPaymentSummaryResponse>> getPaymentSummary(
            @AuthenticationPrincipal CurrentAccount currentAccount
    ) {
        CustomerPaymentSummaryResponse summary = customerPaymentService.getPaymentSummaryForCustomer(
                currentAccount != null ? currentAccount.getId() : null);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(StandardResponse.success("Lấy thống kê tổng quan thanh toán thành công", summary));
    }

    @GetMapping("/payments/{paymentId}")
    public ResponseEntity<StandardResponse<PaymentDetailResponse>> getPaymentDetail(
            @AuthenticationPrincipal CurrentAccount currentAccount,
            @PathVariable Long paymentId
    ) {
        PaymentDetailResponse detail = customerPaymentService.getPaymentDetailForCustomer(
                currentAccount != null ? currentAccount.getId() : null,
                paymentId
        );
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(StandardResponse.success("Lấy thông tin giao dịch thanh toán thành công", detail));
    }

    @PostMapping("/payments/{paymentId}/sync")
    public ResponseEntity<StandardResponse<PaymentDetailResponse>> syncPayment(
            @AuthenticationPrincipal CurrentAccount currentAccount,
            @PathVariable Long paymentId,
            HttpServletRequest servletRequest
    ) {
        String clientIp = servletRequest != null ? servletRequest.getRemoteAddr() : "127.0.0.1";
        PaymentDetailResponse detail = customerPaymentSyncService.syncPaymentForCustomer(
                currentAccount != null ? currentAccount.getId() : null,
                paymentId,
                clientIp
        );
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(StandardResponse.success("Đồng bộ trạng thái giao dịch thanh toán thành công", detail));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ApiError> invalidFilter(IllegalArgumentException exception) {
        return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
                .body(new ApiError("VALIDATION_ERROR", exception.getMessage()));
    }
}
