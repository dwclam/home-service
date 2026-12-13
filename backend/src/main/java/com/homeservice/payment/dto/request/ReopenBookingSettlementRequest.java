package com.homeservice.payment.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
public class ReopenBookingSettlementRequest {
    @NotBlank(message = "Vui lòng nhập lý do thu hồi chốt đối soát.")
    @Size(min = 5, max = 500, message = "Lý do thu hồi chốt đối soát phải từ 5 đến 500 ký tự.")
    private String reason;
}
