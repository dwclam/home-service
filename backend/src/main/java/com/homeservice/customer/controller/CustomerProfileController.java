package com.homeservice.customer.controller;

import com.homeservice.customer.dto.request.UpdateCustomerProfileRequest;
import com.homeservice.customer.dto.response.CustomerProfileResponse;
import com.homeservice.customer.service.CustomerProfileService;
import com.homeservice.security.CurrentAccount;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

// UC14: hồ sơ cá nhân của khách. Trả thẳng DTO (không bọc StandardResponse).
@RestController
@RequestMapping({"/api/customer/profile", "/api/v1/customer/profile"})
@RequiredArgsConstructor
public class CustomerProfileController {
    private final CustomerProfileService profiles;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    @GetMapping
    public CustomerProfileResponse get(@AuthenticationPrincipal CurrentAccount me) {
        return profiles.get(me.getId());
    }

    @PutMapping
    public CustomerProfileResponse update(@AuthenticationPrincipal CurrentAccount me,
                                          @Valid @RequestBody UpdateCustomerProfileRequest request) {
        return profiles.update(me.getId(), request);
    }
}