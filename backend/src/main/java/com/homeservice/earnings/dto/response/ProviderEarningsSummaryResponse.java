package com.homeservice.earnings.dto.response;

import lombok.Builder;
import lombok.Getter;

@Getter
@Builder
public class ProviderEarningsSummaryResponse {
    // Phần NCC được hưởng của các đơn đã chốt đối soát (FINALIZED), theo kỳ lọc
    private long dueVnd;
    // Tiền NCC đã thực nhận: tổng lần chuyển SUCCEEDED, theo kỳ lọc
    private long paidVnd;
    // Đang chuyển: lần chuyển PENDING hoặc UNKNOWN, theo kỳ lọc (chưa tính là đã nhận)
    private long inTransitVnd;
    // Còn phải trả = phải trả − đã nhận, luôn tính toàn thời gian (không theo kỳ lọc); có thể âm để lộ sai lệch
    private long outstandingVnd;
    // Dự kiến: phần NCC của đơn đang thực hiện hoặc đã hoàn thành nhưng chưa chốt, theo giờ hẹn trong kỳ lọc
    private long expectedVnd;
    // Số đơn đang bị giữ xử lý (ON_HOLD), cần kiểm tra
    private long onHoldCount;
}
