package com.homeservice.service.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/**
 * Đánh giá công khai của khách hàng cho một gói dịch vụ (chỉ trả dữ liệu an toàn, không lộ SĐT/email/địa chỉ).
 */
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PublicServiceReviewResponse {

    private Long id;
    private Integer rating;
    private String comment;
    private String customerName;
    private Instant createdAt;
}
