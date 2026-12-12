package com.homeservice.payment.dto.request;

import com.homeservice.payment.enums.RefundFailureCode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class AdminFailRefundRequest {
    @NotNull
    private RefundFailureCode failureCode;

    @NotBlank
    @Size(min = 10, max = 500)
    private String reason;
}
