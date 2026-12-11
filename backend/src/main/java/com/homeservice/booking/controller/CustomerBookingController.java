package com.homeservice.booking.controller;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.booking.dto.request.CancelBookingRequest;
import com.homeservice.booking.dto.request.CreateBookingRequest;
import com.homeservice.booking.dto.response.BookingDetailResponse;
import com.homeservice.booking.service.BookingService;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.security.CurrentAccount;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping({"/api/v1/customer/bookings", "/api/customer/bookings"})
@RequiredArgsConstructor
public class CustomerBookingController {

    private final BookingService bookingService;
    private final AccountRepository accountRepository;

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public StandardResponse<BookingDetailResponse> createBooking(
            Authentication authentication,
            @Valid @RequestBody CreateBookingRequest request
    ) {
        Long customerId = resolveCustomerId(authentication);
        BookingDetailResponse response = bookingService.createBooking(customerId, request);
        return StandardResponse.success("Đặt lịch thành công", maskForCustomer(response));
    }

    @PostMapping("/{bookingId}/cancel")
    public StandardResponse<BookingDetailResponse> cancelBooking(
            Authentication authentication,
            @PathVariable Long bookingId,
            @Valid @RequestBody CancelBookingRequest request
    ) {
        Long customerId = resolveCustomerId(authentication);
        BookingDetailResponse response = bookingService.cancelBookingByCustomer(customerId, bookingId, request);
        return StandardResponse.success("Hủy đơn đặt lịch thành công", maskForCustomer(response));
    }

    // Match the customer GET response without changing DTOs used by provider/admin flows.
    private BookingDetailResponse maskForCustomer(BookingDetailResponse response) {
        if (response == null) {
            return null;
        }
        response.setClientRequestKey(null);
        response.setPlatformFeePercent(null);
        response.setSettlementStatus(null);
        response.setTerminatedByAccountId(null);
        return response;
    }

    private Long resolveCustomerId(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new AccessDeniedException("Yêu cầu chưa được xác thực");
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof CurrentAccount currentAccount) {
            // Kiểm tra vai trò CUSTOMER từ CurrentAccount
            if (currentAccount.getAccountType() != null
                    && !AccountType.CUSTOMER.name().equalsIgnoreCase(currentAccount.getAccountType())) {
                throw new AccessDeniedException("Tài khoản không có vai trò Khách hàng");
            }
            return currentAccount.getId();
        }
        String identifier = authentication.getName();
        if (identifier == null || identifier.isBlank() || "anonymousUser".equalsIgnoreCase(identifier)) {
            throw new AccessDeniedException("Không xác định được danh tính người dùng");
        }
        return accountRepository.findByEmail(identifier)
                .map(acc -> {
                    if (acc.getAccountType() != AccountType.CUSTOMER) {
                        throw new AccessDeniedException("Tài khoản không có vai trò Khách hàng");
                    }
                    return acc.getId();
                })
                .orElseGet(() -> {
                    try {
                        Long accountId = Long.parseLong(identifier);
                        Account acc = accountRepository.findById(accountId)
                                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản người dùng: " + identifier));
                        if (acc.getAccountType() != AccountType.CUSTOMER) {
                            throw new AccessDeniedException("Tài khoản không có vai trò Khách hàng");
                        }
                        return acc.getId();
                    } catch (NumberFormatException e) {
                        throw new ResourceNotFoundException("Không tìm thấy tài khoản người dùng: " + identifier);
                    }
                });
    }
}
