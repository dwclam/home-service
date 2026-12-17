package com.homeservice.integration.storage;

import com.homeservice.common.exception.BusinessException;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Xác thực và chuẩn hóa đường dẫn ảnh đã tải lên hệ thống (/api/uploads/<uuid>.<ext>).
 * Chặn URL ngoài, XSS (javascript:), hoặc path traversal.
 */
public final class UploadedImageUrlValidator {

    private static final Pattern SAFE_UPLOAD_URL = Pattern.compile(
            "^/api(?:/v1)?/uploads/([a-fA-F0-9-]{36}\\.(?:jpg|png|webp|gif))$"
    );

    private UploadedImageUrlValidator() {
    }

    public static String normalizeOptional(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            return null;
        }
        String trimmed = rawUrl.trim();
        Matcher matcher = SAFE_UPLOAD_URL.matcher(trimmed);
        if (!matcher.matches()) {
            throw new BusinessException("Đường dẫn ảnh đính kèm không hợp lệ. Vui lòng tải ảnh qua hệ thống.");
        }
        return "/api/uploads/" + matcher.group(1);
    }

    public static List<String> normalizeOptionalList(List<String> rawUrls, int maxItems) {
        if (rawUrls == null || rawUrls.isEmpty()) {
            return List.of();
        }
        Set<String> normalized = new LinkedHashSet<>();
        for (String raw : rawUrls) {
            String clean = normalizeOptional(raw);
            if (clean != null) {
                normalized.add(clean);
            }
        }
        if (normalized.size() > maxItems) {
            throw new BusinessException("Chỉ được đính kèm tối đa " + maxItems + " ảnh.");
        }
        return new ArrayList<>(normalized);
    }
}
