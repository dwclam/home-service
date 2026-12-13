package com.homeservice.payment.dto.response;

import com.homeservice.payment.entity.Payout;
import com.homeservice.payment.enums.PayoutStatus;
import com.homeservice.payment.util.BankAccountCryptoService;
import lombok.Getter;

import java.time.Instant;

@Getter
public class ProviderPayoutResponse {
    private final Long id;
    private final Long bookingId;
    private final String bookingCode;
    private final String serviceTitle;
    private final String merchantTransferReference;
    private final String externalTransferReference;
    private final String bankCodeSnapshot;
    private final String maskedAccountNumberSnapshot;
    private final String accountHolderNameSnapshot;
    private final Long amountVnd;
    private final Long settledAmountVnd;
    private final PayoutStatus status;
    private final Instant requestedAt;
    private final Instant settledAt;
    private final String receiptUrl;

    public ProviderPayoutResponse(Payout payout, BankAccountCryptoService crypto) {
        id = payout.getId();
        bookingId = payout.getBooking().getId();
        bookingCode = payout.getBooking().getBookingCode();
        serviceTitle = payout.getBooking().getServiceTitleSnapshot();
        merchantTransferReference = payout.getMerchantTransferReference();
        externalTransferReference = payout.getExternalTransferReference();
        bankCodeSnapshot = payout.getBankCodeSnapshot();
        maskedAccountNumberSnapshot = crypto.maskedEncryptedNumber(payout.getBankAccountNumberEncryptedSnapshot());
        accountHolderNameSnapshot = payout.getBankAccountHolderNameSnapshot();
        amountVnd = payout.getAmountVnd();
        settledAmountVnd = payout.getSettledAmountVnd();
        status = payout.getStatus();
        requestedAt = payout.getRequestedAt();
        settledAt = payout.getSettledAt();
        receiptUrl = payout.getReceiptUrl();
    }
}
