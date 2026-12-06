package com.homeservice.report.dto.response;

import com.homeservice.common.dto.PageResponse;
import lombok.Builder;
import lombok.Getter;

import java.util.Map;

@Getter
@Builder
public class ReportResponse<T> {
    // Các dòng của trang hiện tại
    private PageResponse<T> rows;
    // Tổng của TOÀN BỘ kỳ lọc (không chỉ trang hiện tại)
    private Map<String, Long> totals;
}
