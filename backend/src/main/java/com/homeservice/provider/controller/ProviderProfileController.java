package com.homeservice.provider.controller;

import com.homeservice.common.dto.StandardResponse;
import com.homeservice.provider.dto.request.UpdateProviderProfileRequest;
import com.homeservice.provider.dto.response.ProviderProfileResponse;
import com.homeservice.provider.service.ProviderProfileService;
import com.homeservice.security.CurrentAccount;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

// URL không chứa id: NCC chỉ thao tác được hồ sơ của chính mình.
// SecurityConfig của Lâm đã chặn /api/provider/** chỉ cho role PROVIDER.
// Id lấy từ token đăng nhập, không tin id từ client. Bọc StandardResponse.
@RestController
@RequestMapping({"/api/provider/profile", "/api/v1/provider/profile"})
@RequiredArgsConstructor
public class ProviderProfileController {

    private final ProviderProfileService service;

    @GetMapping
    public StandardResponse<ProviderProfileResponse> getMine(@AuthenticationPrincipal CurrentAccount me) {
        return StandardResponse.success(service.getMine(me.getId()));
    }

    @PutMapping
    public StandardResponse<ProviderProfileResponse> updateMine(@AuthenticationPrincipal CurrentAccount me,
                                                                @Valid @RequestBody UpdateProviderProfileRequest req) {
        return StandardResponse.success("Đã cập nhật hồ sơ", service.updateMine(me.getId(), req));
    }
}