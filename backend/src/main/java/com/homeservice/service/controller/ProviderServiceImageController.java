package com.homeservice.service.controller;

import com.homeservice.common.dto.StandardResponse;
import com.homeservice.security.CurrentAccount;
import com.homeservice.service.dto.AddServiceImageRequest;
import com.homeservice.service.dto.ReorderServiceImagesRequest;
import com.homeservice.service.dto.ServiceImageResponse;
import com.homeservice.service.service.ServiceImageService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

// UC19: NCC quản lý ảnh của dịch vụ của mình. Bọc StandardResponse.
@RestController
@RequestMapping({"/api/provider/services/{serviceId}/images", "/api/v1/provider/services/{serviceId}/images"})
@RequiredArgsConstructor
public class ProviderServiceImageController {

    private final ServiceImageService serviceImageService;

    // Danh sách ảnh của dịch vụ (kèm id để xóa hoặc đổi thứ tự)
    @GetMapping
    public StandardResponse<List<ServiceImageResponse>> list(@AuthenticationPrincipal CurrentAccount me,
                                                             @PathVariable Long serviceId) {
        return StandardResponse.success(serviceImageService.list(me.getId(), serviceId));
    }

    // Thêm một ảnh vào cuối danh sách
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public StandardResponse<ServiceImageResponse> add(@AuthenticationPrincipal CurrentAccount me,
                                                      @PathVariable Long serviceId,
                                                      @Valid @RequestBody AddServiceImageRequest req) {
        return StandardResponse.success("Đã thêm ảnh", serviceImageService.add(me.getId(), serviceId, req));
    }

    // Xóa một ảnh. Đổi từ 204 sang 200 vì không thể bọc body vào 204.
    @DeleteMapping("/{imageId}")
    public StandardResponse<Void> delete(@AuthenticationPrincipal CurrentAccount me,
                                         @PathVariable Long serviceId,
                                         @PathVariable Long imageId) {
        serviceImageService.delete(me.getId(), serviceId, imageId);
        return StandardResponse.success("Đã xóa ảnh", null);
    }

    // Đổi thứ tự: gửi danh sách id ảnh theo thứ tự mới
    @PutMapping("/order")
    public StandardResponse<List<ServiceImageResponse>> reorder(@AuthenticationPrincipal CurrentAccount me,
                                                                @PathVariable Long serviceId,
                                                                @Valid @RequestBody ReorderServiceImagesRequest req) {
        return StandardResponse.success("Đã đổi thứ tự ảnh", serviceImageService.reorder(me.getId(), serviceId, req));
    }
}