package com.homeservice.provider.service;

import com.homeservice.account.entity.Account;
import com.homeservice.admin.service.AdminAccountGuard;
import com.homeservice.audit.service.AdminAuditLogService;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.DataConflictException;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.payment.util.BankAccountCryptoService;
import com.homeservice.provider.dto.request.UpsertProviderBankAccountRequest;
import com.homeservice.provider.dto.response.AdminProviderBankAccountResponse;
import com.homeservice.provider.dto.response.ProviderBankAccountResponse;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.BankVerificationStatus;
import com.homeservice.provider.repository.ProviderProfileRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.text.Normalizer;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import java.util.Map;

import static com.homeservice.provider.enums.BankVerificationStatus.*;

@Service
@RequiredArgsConstructor
public class ProviderBankAccountService {
    private final ProviderProfileRepository profiles;
    private final ProviderAccountGuard providerGuard;
    private final AdminAccountGuard adminGuard;
    private final AdminAuditLogService audit;
    private final BankAccountCryptoService crypto;
    private final Clock clock;

    @Transactional(readOnly = true)
    public ProviderBankAccountResponse getMine(Long providerId) {
        providerGuard.requireActive(providerId);
        ProviderProfile profile = profiles.findByAccountId(providerId).orElseThrow(this::profileNotFound);
        return new ProviderBankAccountResponse(profile, BankAccountCryptoService.mask(decryptNumber(profile)));
    }

    @Transactional
    public ProviderBankAccountResponse upsertMine(Long providerId, UpsertProviderBankAccountRequest request) {
        providerGuard.requireActive(providerId);
        ProviderProfile profile = lockProfile(providerId);
        String bank = request.getBankCode().strip();
        String number = request.getAccountNumber().replaceAll("(?U)\\s+", "").toUpperCase(Locale.ROOT);
        String holder = Normalizer.normalize(request.getAccountHolderName(), Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "").replace('đ', 'D').replace('Đ', 'D')
                .replaceAll("(?U)\\s+", " ").trim().toUpperCase(Locale.ROOT);
        if (bank.length() < 2 || bank.length() > 50
                || request.getBankCode().contains("\r") || request.getBankCode().contains("\n")) {
            throw new BusinessException("Mã hoặc tên ngân hàng phải từ 2 đến 50 ký tự và nằm trên một dòng.");
        }
        if (!number.matches("[A-Z0-9]{6,30}")) {
            throw new BusinessException("Số tài khoản phải gồm 6 đến 30 chữ cái A–Z hoặc chữ số.");
        }
        if (!holder.matches("[A-Z ]{2,200}")) {
            throw new BusinessException("Tên chủ tài khoản phải từ 2 đến 200 ký tự, chỉ gồm chữ cái và khoảng trắng.");
        }
        if (bank.toUpperCase(Locale.ROOT).replaceAll("(?U)\\s+", "").contains(number)
                || holder.replace(" ", "").contains(number)) {
            throw new BusinessException("Mã ngân hàng và tên chủ tài khoản không được chứa số tài khoản.");
        }

        boolean unchanged = profile.getBankVerificationStatus() != NOT_PROVIDED
                && bank.equals(profile.getBankCode()) && holder.equals(profile.getBankAccountHolderName())
                && number.equals(decryptNumber(profile));
        if (!unchanged) {
            profile.setBankCode(bank);
            profile.setBankAccountNumberEncrypted(crypto.encrypt(number));
            profile.setBankAccountHolderName(holder);
            clearVerification(profile);
            profiles.saveAndFlush(profile);
        }
        return new ProviderBankAccountResponse(profile, BankAccountCryptoService.mask(number));
    }

