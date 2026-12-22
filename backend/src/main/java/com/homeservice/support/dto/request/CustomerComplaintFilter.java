package com.homeservice.support.dto.request;

import com.homeservice.support.enums.ComplaintCategory;
import com.homeservice.support.enums.ComplaintStatus;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Tham số lọc và phân trang danh sách yêu cầu hỗ trợ / khiếu nại của Khách hàng (UC 39).
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CustomerComplaintFilter {

    private ComplaintStatus status;
    private ComplaintCategory category;
    private Long bookingId;

    @Size(max = 200, message = "Từ khóa tìm kiếm tối đa 200 ký tự")
    private String keyword;

    @Builder.Default
    private Integer page = 0;

    @Builder.Default
    private Integer size = 20;
}
