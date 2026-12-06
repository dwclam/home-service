package com.homeservice.review.dto.request;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;

// Body gửi đánh giá: số sao bắt buộc, nội dung tùy chọn.
@Getter
@NoArgsConstructor
public class CreateReviewRequest {
    @NotNull(message = "Số sao là bắt buộc")
    @Min(value = 1, message = "Số sao tối thiểu là 1")
    @Max(value = 5, message = "Số sao tối đa là 5")
    private Integer rating;

    @Size(max = 1000, message = "Nội dung đánh giá tối đa 1000 ký tự")
    private String comment;

    public void setRating(Integer rating) {
        this.rating = rating;
    }

    // Cắt khoảng trắng đầu cuối; rỗng thì thành null (không có nội dung)
    public void setComment(String comment) {
        this.comment = comment == null || comment.isBlank() ? null : comment.strip();
    }
}
