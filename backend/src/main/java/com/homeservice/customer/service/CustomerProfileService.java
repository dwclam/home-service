package com.homeservice.customer.service;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.customer.dto.request.UpdateCustomerProfileRequest;
import com.homeservice.customer.dto.response.CustomerProfileResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// UC14: khách xem và sửa hồ sơ cá nhân. Chỉ đổi tên hiển thị và điện thoại.
@Service
@RequiredArgsConstructor
public class CustomerProfileService {
    private final AccountRepository accounts;

    @Transactional(readOnly = true)
    public CustomerProfileResponse get(Long customerId) {
        Account account = accounts.findById(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản."));
        return CustomerProfileResponse.from(account);
    }

    @Transactional
    public CustomerProfileResponse update(Long customerId, UpdateCustomerProfileRequest request) {
        // Khóa dòng account để nối tiếp với khóa tài khoản và đăng nhập đang chạy
        Account account = accounts.findByIdForUpdate(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản."));
        if (account.getStatus() != AccountStatus.ACTIVE) {
            throw new BusinessException("Tài khoản không ở trạng thái hoạt động nên không thể sửa hồ sơ.");
        }
        // Chỉ hai trường này được đổi; email, loại tài khoản, trạng thái giữ nguyên
        account.setDisplayName(request.getDisplayName());
        account.setPhone(request.getPhone());
        return CustomerProfileResponse.from(account);
    }
}
