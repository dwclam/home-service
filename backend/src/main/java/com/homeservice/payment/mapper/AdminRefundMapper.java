package com.homeservice.payment.mapper;

import com.homeservice.audit.entity.AdminAuditLog;
import com.homeservice.payment.dto.response.*;
import com.homeservice.payment.entity.BookingRefundAccount;
import com.homeservice.payment.entity.Refund;
import com.homeservice.payment.util.BankAccountCryptoService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

@Component
@RequiredArgsConstructor
public class AdminRefundMapper {
    private final BankAccountCryptoService crypto;
    private final ObjectMapper json;

    public AdminRefundBankAccountResponse account(BookingRefundAccount account) {
        String number = crypto.decrypt(account.getAccountNumberEncrypted());
        return new AdminRefundBankAccountResponse(account.getBankName(), number, BankAccountCryptoService.mask(number),
                account.getAccountHolderName(), account.getUpdatedAt());
    }

    public AdminRefundSummaryResponse summary(Refund refund) {
        AdminRefundSummaryResponse response = new AdminRefundSummaryResponse();
        populate(response, refund);
        response.setMaskedAccountNumberSnapshot(crypto.maskedEncryptedNumber(refund.getBankAccountNumberEncryptedSnapshot()));
        return response;
    }

    public AdminRefundDetailResponse detail(Refund refund) {
        AdminRefundDetailResponse response = new AdminRefundDetailResponse();
        populate(response, refund);
        if (refund.getBankAccountNumberEncryptedSnapshot() != null) {
            String number = crypto.decrypt(refund.getBankAccountNumberEncryptedSnapshot());
            response.setAccountNumberSnapshot(number);
            response.setMaskedAccountNumberSnapshot(BankAccountCryptoService.mask(number));
        }
        var payment = refund.getPaymentTransaction();
        response.setPaymentExpectedAmountVnd(payment.getExpectedAmountVnd());
        response.setPaymentReceivedAmountVnd(payment.getReceivedAmountVnd());
        response.setPaymentRefundDueVnd(payment.getRefundDueVnd());
        response.setPaymentRefundReason(payment.getRefundReason());
        return response;
    }

    private void populate(AdminRefundSummaryResponse response, Refund refund) {
        var payment = refund.getPaymentTransaction();
        var booking = payment.getBooking();
        var customer = booking.getCustomer();
        response.setBookingId(booking.getId());
        response.setBookingCode(booking.getBookingCode());
        response.setPaymentTransactionId(payment.getId());
        response.setPaymentMerchantReference(payment.getMerchantReference());
        response.setCustomerId(customer.getId());
        response.setCustomerEmail(customer.getEmail());
        response.setCustomerDisplayName(customer.getDisplayName());
        response.setBankNameSnapshot(refund.getBankNameSnapshot());
        response.setAccountHolderNameSnapshot(refund.getBankAccountHolderNameSnapshot());
        response.setFailureCode(refund.getFailureCode());
        response.setId(refund.getId());
        response.setProcessor(refund.getProcessor());
        response.setMerchantRefundReference(refund.getMerchantRefundReference());
        response.setExternalRefundId(refund.getExternalRefundId());
        response.setAmountVnd(refund.getAmountVnd());
        response.setSettledAmountVnd(refund.getSettledAmountVnd());
        response.setProcessingFeeVnd(refund.getProcessingFeeVnd());
        response.setStatus(refund.getStatus());
        response.setRequestedAt(refund.getRequestedAt());
        response.setSettledAt(refund.getSettledAt());
        response.setProcessedByAdminId(refund.getProcessedByAdmin() == null ? null : refund.getProcessedByAdmin().getId());
        response.setProcessedByAdminEmail(refund.getProcessedByAdmin() == null ? null : refund.getProcessedByAdmin().getEmail());
        response.setFailureReason(refund.getFailureReason());
        response.setCreatedAt(refund.getCreatedAt());
        response.setUpdatedAt(refund.getUpdatedAt());
    }

    public PaymentAuditLogResponse toAuditLog(AdminAuditLog audit) {
        PaymentAuditLogResponse response = new PaymentAuditLogResponse();
        response.setId(audit.getId());
        response.setAdminId(audit.getAdmin() == null ? null : audit.getAdmin().getId());
        response.setAdminDisplayName(audit.getAdmin() == null ? null : audit.getAdmin().getDisplayName());
        response.setAction(audit.getAction());
        response.setReason(audit.getReason());
        if (audit.getChanges() != null && !audit.getChanges().isBlank()) {
            try {
                response.setChanges(json.readTree(audit.getChanges()));
            } catch (JacksonException ignored) {
                // Keep the audit entry visible even if legacy changes are malformed.
            }
        }
        response.setCreatedAt(audit.getCreatedAt());
        return response;
    }
}
