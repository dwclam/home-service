package com.homeservice.service.controller;

import com.homeservice.catalog.enums.ServiceStatus;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.security.CurrentAccount;
import com.homeservice.service.dto.CreateServiceRequest;
import com.homeservice.service.dto.ServiceResponse;
import com.homeservice.service.dto.UpdateServiceRequest;
import com.homeservice.service.service.ServiceService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

// UC19: NCC quản lý dịch vụ của mình. Bọc StandardResponse.
@RestController
@RequestMapping({"/api/provider/services", "/api/v1/provider/services"})
@RequiredArgsConstructor
public class ProviderServiceController {

    private final ServiceService serviceService;

    // Tạo dịch vụ mới (luôn là DRAFT)
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public StandardResponse<ServiceResponse> create(@AuthenticationPrincipal CurrentAccount me,
                                                    @Valid @RequestBody CreateServiceRequest req) {
        return StandardResponse.success("Đã tạo dịch vụ", serviceService.create(me.getId(), req));
    }

    // Sửa dịch vụ của mình
    @PutMapping("/{id}")
    public StandardResponse<ServiceResponse> update(@AuthenticationPrincipal CurrentAccount me,
                                                    @PathVariable Long id,
                                                    @Valid @RequestBody UpdateServiceRequest req) {
        return StandardResponse.success("Đã cập nhật dịch vụ", serviceService.update(me.getId(), id, req));
    }

    // Xem chi tiết 1 dịch vụ của mình
    @GetMapping("/{id}")
    public StandardResponse<ServiceResponse> getOne(@AuthenticationPrincipal CurrentAccount me,
                                                    @PathVariable Long id) {
        return StandardResponse.success(serviceService.getMine(me.getId(), id));
    }

    // Danh sách dịch vụ của mình: ?status=PUBLISHED&page=0&size=10
    @GetMapping
    public StandardResponse<PageResponse<ServiceResponse>> list(@AuthenticationPrincipal CurrentAccount me,
                                                                @RequestParam(required = false) ServiceStatus status,
                                                                @PageableDefault(size = 10, sort = "createdAt",
                                                                        direction = Sort.Direction.DESC) Pageable pageable) {
        return StandardResponse.success(serviceService.listMine(me.getId(), status, pageable));
    }

    // Công khai dịch vụ
    @PatchMapping("/{id}/publish")
    public StandardResponse<ServiceResponse> publish(@AuthenticationPrincipal CurrentAccount me,
                                                     @PathVariable Long id) {
        return StandardResponse.success("Đã công khai dịch vụ",
                serviceService.changeStatus(me.getId(), id, ServiceStatus.PUBLISHED));
    }

    // Lưu trữ dịch vụ (ẩn khỏi khách, không xóa)
    @PatchMapping("/{id}/archive")
    public StandardResponse<ServiceResponse> archive(@AuthenticationPrincipal CurrentAccount me,
                                                     @PathVariable Long id) {
        return StandardResponse.success("Đã lưu trữ dịch vụ",
                serviceService.changeStatus(me.getId(), id, ServiceStatus.ARCHIVED));
    }

    // Xóa vĩnh viễn dịch vụ của mình (chỉ khi chưa phát sinh đơn đặt lịch)
    @DeleteMapping("/{id}")
    public StandardResponse<Void> delete(@AuthenticationPrincipal CurrentAccount me,
                                         @PathVariable Long id) {
        serviceService.delete(me.getId(), id);
        return StandardResponse.success("Đã xóa gói dịch vụ", null);
    }
}