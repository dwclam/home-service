package com.homeservice.payment.dto.response;

import java.time.Instant;

public record CustomerRefundBankAccountResponse(Long bookingId, String bankName, String maskedAccountNumber,
                                                String accountHolderName, Instant updatedAt) {
}
