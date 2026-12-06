package com.homeservice.report.service;

import com.homeservice.admin.service.AdminAccountGuard;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.enums.SettlementStatus;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.report.dto.response.CompletedBookingReportRow;
import com.homeservice.report.dto.response.MoneyTransactionReportRow;
import com.homeservice.report.dto.response.ReportResponse;
import com.homeservice.report.repository.ReportRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

// UC34: báo cáo cho admin (xem và xuất CSV). Chỉ đọc.
// Báo cáo tiền dùng thời điểm giao dịch thành công; báo cáo hoàn thành dùng completed_at (đặc tả mục 4.10).
@Service
@RequiredArgsConstructor
public class ReportService {
    private static final ZoneId VN = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final Instant MIN = Instant.parse("1970-01-01T00:00:00Z");
    private static final Instant MAX = Instant.parse("2999-12-31T00:00:00Z");
    private static final int MAX_EXPORT = 10_000;
    private static final Set<String> MONEY_TYPES = Set.of("PAYMENT", "REFUND", "PAYOUT");
    private static final DateTimeFormatter TS = DateTimeFormatter.ISO_OFFSET_DATE_TIME.withZone(VN);

    private final ReportRepository reports;
    private final AdminAccountGuard adminGuard;

    // ===================== Đơn hoàn thành =====================

    @Transactional(readOnly = true)
    public ReportResponse<CompletedBookingReportRow> completedBookings(Long adminId, LocalDate from, LocalDate to,
                                                                       SettlementStatus status, Long providerId,
                                                                       int page, int size) {
        adminGuard.requireActiveAdmin(adminId);
        checkPage(page, size);
        Instant start = start(from, to);
        Instant end = end(to);
        Page<Booking> result = reports.searchCompleted(start, end, status, providerId, PageRequest.of(page, size));

        Object[] t = reports.totalsCompleted(start, end, status, providerId).get(0);
        Map<String, Long> totals = new LinkedHashMap<>();
        totals.put("count", num(t[0]));
        totals.put("totalAmountVnd", num(t[1]));
        totals.put("platformFeeVnd", num(t[2]));
        totals.put("providerDueVnd", num(t[3]));

        return ReportResponse.<CompletedBookingReportRow>builder()
                .rows(new PageResponse<>(result.getContent().stream().map(this::toRow).toList(),
                        result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages()))
                .totals(totals)
                .build();
    }

