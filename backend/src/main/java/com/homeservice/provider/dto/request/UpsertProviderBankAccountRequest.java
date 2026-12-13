package com.homeservice.provider.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
public class UpsertProviderBankAccountRequest {
    @NotBlank(message = "Vui lòng nhập mã hoặc tên ngân hàng.")
    @Size(max = 50, message = "Mã hoặc tên ngân hàng tối đa 50 ký tự.")
    private String bankCode;

    @NotBlank(message = "Vui lòng nhập số tài khoản.")
    @Size(max = 40, message = "Số tài khoản không hợp lệ.")
    private String accountNumber;

    @NotBlank(message = "Vui lòng nhập tên chủ tài khoản.")
    @Size(max = 200, message = "Tên chủ tài khoản tối đa 200 ký tự.")
    private String accountHolderName;
}
