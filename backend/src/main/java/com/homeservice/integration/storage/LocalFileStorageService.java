package com.homeservice.integration.storage;

import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.ResourceNotFoundException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardOpenOption;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class LocalFileStorageService implements FileStorageService {

    public static final long MAX_IMAGE_BYTES = 5L * 1024 * 1024;
    private static final Pattern SAFE_STORED_IMAGE_NAME =
            Pattern.compile("^[a-fA-F0-9-]{36}\\.(jpg|png|webp|gif)$");

    private final Path rootDir;

    public LocalFileStorageService(@Value("${app.storage.upload-dir:uploads}") String uploadDir) {
        this.rootDir = Paths.get(uploadDir).toAbsolutePath().normalize();
    }

    @Override
    public String storeFile(byte[] fileBytes, String fileName) {
        return storeImage(fileBytes, fileName).url();
    }

    @Override
    public StoredImageResult storeImage(byte[] fileBytes, String originalFileName) {
        if (fileBytes == null || fileBytes.length == 0) {
            throw new BusinessException("Tệp ảnh tải lên không được để trống");
        }
        if (fileBytes.length > MAX_IMAGE_BYTES) {
            throw new BusinessException("Kích thước ảnh vượt quá giới hạn 5MB");
        }

        DetectedImageFormat format = detectImageFormat(fileBytes);
        if (format == null) {
            throw new BusinessException("Định dạng tệp không hợp lệ. Chỉ chấp nhận ảnh JPG, PNG, WEBP hoặc GIF");
        }

        String storedFileName = UUID.randomUUID() + format.extension();
        Path targetPath = rootDir.resolve(storedFileName).normalize();
        if (!targetPath.startsWith(rootDir)) {
            throw new BusinessException("Đường dẫn lưu trữ tệp không hợp lệ");
        }

        try {
            Files.createDirectories(rootDir);
            Files.write(targetPath, fileBytes, StandardOpenOption.CREATE_NEW);
        } catch (IOException ex) {
            throw new IllegalStateException("Không thể lưu tệp ảnh lên máy chủ", ex);
        }

        String publicUrl = "/api/uploads/" + storedFileName;
        return new StoredImageResult(publicUrl, storedFileName, format.contentType(), fileBytes.length);
    }

    @Override
    public StoredImageResource loadImage(String fileName) {
        if (fileName == null || !SAFE_STORED_IMAGE_NAME.matcher(fileName).matches()) {
            throw new ResourceNotFoundException("Không tìm thấy ảnh");
        }

        Path targetPath = rootDir.resolve(fileName).normalize();
        if (!targetPath.startsWith(rootDir) || !Files.isRegularFile(targetPath)) {
            throw new ResourceNotFoundException("Không tìm thấy ảnh");
        }

        String lower = fileName.toLowerCase();
        String contentType;
        if (lower.endsWith(".png")) {
            contentType = "image/png";
        } else if (lower.endsWith(".webp")) {
            contentType = "image/webp";
        } else if (lower.endsWith(".gif")) {
            contentType = "image/gif";
        } else {
            contentType = "image/jpeg";
        }

        return new StoredImageResource(new FileSystemResource(targetPath), contentType, fileName);
    }

    private DetectedImageFormat detectImageFormat(byte[] bytes) {
        // JPEG: FF D8 FF
        if (bytes.length >= 3
                && (bytes[0] & 0xFF) == 0xFF
                && (bytes[1] & 0xFF) == 0xD8
                && (bytes[2] & 0xFF) == 0xFF) {
            return new DetectedImageFormat(".jpg", "image/jpeg");
        }

        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if (bytes.length >= 8
                && (bytes[0] & 0xFF) == 0x89
                && bytes[1] == 0x50
                && bytes[2] == 0x4E
                && bytes[3] == 0x47
                && bytes[4] == 0x0D
                && bytes[5] == 0x0A
                && bytes[6] == 0x1A
                && bytes[7] == 0x0A) {
            return new DetectedImageFormat(".png", "image/png");
        }

        // WEBP: "RIFF" .... "WEBP"
        if (bytes.length >= 12
                && bytes[0] == 'R'
                && bytes[1] == 'I'
                && bytes[2] == 'F'
                && bytes[3] == 'F'
                && bytes[8] == 'W'
                && bytes[9] == 'E'
                && bytes[10] == 'B'
                && bytes[11] == 'P') {
            return new DetectedImageFormat(".webp", "image/webp");
        }

        // GIF: "GIF87a" or "GIF89a"
        if (bytes.length >= 6
                && bytes[0] == 'G'
                && bytes[1] == 'I'
                && bytes[2] == 'F'
                && bytes[3] == '8'
                && (bytes[4] == '7' || bytes[4] == '9')
                && bytes[5] == 'a') {
            return new DetectedImageFormat(".gif", "image/gif");
        }

        return null;
    }

    private record DetectedImageFormat(String extension, String contentType) {
    }
}
