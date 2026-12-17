package com.homeservice.provider.controller;

import com.homeservice.common.dto.StandardResponse;
import com.homeservice.provider.dto.response.ProviderPublicResponse;
import com.homeservice.provider.service.ProviderPublicService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

// UC07: khách xem hồ sơ công khai của NCC. Bọc StandardResponse.
@RestController
@RequestMapping({
        "/api/customer/providers",
        "/api/v1/customer/providers",
        "/api/public/providers",
        "/api/v1/public/providers"
})
@RequiredArgsConstructor
public class CustomerProviderController {

    private final ProviderPublicService providerPublicService;

    // UC07: xem hồ sơ công khai của một NCC
    @GetMapping("/{id}")
    public StandardResponse<ProviderPublicResponse> getPublicProfile(@PathVariable Long id) {
        return StandardResponse.success(providerPublicService.getPublicProfile(id));
    }
}
