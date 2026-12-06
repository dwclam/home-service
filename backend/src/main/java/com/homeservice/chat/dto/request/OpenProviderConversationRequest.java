package com.homeservice.chat.dto.request;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Request mở hoặc lấy cuộc hội thoại duy nhất giữa Nhà cung cấp và Khách hàng (UC 24 — API #7).
 * Bắt buộc truyền ít nhất 1 trong 2 trường: customerId (mở trực tiếp không cần đơn) hoặc bookingId (tự suy ra khách từ đơn).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class OpenProviderConversationRequest {

    /**
     * ID tài khoản Khách hàng muốn trò chuyện (có thể không truyền nếu đã truyền bookingId).
     */
    private Long customerId;

    /**
     * Tùy chọn: ID đơn đặt lịch thuộc chính Nhà cung cấp này.
     * Nếu truyền kèm cả customerId thì đơn phải thuộc đúng customerId đó.
     */
    private Long bookingId;
}
