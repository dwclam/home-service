package com.homeservice.integration.storage.dto;

public record ImageUploadResponse(
        String url,
        String fileName,
        String contentType,
        long size
) {
}
