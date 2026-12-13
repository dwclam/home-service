package com.homeservice.integration.storage;

public record StoredImageResult(
        String url,
        String fileName,
        String contentType,
        long size
) {
}
