package com.homeservice.earnings.service;

import com.homeservice.booking.entity.Booking;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.earnings.dto.response.ProviderEarningBookingResponse;
import com.homeservice.earnings.dto.response.ProviderEarningsSummaryResponse;
import com.homeservice.earnings.repository.ProviderEarningsRepository;
import com.homeservice.payment.enums.PayoutStatus;
import com.homeservice.provider.service.ProviderAccountGuard;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

// UC23: NCC xem thu nhập của mình (chỉ đọc). Không suy "đã nhận" từ số yêu cầu chi đang chờ hoặc thất bại.
@Service
@RequiredArgsConstructor
public class ProviderEarningsService {
    private static final ZoneId VN = ZoneId.of("Asia/Ho_Chi_Minh");
    // Mốc rất xa khi không lọc theo ngày, để câu query luôn có đủ tham số
    private static final Instant MIN = Instant.parse("1970-01-01T00:00:00Z");
    private static final Instant MAX = Instant.parse("2999-12-31T00:00:00Z");

    private final ProviderEarningsRepository earnings;
    private final ProviderAccountGuard providerGuard;

    @Transactional(readOnly = true)
    public ProviderEarningsSummaryResponse summary(Long providerId, LocalDate from, LocalDate to) {
        providerGuard.requireActive(providerId);
        Instant start = startOf(from, to);
        Instant end = endOf(to);

        long due = nz(earnings.sumDue(providerId, start, end));
        long paid = nz(earnings.sumPaid(providerId, start, end));
        long inTransit = nz(earnings.sumInTransit(providerId, start, end));
        long expected = nz(earnings.sumExpected(providerId, start, end));
        // Còn phải trả luôn tính toàn thời gian để không bị lệch khi lọc theo kỳ
        long outstanding = nz(earnings.sumDue(providerId, MIN, MAX)) - nz(earnings.sumPaid(providerId, MIN, MAX));

        return ProviderEarningsSummaryResponse.builder()
                .dueVnd(due)
                .paidVnd(paid)
                .inTransitVnd(inTransit)
                .outstandingVnd(outstanding)
                .expectedVnd(expected)
                .onHoldCount(nz(earnings.countOnHold(providerId)))
                .build();
    }

    @Transactional(readOnly = true)
    public PageResponse<ProviderEarningBookingResponse> bookings(Long providerId, LocalDate from, LocalDate to,
                                                                 int page, int size) {
        providerGuard.requireActive(providerId);
        if (page < 0 || size < 1 || size > 50) {
            throw new BusinessException("page phải từ 0 và size từ 1 đến 50.");
        }
        Page<Booking> result = earnings.findFinalizedByProvider(
                providerId, startOf(from, to), endOf(to), PageRequest.of(page, size));

        // Tổng đã nhận và đang chuyển của từng đơn trong trang
        Map<Long, long[]> payouts = new HashMap<>();   // [đã nhận, đang chuyển]
        List<Long> ids = result.getContent().stream().map(Booking::getId).toList();
        if (!ids.isEmpty()) {
            for (Object[] row : earnings.sumPayoutsByBooking(ids)) {
                Long bookingId = ((Number) row[0]).longValue();
                PayoutStatus status = (PayoutStatus) row[1];
                long amount = ((Number) row[2]).longValue();
                long settled = ((Number) row[3]).longValue();
                long[] sums = payouts.computeIfAbsent(bookingId, k -> new long[2]);
                if (status == PayoutStatus.SUCCEEDED) {
                    sums[0] += settled;
                } else {
                    sums[1] += amount;
                }
            }
        }

        List<ProviderEarningBookingResponse> items = result.getContent().stream().map(b -> {
            long[] sums = payouts.getOrDefault(b.getId(), new long[2]);
            long due = nz(b.getProviderDueVnd());
            return ProviderEarningBookingResponse.builder()
                    .bookingId(b.getId())
                    .bookingCode(b.getBookingCode())
                    .serviceTitle(b.getServiceTitleSnapshot())
                    .settledAt(b.getSettledAt())
                    .grossCollectedVnd(nz(b.getGrossCollectedVnd()))
                    .refundedVnd(nz(b.getRefundedVnd()))
                    .netRetainedVnd(nz(b.getNetRetainedVnd()))
                    .platformFeeVnd(nz(b.getPlatformFeeVnd()))
                    .providerDueVnd(due)
                    .paidVnd(sums[0])
                    .inTransitVnd(sums[1])
                    .outstandingVnd(due - sums[0])
                    .build();
        }).toList();

        return new PageResponse<>(items, result.getNumber(), result.getSize(),
                result.getTotalElements(), result.getTotalPages());
    }

    // Ngày Việt Nam [from, to] -> khoảng [startOfDay(from), startOfDay(to + 1))
    private Instant startOf(LocalDate from, LocalDate to) {
        if (from != null && to != null && from.isAfter(to)) {
            throw new BusinessException("from không được sau to.");
        }
        return from == null ? MIN : from.atStartOfDay(VN).toInstant();
    }

    private Instant endOf(LocalDate to) {
        return to == null ? MAX : to.plusDays(1).atStartOfDay(VN).toInstant();
    }

    private long nz(Long value) {
        return value == null ? 0L : value;
    }
}