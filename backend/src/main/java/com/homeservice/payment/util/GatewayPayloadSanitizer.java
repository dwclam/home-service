package com.homeservice.payment.util;

import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

/**
 * Strips secrets, signatures, credentials, and sensitive card/account numbers from verified gateway
 * payloads before persisting immutable JSON evidence in {@code gateway_events.verified_payload}.
 */
public final class GatewayPayloadSanitizer {

    private static final Set<String> EXACT_FORBIDDEN_KEYS = Set.of(
            "vnp_securehash",
            "vnp_securehashtype",
            "vnp_token",
            "securehash",
            "secure_hash",
            "signature",
            "authorization",
            "cookie",
            "set-cookie",
            "cvv",
            "cvc",
            "pin",
            "otp"
    );

    private static final List<String> FORBIDDEN_KEY_SUBSTRINGS = List.of(
            "secret",
            "password",
            "passwd",
            "securehash",
            "secure_hash",
            "signature",
            "privatekey",
            "private_key",
            "apikey",
            "api_key",
            "access_token",
            "refresh_token",
            "cardnumber",
            "card_number",
            "accountnumber",
            "account_number",
            "bankaccount",
            "bank_account"
    );

    private GatewayPayloadSanitizer() {
    }

    /**
     * Returns a deterministically sorted, deep-sanitized copy of a gateway payload map.
     * Signature and secret keys are removed completely.
     */
    public static Map<String, Object> sanitize(Map<String, ?> rawPayload) {
        if (rawPayload == null || rawPayload.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<String, Object> clean = new TreeMap<>();
        for (Map.Entry<String, ?> entry : rawPayload.entrySet()) {
            String key = entry.getKey();
            if (key == null || key.isBlank() || isSensitiveKey(key)) {
                continue;
            }
            Object sanitizedValue = sanitizeValue(entry.getValue());
            clean.put(key.trim(), sanitizedValue);
        }
        return Collections.unmodifiableMap(clean);
    }

    /**
     * Sanitizes the payload and serializes it into canonical JSON suitable for {@code verified_payload}.
     */
    public static String sanitizeToJson(Map<String, ?> rawPayload, ObjectMapper objectMapper) {
        if (objectMapper == null) {
            throw new IllegalArgumentException("ObjectMapper không được để trống.");
        }
        return objectMapper.writeValueAsString(sanitize(rawPayload));
    }

    public static boolean isSensitiveKey(String key) {
        String normalized = key.trim().toLowerCase(Locale.ROOT);
        if (EXACT_FORBIDDEN_KEYS.contains(normalized)) {
            return true;
        }
        if ("pan".equals(normalized) || "token".equals(normalized)) {
            return true;
        }
        for (String token : FORBIDDEN_KEY_SUBSTRINGS) {
            if (normalized.contains(token)) {
                return true;
            }
        }
        return false;
    }

    private static Object sanitizeValue(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Map<?, ?> mapValue) {
            Map<String, Object> nested = new TreeMap<>();
            for (Map.Entry<?, ?> entry : mapValue.entrySet()) {
                if (entry.getKey() == null) {
                    continue;
                }
                String key = String.valueOf(entry.getKey());
                if (key.isBlank() || isSensitiveKey(key)) {
                    continue;
                }
                nested.put(key.trim(), sanitizeValue(entry.getValue()));
            }
            return Collections.unmodifiableMap(nested);
        }
        if (value instanceof List<?> listValue) {
            List<Object> nested = new ArrayList<>(listValue.size());
            for (Object item : listValue) {
                nested.add(sanitizeValue(item));
            }
            return Collections.unmodifiableList(nested);
        }
        return value;
    }
}
