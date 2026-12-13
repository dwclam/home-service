package com.homeservice.payment.dto.response;

import com.homeservice.payment.entity.Payout;
import com.homeservice.payment.enums.PayoutStatus;
import com.homeservice.payment.util.BankAccountCryptoService;
import lombok.Getter;

import java.time.Instant;

@Getter
public class AdminPayoutResponse {
    private final Long id;
    private final Long bookingId;
    private final String bookingCode;
    private final Long providerId;
    private final String providerBusinessName;
    private final String providerEmail;
    private final String merchantTransferReference;
    private final String transferChannelKey;
    private final String externalTransferReference;
    private final String reconciliationKey;
    private final String bankCodeSnapshot;
    private final String accountNumberSnapshot;
    private final String maskedAccountNumberSnapshot;
    private final String accountHolderNameSnapshot;
    private final Long amountVnd;
    private final Long settledAmountVnd;
    private final Long processingFeeVnd;
    private final PayoutStatus status;
    private final Long approvedByAdminId;
    private final Instant approvedAt;
    private final Instant requestedAt;
    private final Long verifiedByAdminId;
    private final Instant settledAt;
    private final String receiptUrl;
    private final String failureReason;

    public static AdminPayoutResponse forList(Payout payout, BankAccountCryptoService crypto) {
        return new AdminPayoutResponse(payout, null, crypto.maskedEncryptedNumber(payout.getBankAccountNumberEncryptedSnapshot()));
    }

    public static AdminPayoutResponse forDetail(Payout payout, String plainAccount) {
        return new AdminPayoutResponse(payout, plainAccount, BankAccountCryptoService.mask(plainAccount));
    }

    private AdminPayoutResponse(Payout payout, String plainAccount, String maskedAccount) {
        id = payout.getId();
        bookingId = payout.getBooking().getId();
        bookingCode = payout.getBooking().getBookingCode();
        providerId = payout.getProvider().getAccountId();
        providerBusinessName = payout.getProvider().getBusinessName();
        providerEmail = payout.getProvider().getAccount().getEmail();
        merchantTransferReference = payout.getMerchantTransferReference();
        transferChannelKey = payout.getTransferChannelKey();
        externalTransferReference = payout.getExternalTransferReference();
        reconciliationKey = payout.getReconciliationKey();
        bankCodeSnapshot = payout.getBankCodeSnapshot();
        accountNumberSnapshot = plainAccount;
        maskedAccountNumberSnapshot = maskedAccount;
        accountHolderNameSnapshot = payout.getBankAccountHolderNameSnapshot();
        amountVnd = payout.getAmountVnd();
        settledAmountVnd = payout.getSettledAmountVnd();
        processingFeeVnd = payout.getProcessingFeeVnd();
        status = payout.getStatus();
        approvedByAdminId = payout.getApprovedByAdmin().getId();
        approvedAt = payout.getApprovedAt();
        requestedAt = payout.getRequestedAt();
        verifiedByAdminId = payout.getVerifiedByAdmin() == null ? null : payout.getVerifiedByAdmin().getId();
        settledAt = payout.getSettledAt();
        receiptUrl = payout.getReceiptUrl();
        failureReason = payout.getFailureReason();
    }
}
