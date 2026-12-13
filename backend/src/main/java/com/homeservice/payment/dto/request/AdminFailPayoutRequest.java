package com.homeservice.payment.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
public class AdminFailPayoutRequest {
    @NotBlank(message = "Vui lòng nhập lý do đánh dấu thất bại.")
    @Size(min = 5, max = 500, message = "Lý do thất bại phải từ 5 đến 500 ký tự.")
    private String reason;
}
