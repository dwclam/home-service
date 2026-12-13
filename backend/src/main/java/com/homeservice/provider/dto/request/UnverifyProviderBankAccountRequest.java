package com.homeservice.provider.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
public class UnverifyProviderBankAccountRequest {
    @NotBlank(message = "Vui lòng nhập lý do gỡ xác minh.")
    @Size(min = 5, max = 500, message = "Lý do gỡ xác minh phải từ 5 đến 500 ký tự.")
    private String reason;
}
