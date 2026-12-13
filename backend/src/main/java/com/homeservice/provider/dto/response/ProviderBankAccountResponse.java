package com.homeservice.provider.dto.response;

import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.BankVerificationStatus;
import lombok.Getter;

import java.time.Instant;

@Getter
public class ProviderBankAccountResponse {
    private final Long providerId;
    private final String bankCode;
    private final String maskedAccountNumber;
    private final String accountHolderName;
    private final BankVerificationStatus bankVerificationStatus;
    private final Instant bankVerifiedAt;
    private final Instant updatedAt;

    public ProviderBankAccountResponse(ProviderProfile profile, String maskedAccountNumber) {
        this.providerId = profile.getAccountId();
        this.bankVerificationStatus = profile.getBankVerificationStatus();
        boolean provided = bankVerificationStatus != BankVerificationStatus.NOT_PROVIDED;
        this.bankCode = provided ? profile.getBankCode() : null;
        this.maskedAccountNumber = maskedAccountNumber;
        this.accountHolderName = provided ? profile.getBankAccountHolderName() : null;
        this.bankVerifiedAt = bankVerificationStatus == BankVerificationStatus.VERIFIED ? profile.getBankVerifiedAt() : null;
        this.updatedAt = profile.getUpdatedAt();
    }
}
