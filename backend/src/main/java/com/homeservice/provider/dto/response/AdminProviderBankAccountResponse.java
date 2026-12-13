package com.homeservice.provider.dto.response;

import com.homeservice.account.enums.AccountStatus;
import com.homeservice.payment.util.BankAccountCryptoService;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.BankVerificationStatus;
import lombok.Getter;

import java.time.Instant;

@Getter
public class AdminProviderBankAccountResponse {
    private final Long providerId;
    private final String businessName;
    private final String displayName;
    private final String email;
    private final AccountStatus accountStatus;
    private final String bankCode;
    private final String accountNumber;
    private final String maskedAccountNumber;
    private final String accountHolderName;
    private final BankVerificationStatus bankVerificationStatus;
    private final Instant bankVerifiedAt;
    private final Long bankVerifiedByAdminId;
    private final Instant updatedAt;

    public static AdminProviderBankAccountResponse forList(ProviderProfile profile, BankAccountCryptoService crypto) {
        String masked = profile.getBankVerificationStatus() == BankVerificationStatus.NOT_PROVIDED
                ? null : crypto.maskedEncryptedNumber(profile.getBankAccountNumberEncrypted());
        return new AdminProviderBankAccountResponse(profile, null, masked);
    }

    public static AdminProviderBankAccountResponse forDetail(ProviderProfile profile, String accountNumber) {
        return new AdminProviderBankAccountResponse(profile, accountNumber, BankAccountCryptoService.mask(accountNumber));
    }

    private AdminProviderBankAccountResponse(ProviderProfile profile, String accountNumber, String maskedAccountNumber) {
        this.providerId = profile.getAccountId();
        this.businessName = profile.getBusinessName();
        this.displayName = profile.getAccount().getDisplayName();
        this.email = profile.getAccount().getEmail();
        this.accountStatus = profile.getAccount().getStatus();
        this.bankVerificationStatus = profile.getBankVerificationStatus();
        boolean provided = bankVerificationStatus != BankVerificationStatus.NOT_PROVIDED;
        this.bankCode = provided ? profile.getBankCode() : null;
        this.accountNumber = accountNumber;
        this.maskedAccountNumber = maskedAccountNumber;
        this.accountHolderName = provided ? profile.getBankAccountHolderName() : null;
        boolean verified = bankVerificationStatus == BankVerificationStatus.VERIFIED;
        this.bankVerifiedAt = verified ? profile.getBankVerifiedAt() : null;
        this.bankVerifiedByAdminId = verified && profile.getBankVerifiedByAdmin() != null
                ? profile.getBankVerifiedByAdmin().getId() : null;
        this.updatedAt = profile.getUpdatedAt();
    }
}