    @Transactional(readOnly = true)
    public byte[] exportCompletedBookings(Long adminId, LocalDate from, LocalDate to,
                                          SettlementStatus status, Long providerId) {
        adminGuard.requireActiveAdmin(adminId);
        Page<Booking> result = reports.searchCompleted(start(from, to), end(to), status, providerId,
                PageRequest.of(0, MAX_EXPORT));
        checkExportSize(result.getTotalElements());

        StringBuilder sb = new StringBuilder("\uFEFF");   // BOM để Excel đọc đúng tiếng Việt
        sb.append("Mã đơn,Hoàn thành lúc,Mã NCC,Tên NCC,Dịch vụ,Giá trị đơn (VND),")
                .append("Hoa hồng Nestify (VND),Phần NCC (VND),Trạng thái đối soát\r\n");
        for (Booking b : result.getContent()) {
            CompletedBookingReportRow r = toRow(b);
            sb.append(text(r.getBookingCode())).append(',')
                    .append(time(r.getCompletedAt())).append(',')
                    .append(r.getProviderId()).append(',')
                    .append(text(r.getProviderName())).append(',')
                    .append(text(r.getServiceTitle())).append(',')
                    .append(number(r.getTotalAmountVnd())).append(',')
                    .append(number(r.getPlatformFeeVnd())).append(',')
                    .append(number(r.getProviderDueVnd())).append(',')
                    .append(r.getSettlementStatus()).append("\r\n");
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private CompletedBookingReportRow toRow(Booking b) {
        return CompletedBookingReportRow.builder()
                .bookingId(b.getId())
                .bookingCode(b.getBookingCode())
                .completedAt(b.getCompletedAt())
                .providerId(b.getProvider().getAccountId())
                .providerName(b.getProvider().getAccount().getDisplayName())
                .serviceTitle(b.getServiceTitleSnapshot())
                .totalAmountVnd(b.getTotalAmountVnd())
                .platformFeeVnd(b.getPlatformFeeVnd())
                .providerDueVnd(b.getProviderDueVnd())
                .settlementStatus(b.getSettlementStatus())
                .build();
    }

    // ===================== Giao dịch tiền =====================

    @Transactional(readOnly = true)
    public ReportResponse<MoneyTransactionReportRow> moneyTransactions(Long adminId, LocalDate from, LocalDate to,
                                                                       String type, int page, int size) {
        adminGuard.requireActiveAdmin(adminId);
        checkPage(page, size);
        String t = checkType(type);
        Instant start = start(from, to);
        Instant end = end(to);

        long total = num(reports.countMoney(start, end, t));
        List<MoneyTransactionReportRow> items = reports
                .searchMoney(start, end, t, size, (long) page * size)
                .stream().map(this::toMoneyRow).toList();
        int totalPages = (int) ((total + size - 1) / size);

        return ReportResponse.<MoneyTransactionReportRow>builder()
                .rows(new PageResponse<>(items, page, size, total, totalPages))
                .totals(moneyTotals(start, end, t))
                .build();
    }

    @Transactional(readOnly = true)
    public byte[] exportMoneyTransactions(Long adminId, LocalDate from, LocalDate to, String type) {
        adminGuard.requireActiveAdmin(adminId);
        String t = checkType(type);
        Instant start = start(from, to);
        Instant end = end(to);
        checkExportSize(num(reports.countMoney(start, end, t)));

        StringBuilder sb = new StringBuilder("\uFEFF");
        sb.append("Loại,Chi tiết,Mã giao dịch,Mã đơn,Số tiền (VND),Thời điểm,Mã tham chiếu\r\n");
        for (Object[] row : reports.searchMoney(start, end, t, MAX_EXPORT, 0L)) {
            MoneyTransactionReportRow r = toMoneyRow(row);
            sb.append(r.getType()).append(',')
                    .append(text(r.getDetail())).append(',')
                    .append(r.getId()).append(',')
                    .append(number(r.getBookingId())).append(',')
                    .append(r.getAmountVnd()).append(',')
                    .append(time(r.getOccurredAt())).append(',')
                    .append(text(r.getReference())).append("\r\n");
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private Map<String, Long> moneyTotals(Instant start, Instant end, String type) {
        Map<String, Long> totals = new LinkedHashMap<>();
        totals.put("count", 0L);
        totals.put("collectedVnd", 0L);   // khách thực trả
        totals.put("refundedVnd", 0L);    // đã hoàn
        totals.put("paidVnd", 0L);        // NCC thực nhận
        for (Object[] row : reports.totalsMoney(start, end, type)) {
            String kind = String.valueOf(row[0]);
            totals.merge("count", num(row[1]), Long::sum);
            switch (kind) {
                case "PAYMENT" -> totals.put("collectedVnd", num(row[2]));
                case "REFUND" -> totals.put("refundedVnd", num(row[2]));
                case "PAYOUT" -> totals.put("paidVnd", num(row[2]));
                default -> { }
            }
        }
        return totals;
    }

    private MoneyTransactionReportRow toMoneyRow(Object[] r) {
        return MoneyTransactionReportRow.builder()
                .type(String.valueOf(r[0]))
                .id(num(r[1]))
                .bookingId(r[2] == null ? null : num(r[2]))
                .detail(String.valueOf(r[3]))
                .amountVnd(r[4] == null ? 0L : num(r[4]))
                .occurredAt(toInstant(r[5]))
                .reference(r[6] == null ? null : String.valueOf(r[6]))
                .build();
    }

    // ===================== Tiện ích =====================

    private void checkPage(int page, int size) {
        if (page < 0 || size < 1 || size > 50) {
            throw new BusinessException("page phải từ 0 và size từ 1 đến 50.");
        }
    }

    private String checkType(String type) {
        if (type == null || type.isBlank()) {
            return null;
        }
        String t = type.trim().toUpperCase();
        if (!MONEY_TYPES.contains(t)) {
            throw new BusinessException("type phải là PAYMENT, REFUND hoặc PAYOUT.");
        }
        return t;
    }

    private void checkExportSize(long total) {
        if (total > MAX_EXPORT) {
            throw new BusinessException("Báo cáo có " + total + " dòng, vượt giới hạn " + MAX_EXPORT
                    + " dòng một lần xuất. Vui lòng thu hẹp kỳ lọc.");
        }
    }

    // Ngày Việt Nam [from, to] -> khoảng [startOfDay(from), startOfDay(to + 1))
    private Instant start(LocalDate from, LocalDate to) {
        if (from != null && to != null && from.isAfter(to)) {
            throw new BusinessException("from không được sau to.");
        }
        return from == null ? MIN : from.atStartOfDay(VN).toInstant();
    }

    private Instant end(LocalDate to) {
        return to == null ? MAX : to.plusDays(1).atStartOfDay(VN).toInstant();
    }

    private long num(Object value) {
        return value == null ? 0L : ((Number) value).longValue();
    }

    // Kiểu thời gian của native query phụ thuộc cấu hình, nên xử lý các kiểu thường gặp
    private Instant toInstant(Object v) {
        if (v == null) return null;
        if (v instanceof Instant i) return i;
        if (v instanceof OffsetDateTime o) return o.toInstant();
        if (v instanceof ZonedDateTime z) return z.toInstant();
        if (v instanceof java.sql.Timestamp t) return t.toInstant();
        throw new IllegalStateException("Kiểu thời gian không hỗ trợ: " + v.getClass().getName());
    }

    // ---- CSV ----

    private String time(Instant value) {
        return value == null ? "" : TS.format(value);
    }

    private String number(Long value) {
        return value == null ? "" : String.valueOf(value);
    }

    // Ô văn bản: chặn công thức (=, +, -, @) khi mở bằng Excel và bọc nháy kép khi có dấu phẩy, nháy, xuống dòng
    private String text(String value) {
        if (value == null) return "";
        String v = value;
        if (!v.isEmpty() && "=+-@\t\r".indexOf(v.charAt(0)) >= 0) {
            v = "'" + v;
        }
        if (v.contains(",") || v.contains("\"") || v.contains("\n") || v.contains("\r")) {
            v = "\"" + v.replace("\"", "\"\"") + "\"";
        }
        return v;
    }
}
