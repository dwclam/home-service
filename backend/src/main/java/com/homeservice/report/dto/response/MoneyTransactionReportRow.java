package com.homeservice.report.dto.response;

import lombok.Builder;
import lombok.Getter;

import java.time.Instant;

@Getter
@Builder
public class MoneyTransactionReportRow {
    // PAYMENT (khách trả), REFUND (hoàn khách), PAYOUT (chi NCC)
    private String type;
    private Long id;
    private Long bookingId;
    // PAYMENT: DEPOSIT hoặc BALANCE; REFUND, PAYOUT: trùng với type
    private String detail;
    // Số tiền đã xác minh thành công
    private long amountVnd;
    // Thời điểm giao dịch thành công
    private Instant occurredAt;
    // Mã tham chiếu phía Nestify
    private String reference;
}
