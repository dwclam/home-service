package com.homeservice.payment.dto.response;

import java.time.Instant;

public record AdminRefundBankAccountResponse(String bankName, String accountNumber, String maskedAccountNumber,
                                             String accountHolderName, Instant updatedAt) {
}
