package com.homeservice.review.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;

// Body khi admin ẩn đánh giá: lý do bắt buộc, tối đa 500 ký tự.
@Getter
@NoArgsConstructor
public class HideReviewRequest {
    @NotBlank(message = "Lý do ẩn là bắt buộc")
    @Size(max = 500, message = "Lý do tối đa 500 ký tự")
    private String reason;

    // Cắt khoảng trắng đầu cuối
    public void setReason(String reason) {
        this.reason = reason == null ? null : reason.strip();
    }
}
