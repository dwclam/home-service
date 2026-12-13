package com.homeservice.payment.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
public class AdminConfirmPayoutRequest {
    @NotBlank(message = "Vui lòng nhập mã giao dịch chuyển khoản ngân hàng.")
    @Size(max = 150, message = "Mã giao dịch ngân hàng tối đa 150 ký tự.")
    private String externalTransferReference;

    @Size(max = 1000, message = "Đường dẫn chứng từ tối đa 1000 ký tự.")
    private String receiptUrl;

    @PositiveOrZero(message = "Phí chuyển khoản không được âm.")
    private Long processingFeeVnd;
}
