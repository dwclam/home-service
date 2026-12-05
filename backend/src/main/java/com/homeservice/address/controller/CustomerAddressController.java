package com.homeservice.address.controller;

import com.homeservice.address.dto.request.AddressRequest;
import com.homeservice.address.dto.response.AddressResponse;
import com.homeservice.address.service.AddressService;
import com.homeservice.common.dto.ApiError;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.security.CurrentAccount;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.List;
import java.util.Map;

// UC37: sổ địa chỉ của khách. Bọc StandardResponse.
@RestController
@RequestMapping({"/api/customer/addresses", "/api/v1/customer/addresses"})
@RequiredArgsConstructor
public class CustomerAddressController {
    private final AddressService addresses;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    @GetMapping
    public StandardResponse<List<AddressResponse>> list(@AuthenticationPrincipal CurrentAccount me) {
        return StandardResponse.success(addresses.list(me.getId()));
    }

    @GetMapping("/{id}")
    public StandardResponse<AddressResponse> get(@AuthenticationPrincipal CurrentAccount me,
                                                 @PathVariable Long id) {
        return StandardResponse.success(addresses.get(me.getId(), id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public StandardResponse<AddressResponse> create(@AuthenticationPrincipal CurrentAccount me,
                                                    @Valid @RequestBody AddressRequest request) {
        return StandardResponse.success("Đã thêm địa chỉ", addresses.create(me.getId(), request));
    }

    @PutMapping("/{id}")
    public StandardResponse<AddressResponse> update(@AuthenticationPrincipal CurrentAccount me,
                                                    @PathVariable Long id,
                                                    @Valid @RequestBody AddressRequest request) {
        return StandardResponse.success("Đã cập nhật địa chỉ", addresses.update(me.getId(), id, request));
    }

    @PutMapping("/{id}/default")
    public StandardResponse<AddressResponse> setDefault(@AuthenticationPrincipal CurrentAccount me,
                                                        @PathVariable Long id) {
        return StandardResponse.success("Đã đặt làm địa chỉ mặc định", addresses.setDefault(me.getId(), id));
    }

    // Đổi từ 204 sang 200 vì không thể bọc body vào 204
    @DeleteMapping("/{id}")
    public StandardResponse<Void> archive(@AuthenticationPrincipal CurrentAccount me, @PathVariable Long id) {
        addresses.archive(me.getId(), id);
        return StandardResponse.success("Đã lưu trữ địa chỉ", null);
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.",
                Map.of(exception.getName(), "Giá trị không hợp lệ."));
    }
}
