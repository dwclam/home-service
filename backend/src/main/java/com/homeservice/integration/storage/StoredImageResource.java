package com.homeservice.integration.storage;

import org.springframework.core.io.Resource;

public record StoredImageResource(
        Resource resource,
        String contentType,
        String fileName
) {
}
