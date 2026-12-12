package com.homeservice.payment.util;

import com.homeservice.payment.config.PaymentProperties;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;

@Component
public class BankAccountCryptoService {
    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;
    private final SecureRandom random = new SecureRandom();
    private final SecretKeySpec key;

    public BankAccountCryptoService(PaymentProperties properties, Environment environment) {
        String configured = properties.getBankEncryptionKey();
        boolean production = environment.matchesProfiles("prod");
        if (!production && (configured == null || configured.isBlank())) {
            configured = PaymentProperties.DEV_BANK_KEY;
        }
        byte[] decoded;
        try {
            decoded = Base64.getDecoder().decode(configured == null ? "" : configured.trim());
        } catch (IllegalArgumentException ex) {
            throw new IllegalStateException("BANK_ACCOUNT_ENCRYPTION_KEY phải là Base64 hợp lệ.");
        }
        if (decoded.length < 32) {
            throw new IllegalStateException("BANK_ACCOUNT_ENCRYPTION_KEY phải chứa ít nhất 32 byte.");
        }
        key = new SecretKeySpec(decoded, 0, 32, "AES");
        if (production && Arrays.equals(key.getEncoded(),
                Arrays.copyOf(Base64.getDecoder().decode(PaymentProperties.DEV_BANK_KEY), 32))) {
            throw new IllegalStateException("Profile prod yêu cầu BANK_ACCOUNT_ENCRYPTION_KEY riêng.");
        }
    }

    public String encrypt(String plainAccountNumber) {
        if (plainAccountNumber == null || plainAccountNumber.isBlank()) {
            throw new IllegalArgumentException("Thiếu số tài khoản.");
        }
        byte[] iv = new byte[IV_BYTES];
        random.nextBytes(iv);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
            byte[] encrypted = cipher.doFinal(plainAccountNumber.getBytes(StandardCharsets.UTF_8));
            byte[] combined = ByteBuffer.allocate(iv.length + encrypted.length).put(iv).put(encrypted).array();
            return "v1:" + Base64.getEncoder().encodeToString(combined);
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Không thể mã hóa số tài khoản.");
        }
    }

    public String decrypt(String cipherText) {
        if (cipherText != null && cipherText.startsWith("v1:")) {
            try {
                byte[] data = Base64.getDecoder().decode(cipherText.substring(3));
                if (data.length > IV_BYTES + TAG_BITS / 8) {
                    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                    cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, data, 0, IV_BYTES));
                    return new String(cipher.doFinal(data, IV_BYTES, data.length - IV_BYTES), StandardCharsets.UTF_8);
                }
            } catch (GeneralSecurityException | IllegalArgumentException ex) {
                // Malformed data and authentication failures expose the same diagnostic.
            }
        }
        throw new IllegalStateException("Không thể giải mã số tài khoản.");
    }

    public String maskedEncryptedNumber(String encrypted) {
        return encrypted == null ? null : mask(decrypt(encrypted));
    }

    public static String mask(String plainAccountNumber) {
        if (plainAccountNumber == null || plainAccountNumber.isBlank()) {
            return null;
        }
        String number = plainAccountNumber.trim();
        return number.length() <= 4 ? "****"
                : "*".repeat(Math.max(4, number.length() - 4)) + number.substring(number.length() - 4);
    }
}
