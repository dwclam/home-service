package com.homeservice.admin.dto.response;

import lombok.Builder;
import lombok.Getter;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;

@Getter
@Builder
public class AdminDashboardResponse {
    private Instant generatedAt;
    // Kỳ lọc (ngày Việt Nam); null nghĩa là không giới hạn
    private LocalDate from;
    private LocalDate to;

    // ---- Theo kỳ lọc ----
    // Số đơn tạo trong kỳ theo từng trạng thái (luôn đủ 8 trạng thái)
    private Map<String, Long> bookingsByStatus;
    // Tổng giá trị snapshot của đơn COMPLETED trong kỳ (không có nghĩa đã thu tiền)
    private long completedValueVnd;
    // Tiền khách thực trả (kể cả khoản thu ngoài nghĩa vụ đang chờ hoàn)
    private long collectedVnd;
    // Tiền đã hoàn thực sự thành công (không cộng yêu cầu còn chờ)
    private long refundedVnd;
    // Hoa hồng Nestify trên đối soát đã chốt, chưa trừ phí cổng/ngân hàng
    private long platformFeeVnd;
    // Phần NCC được hưởng theo đối soát đã chốt
    private long providerDueVnd;
    // NCC thực nhận: tổng lần chuyển thành công
    private long providerPaidVnd;

    // ---- Tại thời điểm hiện tại (không theo kỳ lọc) ----
    // Khách còn phải trả 70% của đơn COMPLETED: trong hạn / quá hạn
    private long customerOwedInTermVnd;
    private long customerOwedOverdueVnd;
    // Nestify còn phải trả NCC = tổng đã chốt − tổng thực nhận (có thể âm để lộ sai lệch)
    private long providerOutstandingVnd;
    // Trong đó đang chuyển (lần chuyển PENDING hoặc UNKNOWN)
    private long providerInTransitVnd;
    // Phần chưa lập lệnh chuyển = còn phải trả − đang chuyển
    private long providerNotYetRequestedVnd;
    // Đơn ON_HOLD + khoản thu cần đối soát theo UC46 + khoản hoàn và chi trả UNKNOWN
    private long needsReviewCount;
}
