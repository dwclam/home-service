package com.homeservice.favorite.controller;

import com.homeservice.account.enums.AccountType;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.favorite.dto.FavoriteIdsResponse;
import com.homeservice.favorite.dto.FavoriteProviderItemResponse;
import com.homeservice.favorite.dto.FavoriteServiceItemResponse;
import com.homeservice.favorite.service.FavoriteService;
import com.homeservice.security.CurrentAccount;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping({"/api/v1/customer/favorites", "/api/customer/favorites"})
@RequiredArgsConstructor
public class CustomerFavoriteController {

    private final FavoriteService favoriteService;

    @GetMapping("/ids")
    public StandardResponse<FavoriteIdsResponse> getFavoriteIds(Authentication authentication) {
        Long customerId = resolveCustomerId(authentication);
        return StandardResponse.success(favoriteService.getFavoriteIds(customerId));
    }

    @GetMapping("/services")
    public StandardResponse<List<FavoriteServiceItemResponse>> listFavoriteServices(Authentication authentication) {
        Long customerId = resolveCustomerId(authentication);
        return StandardResponse.success(favoriteService.listFavoriteServices(customerId));
    }

    @PostMapping("/services/{serviceId}")
    public StandardResponse<Void> saveFavoriteService(
            Authentication authentication,
            @PathVariable Long serviceId
    ) {
        Long customerId = resolveCustomerId(authentication);
        favoriteService.saveFavoriteService(customerId, serviceId);
        return StandardResponse.success("Đã lưu dịch vụ vào danh sách yêu thích", null);
    }

    @DeleteMapping("/services/{serviceId}")
    public StandardResponse<Void> removeFavoriteService(
            Authentication authentication,
            @PathVariable Long serviceId
    ) {
        Long customerId = resolveCustomerId(authentication);
        favoriteService.removeFavoriteService(customerId, serviceId);
        return StandardResponse.success("Đã bỏ lưu dịch vụ", null);
    }

    @GetMapping("/providers")
    public StandardResponse<List<FavoriteProviderItemResponse>> listFavoriteProviders(Authentication authentication) {
        Long customerId = resolveCustomerId(authentication);
        return StandardResponse.success(favoriteService.listFavoriteProviders(customerId));
    }

    @PostMapping("/providers/{providerId}")
    public StandardResponse<Void> saveFavoriteProvider(
            Authentication authentication,
            @PathVariable Long providerId
    ) {
        Long customerId = resolveCustomerId(authentication);
        favoriteService.saveFavoriteProvider(customerId, providerId);
        return StandardResponse.success("Đã lưu nhà cung cấp vào danh sách thợ quen", null);
    }

    @DeleteMapping("/providers/{providerId}")
    public StandardResponse<Void> removeFavoriteProvider(
            Authentication authentication,
            @PathVariable Long providerId
    ) {
        Long customerId = resolveCustomerId(authentication);
        favoriteService.removeFavoriteProvider(customerId, providerId);
        return StandardResponse.success("Đã bỏ lưu nhà cung cấp", null);
    }

    private Long resolveCustomerId(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new AccessDeniedException("Yêu cầu chưa được xác thực.");
        }
        if (authentication.getPrincipal() instanceof CurrentAccount currentAccount) {
            if (currentAccount.getAccountType() != null
                    && !AccountType.CUSTOMER.name().equalsIgnoreCase(currentAccount.getAccountType())) {
                throw new AccessDeniedException("Chỉ tài khoản Khách hàng mới được quản lý danh sách yêu thích.");
            }
            return currentAccount.getId();
        }
        throw new AccessDeniedException("Không xác định được tài khoản Khách hàng.");
    }
}
