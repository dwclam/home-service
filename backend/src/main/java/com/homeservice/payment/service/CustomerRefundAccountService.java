package com.homeservice.payment.service;

import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.payment.dto.request.UpsertRefundBankAccountRequest;
import com.homeservice.payment.dto.response.CustomerRefundBankAccountResponse;
import com.homeservice.payment.entity.BookingRefundAccount;
import com.homeservice.payment.exception.PaymentException;
import com.homeservice.payment.repository.BookingRefundAccountRepository;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.repository.RefundRepository;
import com.homeservice.payment.util.BankAccountCryptoService;
import com.homeservice.payment.util.PaymentTotals;
import com.homeservice.payment.util.RefundTotals;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.time.Clock;
import java.time.Instant;
import java.util.Locale;

@Service
@RequiredArgsConstructor
public class CustomerRefundAccountService {
    private final CustomerPaymentAccessGuard access;
    private final BookingRepository bookings;
    private final BookingRefundAccountRepository accounts;
    private final PaymentTransactionRepository payments;
    private final RefundRepository refunds;
    private final BankAccountCryptoService crypto;
    private final Clock clock;

    @Transactional
    public CustomerRefundBankAccountResponse upsert(Long customerId, Long bookingId, UpsertRefundBankAccountRequest input) {
        access.requireActiveCustomer(customerId);
        if (bookingId == null || bookingId <= 0) {
            throw new ResourceNotFoundException("Không tìm thấy đơn đặt lịch.");
        }
        Long ownerId = bookings.findCustomerIdById(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt lịch."));
        if (!ownerId.equals(customerId)) {
            throw PaymentException.forbidden("Bạn không có quyền cập nhật tài khoản nhận hoàn của đơn này.");
        }
        Booking booking = bookings.findByIdForUpdate(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt lịch."));
        var existing = accounts.findByBookingIdForUpdate(bookingId);
        var due = PaymentTotals.from(payments.findByBookingIdForUpdate(bookingId)).refundDueVnd();
        var totals = RefundTotals.from(refunds.findByBookingIdForUpdate(bookingId));
        if (due == null) {
            throw PaymentException.refundObligationUnresolved();
        }
        if (totals.hasOpenRefund()) {
            throw PaymentException.refundInProgress();
        }
        if (due <= totals.settledVnd()) {
            throw PaymentException.refundNotRequired();
        }

        String bank = input.getBankName().strip();
        String number = input.getAccountNumber().replaceAll("(?U)\\s+", "");
        String holder = Normalizer.normalize(input.getAccountHolderName(), Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "").replace('đ', 'D').replace('Đ', 'D')
                .replaceAll("(?U)\\s+", " ").trim();
        if (bank.length() < 2 || bank.length() > 100 || !number.matches("[A-Za-z0-9]{6,30}")
                || !holder.matches("[A-Za-z ]{2,150}")) {
            throw new IllegalArgumentException("Tên ngân hàng, số tài khoản hoặc tên chủ tài khoản không hợp lệ.");
        }
        number = number.toUpperCase(Locale.ROOT);
        holder = holder.toUpperCase(Locale.ROOT);
        if (bank.toUpperCase(Locale.ROOT).replaceAll("(?U)\\s+", "").contains(number)
                || holder.replace(" ", "").contains(number)) {
            throw new IllegalArgumentException("Tên ngân hàng và tên chủ tài khoản không được chứa số tài khoản.");
        }
        Instant now = clock.instant();
        BookingRefundAccount account = existing.orElseGet(() -> {
            var created = new BookingRefundAccount();
            created.setBooking(booking);
            created.setCreatedAt(now);
            return created;
        });
        account.setBankName(bank);
        account.setAccountNumberEncrypted(crypto.encrypt(number));
        account.setAccountHolderName(holder);
        account.setSubmittedByCustomerId(customerId);
        account.setUpdatedAt(now);
        return toResponse(accounts.saveAndFlush(account));
    }

    public CustomerRefundBankAccountResponse findForHistory(Long bookingId) {
        return accounts.findById(bookingId).map(this::toResponse).orElse(null);
    }

    private CustomerRefundBankAccountResponse toResponse(BookingRefundAccount account) {
        return new CustomerRefundBankAccountResponse(account.getBookingId(), account.getBankName(),
                crypto.maskedEncryptedNumber(account.getAccountNumberEncrypted()),
                account.getAccountHolderName(), account.getUpdatedAt());
    }
}
