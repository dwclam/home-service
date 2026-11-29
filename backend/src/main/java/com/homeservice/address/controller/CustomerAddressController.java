package com.homeservice.address.controller;

import com.homeservice.address.dto.request.AddressRequest;
import com.homeservice.address.dto.response.AddressResponse;
import com.homeservice.address.service.AddressService;
import com.homeservice.common.dto.ApiError;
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

// UC37: sổ địa chỉ của khách. Trả thẳng DTO (không bọc StandardResponse).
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
    public List<AddressResponse> list(@AuthenticationPrincipal CurrentAccount me) {
        return addresses.list(me.getId());
    }

    @GetMapping("/{id}")
    public AddressResponse get(@AuthenticationPrincipal CurrentAccount me, @PathVariable Long id) {
        return addresses.get(me.getId(), id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public AddressResponse create(@AuthenticationPrincipal CurrentAccount me,
                                  @Valid @RequestBody AddressRequest request) {
        return addresses.create(me.getId(), request);
    }

    @PutMapping("/{id}")
    public AddressResponse update(@AuthenticationPrincipal CurrentAccount me, @PathVariable Long id,
                                  @Valid @RequestBody AddressRequest request) {
        return addresses.update(me.getId(), id, request);
    }

    @PutMapping("/{id}/default")
    public AddressResponse setDefault(@AuthenticationPrincipal CurrentAccount me, @PathVariable Long id) {
        return addresses.setDefault(me.getId(), id);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void archive(@AuthenticationPrincipal CurrentAccount me, @PathVariable Long id) {
        addresses.archive(me.getId(), id);
    }

    // id không phải số: trả VALIDATION_ERROR giống các controller khác
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.",
                Map.of(exception.getName(), "Giá trị không hợp lệ."));
    }
}
