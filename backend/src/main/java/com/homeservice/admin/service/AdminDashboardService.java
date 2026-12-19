package com.homeservice.admin.service;

import com.homeservice.admin.dto.response.AdminDashboardResponse;
import com.homeservice.admin.repository.AdminDashboardRepository;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.repository.specification.PaymentTransactionSpecification;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.Map;

// UC32: dashboard admin (chỉ đọc). Chỉ số tiền theo định nghĩa mục 4.10 của đặc tả; Lâm duyệt công thức.
@Service
@RequiredArgsConstructor
public class AdminDashboardService {
    private static final ZoneId VN = ZoneId.of("Asia/Ho_Chi_Minh");
    // Mốc rất xa khi không lọc theo ngày, để câu query luôn có đủ tham số
    private static final Instant MIN = Instant.parse("1970-01-01T00:00:00Z");
    private static final Instant MAX = Instant.parse("2999-12-31T00:00:00Z");

    private final AdminDashboardRepository dashboard;
    private final PaymentTransactionRepository payments;
    private final AdminAccountGuard adminGuard;
    private final Clock clock;

    @Transactional(readOnly = true)
    public AdminDashboardResponse get(Long adminId, LocalDate from, LocalDate to) {
        adminGuard.requireActiveAdmin(adminId);
        if (from != null && to != null && from.isAfter(to)) {
            throw new BusinessException("from không được sau to.");
        }
        Instant start = from == null ? MIN : from.atStartOfDay(VN).toInstant();
        Instant end = to == null ? MAX : to.plusDays(1).atStartOfDay(VN).toInstant();
        Instant now = clock.instant();

        // Luôn đủ 8 trạng thái, trạng thái không có đơn thì bằng 0
        Map<String, Long> byStatus = new LinkedHashMap<>();
        for (BookingStatus s : BookingStatus.values()) {
            byStatus.put(s.name(), 0L);
        }
        for (Object[] row : dashboard.countBookingsByStatus(start, end)) {
            byStatus.put(String.valueOf(row[0]), ((Number) row[1]).longValue());
        }

        // Còn phải trả NCC tính toàn thời gian: tổng đã chốt − tổng thực nhận
        long dueAll = nz(dashboard.sumProviderDue(MIN, MAX));
        long paidAll = nz(dashboard.sumProviderPaid(MIN, MAX));
        long outstanding = dueAll - paidAll;
        long inTransit = nz(dashboard.sumProviderInTransit());

        long needsReview = nz(dashboard.countOnHoldBookings())
                + payments.count(PaymentTransactionSpecification.needsAttention())
                + nz(dashboard.countUnknownRefunds())
                + nz(dashboard.countUnknownPayouts());

        return AdminDashboardResponse.builder()
                .generatedAt(now)
                .from(from)
                .to(to)
                .bookingsByStatus(byStatus)
                .completedValueVnd(nz(dashboard.sumCompletedValue(start, end)))
                .collectedVnd(nz(dashboard.sumCollected(start, end)))
                .refundedVnd(nz(dashboard.sumRefunded(start, end)))
                .platformFeeVnd(nz(dashboard.sumPlatformFee(start, end)))
                .providerDueVnd(nz(dashboard.sumProviderDue(start, end)))
                .providerPaidVnd(nz(dashboard.sumProviderPaid(start, end)))
                .customerOwedInTermVnd(nz(dashboard.sumCustomerOwedInTerm(now)))
                .customerOwedOverdueVnd(nz(dashboard.sumCustomerOwedOverdue(now)))
                .providerOutstandingVnd(outstanding)
                .providerInTransitVnd(inTransit)
                .providerNotYetRequestedVnd(outstanding - inTransit)
                .needsReviewCount(needsReview)
                .build();
    }

    private long nz(Long value) {
        return value == null ? 0L : value;
    }
}
