package com.homeservice.provider.controller;

import com.homeservice.common.dto.StandardResponse;
import com.homeservice.provider.dto.request.UpsertProviderBankAccountRequest;
import com.homeservice.provider.dto.response.ProviderBankAccountResponse;
import com.homeservice.provider.service.ProviderBankAccountService;
import com.homeservice.security.CurrentAccount;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping({"/api/v1/provider/bank-account", "/api/provider/bank-account"})
@RequiredArgsConstructor
public class ProviderBankAccountController {
    private final ProviderBankAccountService bankAccounts;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    @GetMapping
    public StandardResponse<ProviderBankAccountResponse> getMine(@AuthenticationPrincipal CurrentAccount me) {
        return StandardResponse.success(bankAccounts.getMine(providerId(me)));
    }

    @PutMapping
    public StandardResponse<ProviderBankAccountResponse> upsertMine(@AuthenticationPrincipal CurrentAccount me,
            @Valid @RequestBody UpsertProviderBankAccountRequest request) {
        return StandardResponse.success("Đã cập nhật tài khoản ngân hàng nhận tiền",
                bankAccounts.upsertMine(providerId(me), request));
    }

    private Long providerId(CurrentAccount me) {
        if (me == null || me.getId() == null) {
            throw new AccessDeniedException("Không xác định được tài khoản nhà cung cấp.");
        }
        return me.getId();
    }
}
