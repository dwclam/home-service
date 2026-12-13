package com.homeservice.provider.controller;

import com.homeservice.common.dto.StandardResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.integration.storage.FileStorageService;
import com.homeservice.integration.storage.StoredImageResult;
import com.homeservice.integration.storage.dto.ImageUploadResponse;
import com.homeservice.provider.service.ProviderAccountGuard;
import com.homeservice.security.CurrentAccount;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;

@RestController
@RequestMapping({"/api/provider/uploads", "/api/v1/provider/uploads"})
@RequiredArgsConstructor
public class ProviderImageUploadController {

    private final FileStorageService fileStorageService;
    private final ProviderAccountGuard providerAccountGuard;

    @PostMapping(value = "/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public StandardResponse<ImageUploadResponse> uploadImage(
            @AuthenticationPrincipal CurrentAccount me,
            @RequestParam("file") MultipartFile file
    ) {
        providerAccountGuard.requireActive(me.getId());

        if (file == null || file.isEmpty()) {
            throw new BusinessException("Vui lòng chọn tệp ảnh để tải lên");
        }

        final byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw new BusinessException("Không thể đọc dữ liệu tệp ảnh tải lên");
        }

        StoredImageResult stored = fileStorageService.storeImage(bytes, file.getOriginalFilename());
        ImageUploadResponse response = new ImageUploadResponse(
                stored.url(),
                stored.fileName(),
                stored.contentType(),
                stored.size()
        );
        return StandardResponse.success("Đã tải ảnh lên", response);
    }
}
