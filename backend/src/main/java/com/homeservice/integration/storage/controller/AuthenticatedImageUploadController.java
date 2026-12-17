package com.homeservice.integration.storage.controller;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.integration.storage.FileStorageService;
import com.homeservice.integration.storage.StoredImageResult;
import com.homeservice.integration.storage.dto.ImageUploadResponse;
import com.homeservice.security.CurrentAccount;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;

/**
 * Endpoint tải ảnh chung cho người dùng đã đăng nhập (Khách hàng, Đối tác, Quản trị viên)
 * phục vụ đính kèm ảnh hiện trường trong Chat & Khiếu nại/Hỗ trợ.
 */
@RestController
@RequestMapping({"/api/uploads", "/api/v1/uploads"})
@RequiredArgsConstructor
public class AuthenticatedImageUploadController {

    private final FileStorageService fileStorageService;
    private final AccountRepository accountRepository;

    @PostMapping(value = "/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public StandardResponse<ImageUploadResponse> uploadImage(
            @AuthenticationPrincipal CurrentAccount currentAccount,
            @RequestParam("file") MultipartFile file
    ) {
        if (currentAccount == null || currentAccount.getId() == null) {
            throw new AccessDeniedException("Vui lòng đăng nhập để tải ảnh lên.");
        }
        Account account = accountRepository.findById(currentAccount.getId())
                .orElseThrow(() -> new AccessDeniedException("Không tìm thấy tài khoản người dùng."));
        if (account.getStatus() != AccountStatus.ACTIVE) {
            throw new AccessDeniedException("Tài khoản chưa kích hoạt hoặc đã bị khóa.");
        }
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
