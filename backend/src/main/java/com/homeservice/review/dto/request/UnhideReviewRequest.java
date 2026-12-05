package com.homeservice.review.dto.request;

import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;

// Body khi admin hiện lại đánh giá: lý do không bắt buộc.
@Getter
@NoArgsConstructor
public class UnhideReviewRequest {
    @Size(max = 500, message = "Lý do tối đa 500 ký tự")
    private String reason;

    // Rỗng hoặc chỉ khoảng trắng thì thành null
    public void setReason(String reason) {
        this.reason = reason == null || reason.isBlank() ? null : reason.strip();
    }
}
