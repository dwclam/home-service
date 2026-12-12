package com.homeservice.payment.enums;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

@Getter
@RequiredArgsConstructor
public enum RefundFailureCode {
    INVALID_BANK_ACCOUNT("Số tài khoản hoặc ngân hàng nhận hoàn không hợp lệ. Vui lòng kiểm tra và cập nhật lại."),
    HOLDER_NAME_MISMATCH("Tên chủ tài khoản không khớp với số tài khoản ngân hàng. Vui lòng kiểm tra và cập nhật lại."),
    BANK_REJECTED("Ngân hàng từ chối giao dịch chuyển hoàn. Vui lòng kiểm tra lại thông tin tài khoản hoặc liên hệ hỗ trợ."),
    CANCELLED_BY_ADMIN("Yêu cầu hoàn tiền đã được tạm hủy để đối soát lại.");

    private final String customerMessage;
}
