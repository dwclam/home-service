package com.homeservice.payment.dto.request;

import com.fasterxml.jackson.annotation.JsonAnySetter;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class AdminCreateRefundRequest {
    @Size(max = 500)
    private String note;

    @JsonAnySetter
    public void rejectUnknownProperty(String name, Object value) {
        throw new IllegalArgumentException("Khi tạo lệnh hoàn, chỉ được gửi ghi chú.");
    }
}
