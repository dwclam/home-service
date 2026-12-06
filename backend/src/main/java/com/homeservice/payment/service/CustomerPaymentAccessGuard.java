package com.homeservice.payment.service;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.payment.exception.PaymentException;
import org.springframework.stereotype.Component;

/**
 * Shared guard verifying that a customer account is active, of type {@link AccountType#CUSTOMER},
 * and has a verified email before performing payment operations.
 */
@Component
public class CustomerPaymentAccessGuard {

    private final AccountRepository accountRepository;

    public CustomerPaymentAccessGuard(AccountRepository accountRepository) {
        this.accountRepository = accountRepository;
    }

    public Account requireActiveCustomer(Long customerId) {
        if (customerId == null) {
            throw PaymentException.forbidden("Không xác định được tài khoản khách hàng.");
        }
        Account account = accountRepository.findById(customerId)
                .orElseThrow(() -> PaymentException.forbidden("Không tìm thấy tài khoản khách hàng."));
        if (account.getAccountType() != AccountType.CUSTOMER
                || account.getStatus() != AccountStatus.ACTIVE
                || account.getEmailVerifiedAt() == null) {
            throw PaymentException.forbidden("Tài khoản khách hàng không hoạt động hoặc chưa xác thực email.");
        }
        return account;
    }
}
