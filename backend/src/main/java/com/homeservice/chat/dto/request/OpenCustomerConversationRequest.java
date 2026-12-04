package com.homeservice.chat.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Request mở hoặc lấy cuộc hội thoại duy nhất giữa Khách hàng và Nhà cung cấp (UC 13).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class OpenCustomerConversationRequest {

    @NotNull(message = "ID nhà cung cấp không được để trống")
    private Long providerId;

    /**
     * Tùy chọn: nếu mở chat từ trang Chi tiết đơn đặt lịch, hệ thống sẽ xác thực đơn thuộc đúng cặp Khách–NCC.
     */
    private Long bookingId;
}
