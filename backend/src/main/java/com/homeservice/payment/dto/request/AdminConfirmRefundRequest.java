package com.homeservice.payment.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class AdminConfirmRefundRequest {
    @NotBlank
    @Size(min = 3, max = 150)
    private String externalRefundId;

    @PositiveOrZero
    private Long processingFeeVnd;

    @Size(max = 500)
    private String note;
}
