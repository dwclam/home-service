package com.homeservice.report.controller;

import com.homeservice.booking.enums.SettlementStatus;
import com.homeservice.common.dto.ApiError;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.report.dto.response.CompletedBookingReportRow;
import com.homeservice.report.dto.response.MoneyTransactionReportRow;
import com.homeservice.report.dto.response.ReportResponse;
import com.homeservice.report.service.ReportService;
import com.homeservice.security.CurrentAccount;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.time.LocalDate;
import java.util.Map;

// UC34: báo cáo cho admin. Xem trên màn hình bọc StandardResponse; xuất file trả CSV.
@RestController
@RequestMapping({"/api/admin/reports", "/api/v1/admin/reports"})
@RequiredArgsConstructor
public class AdminReportController {
    private final ReportService reports;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    // GET /api/admin/reports/completed-bookings?from=&to=&settlementStatus=&providerId=&page=&size=
    @GetMapping("/completed-bookings")
    public StandardResponse<ReportResponse<CompletedBookingReportRow>> completedBookings(
            @AuthenticationPrincipal CurrentAccount admin,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) SettlementStatus settlementStatus,
            @RequestParam(required = false) Long providerId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return StandardResponse.success(
                reports.completedBookings(admin.getId(), from, to, settlementStatus, providerId, page, size));
    }

    // Xuất CSV cả kỳ lọc (tối đa 10.000 dòng)
    @GetMapping("/completed-bookings/export")
    public ResponseEntity<byte[]> exportCompletedBookings(
            @AuthenticationPrincipal CurrentAccount admin,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) SettlementStatus settlementStatus,
            @RequestParam(required = false) Long providerId) {
        byte[] csv = reports.exportCompletedBookings(admin.getId(), from, to, settlementStatus, providerId);
        return csv("completed-bookings", from, to, csv);
    }

    // GET /api/admin/reports/money-transactions?from=&to=&type=PAYMENT|REFUND|PAYOUT&page=&size=
    @GetMapping("/money-transactions")
    public StandardResponse<ReportResponse<MoneyTransactionReportRow>> moneyTransactions(
            @AuthenticationPrincipal CurrentAccount admin,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) String type,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return StandardResponse.success(reports.moneyTransactions(admin.getId(), from, to, type, page, size));
    }

    @GetMapping("/money-transactions/export")
    public ResponseEntity<byte[]> exportMoneyTransactions(
            @AuthenticationPrincipal CurrentAccount admin,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) String type) {
        byte[] csv = reports.exportMoneyTransactions(admin.getId(), from, to, type);
        return csv("money-transactions", from, to, csv);
    }

    // Tên file chỉ gồm chữ không dấu và ngày nên không lo ký tự lạ trong header
    private ResponseEntity<byte[]> csv(String name, LocalDate from, LocalDate to, byte[] body) {
        String file = name + "_" + (from == null ? "all" : from) + "_" + (to == null ? "all" : to) + ".csv";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, "text/csv; charset=UTF-8")
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + file + "\"")
                .body(body);
    }

    // Tham số sai kiểu (ngày, settlementStatus, providerId): trả VALIDATION_ERROR giống các controller khác
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.",
                Map.of(exception.getName(), "Giá trị không hợp lệ."));
    }
}
