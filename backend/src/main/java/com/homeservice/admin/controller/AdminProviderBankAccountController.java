package com.homeservice.admin.controller;

import com.homeservice.common.dto.ApiError;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.provider.dto.request.UnverifyProviderBankAccountRequest;
import com.homeservice.provider.dto.response.AdminProviderBankAccountResponse;
import com.homeservice.provider.enums.BankVerificationStatus;
import com.homeservice.provider.service.ProviderBankAccountService;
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
@RequestMapping({"/api/v1/admin/provider-bank-accounts", "/api/admin/provider-bank-accounts"})
@RequiredArgsConstructor
public class AdminProviderBankAccountController {
    private final ProviderBankAccountService bankAccounts;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    @GetMapping
    public StandardResponse<PageResponse<AdminProviderBankAccountResponse>> list(@AuthenticationPrincipal CurrentAccount me,
            @RequestParam(required = false) BankVerificationStatus status,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return StandardResponse.success(bankAccounts.listForAdmin(adminId(me), status, keyword, page, size));
    }

    @GetMapping("/{providerId}")
    public StandardResponse<AdminProviderBankAccountResponse> detail(@AuthenticationPrincipal CurrentAccount me,
            @PathVariable Long providerId) {
        return StandardResponse.success(bankAccounts.detailForAdmin(adminId(me), providerId));
    }

    @PostMapping("/{providerId}/verify")
    public StandardResponse<AdminProviderBankAccountResponse> verify(@AuthenticationPrincipal CurrentAccount me,
            @PathVariable Long providerId) {
        return StandardResponse.success("Đã xác minh tài khoản ngân hàng nhà cung cấp",
                bankAccounts.verifyForAdmin(adminId(me), providerId));
    }

    @PostMapping("/{providerId}/unverify")
    public StandardResponse<AdminProviderBankAccountResponse> unverify(@AuthenticationPrincipal CurrentAccount me,
            @PathVariable Long providerId, @Valid @RequestBody UnverifyProviderBankAccountRequest request) {
        return StandardResponse.success("Đã gỡ xác minh tài khoản ngân hàng nhà cung cấp",
                bankAccounts.unverifyForAdmin(adminId(me), providerId, request.getReason()));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.",
                Map.of(exception.getName(), "Giá trị không hợp lệ."));
    }

    private Long adminId(CurrentAccount me) {
        if (me == null || me.getId() == null) {
            throw new AccessDeniedException("Không xác định được tài khoản quản trị.");
        }
        return me.getId();
    }
}
