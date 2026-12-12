package com.homeservice.payment.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
public class AdminResolveUnknownPaymentRequest {

    @NotBlank(message = "Lý do đối soát không được để trống.")
    @Size(min = 10, max = 500, message = "Lý do đối soát phải từ 10 đến 500 ký tự.")
    private String reason;
}