    @Transactional(readOnly = true)
    public PageResponse<AdminProviderBankAccountResponse> listForAdmin(Long adminId, BankVerificationStatus status,
                                                                     String keyword, int page, int size) {
        adminGuard.requireActiveAdmin(adminId);
        if (page < 0 || size < 1 || size > 50) {
            throw new BusinessException("page phải từ 0 và size từ 1 đến 50.");
        }
        String term = keyword == null ? "" : keyword.strip().toLowerCase(Locale.ROOT);
        String pattern = "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        var pageable = PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "updatedAt", "accountId"));
        var result = profiles.searchBankAccounts(status, !term.isEmpty(), pattern, pageable)
                .map(profile -> AdminProviderBankAccountResponse.forList(profile, crypto));
        return new PageResponse<>(result.getContent(), result.getNumber(), result.getSize(),
                result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public AdminProviderBankAccountResponse detailForAdmin(Long adminId, Long providerId) {
        adminGuard.requireActiveAdmin(adminId);
        if (providerId <= 0) {
            throw profileNotFound();
        }
        ProviderProfile profile = profiles.findByAccountIdWithAccount(providerId).orElseThrow(this::profileNotFound);
        return AdminProviderBankAccountResponse.forDetail(profile, decryptNumber(profile));
    }

    @Transactional
    public AdminProviderBankAccountResponse verifyForAdmin(Long adminId, Long providerId) {
        Account admin = adminGuard.requireActiveAdmin(adminId);
        ProviderProfile profile = lockProfile(providerId);
        if (profile.getBankVerificationStatus() == NOT_PROVIDED || !StringUtils.hasText(profile.getBankCode())
                || !StringUtils.hasText(profile.getBankAccountNumberEncrypted())
                || !StringUtils.hasText(profile.getBankAccountHolderName())) {
            throw new DataConflictException("Nhà cung cấp chưa khai báo thông tin tài khoản ngân hàng.");
        }
        String number = decryptNumber(profile);
        if (profile.getBankVerificationStatus() == PENDING) {
            Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
            profile.setBankVerificationStatus(VERIFIED);
            profile.setBankVerifiedByAdmin(admin);
            profile.setBankVerifiedAt(now);
            profiles.saveAndFlush(profile);
            audit.record(admin, "PROVIDER_BANK_ACCOUNT_VERIFIED", "PROVIDER_PROFILE", providerId.toString(), null,
                    Map.of("bankVerificationStatus", Map.of("from", PENDING, "to", VERIFIED),
                            "bankCode", profile.getBankCode(), "maskedAccountNumber", BankAccountCryptoService.mask(number),
                            "accountHolderName", profile.getBankAccountHolderName()), now);
        }
        return AdminProviderBankAccountResponse.forDetail(profile, number);
    }

    @Transactional
    public AdminProviderBankAccountResponse unverifyForAdmin(Long adminId, Long providerId, String reason) {
        Account admin = adminGuard.requireActiveAdmin(adminId);
        ProviderProfile profile = lockProfile(providerId);
        if (profile.getBankVerificationStatus() != VERIFIED) {
            throw new DataConflictException("Chỉ có thể gỡ xác minh đối với tài khoản ngân hàng đã được xác minh.");
        }
        String cleanReason = reason.trim();
        if (cleanReason.length() < 5 || cleanReason.length() > 500) {
            throw new BusinessException("Lý do gỡ xác minh phải từ 5 đến 500 ký tự.");
        }
        String number = decryptNumber(profile);
        String masked = BankAccountCryptoService.mask(number);
        // Admin có thể dán STK kèm khoảng trắng vào lý do đối chiếu.
        cleanReason = cleanReason.replaceAll("(?iU)" + String.join("\\s*", number.split("")), masked);
        Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
        clearVerification(profile);
        profiles.saveAndFlush(profile);
        audit.record(admin, "PROVIDER_BANK_ACCOUNT_UNVERIFIED", "PROVIDER_PROFILE", providerId.toString(), cleanReason,
                Map.of("bankVerificationStatus", Map.of("from", VERIFIED, "to", PENDING),
                        "bankCode", profile.getBankCode(), "maskedAccountNumber", masked), now);
        return AdminProviderBankAccountResponse.forDetail(profile, number);
    }

    private void clearVerification(ProviderProfile profile) {
        profile.setBankVerificationStatus(PENDING);
        profile.setBankVerifiedByAdmin(null);
        profile.setBankVerifiedAt(null);
    }

    private String decryptNumber(ProviderProfile profile) {
        String encrypted = profile.getBankAccountNumberEncrypted();
        return profile.getBankVerificationStatus() == NOT_PROVIDED || encrypted == null ? null : crypto.decrypt(encrypted);
    }

    private ProviderProfile lockProfile(Long providerId) {
        return profiles.findByAccountIdForUpdate(providerId).orElseThrow(this::profileNotFound);
    }

    private ResourceNotFoundException profileNotFound() {
        return new ResourceNotFoundException("Không tìm thấy hồ sơ nhà cung cấp.");
    }
}
