package com.homeservice.payment.dto.request;

import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
public class FinalizeBookingSettlementRequest {
    @Size(max = 500, message = "Ghi chú đối soát tối đa 500 ký tự.")
    private String note;
}
