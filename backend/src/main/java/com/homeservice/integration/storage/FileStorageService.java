package com.homeservice.integration.storage;

public interface FileStorageService {
    String storeFile(byte[] fileBytes, String fileName);

    StoredImageResult storeImage(byte[] fileBytes, String originalFileName);

    StoredImageResource loadImage(String fileName);
}
