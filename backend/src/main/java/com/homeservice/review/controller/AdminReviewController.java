package com.homeservice.review.controller;

import com.homeservice.common.dto.ApiError;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.review.dto.request.HideReviewRequest;
import com.homeservice.review.dto.request.UnhideReviewRequest;
import com.homeservice.review.dto.response.AdminReviewResponse;
import com.homeservice.review.enums.ReviewStatus;
import com.homeservice.review.service.AdminReviewService;
import com.homeservice.security.CurrentAccount;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.Map;

// UC52: admin kiểm duyệt đánh giá. Bọc StandardResponse.
@RestController
@RequestMapping({"/api/admin/reviews", "/api/v1/admin/reviews"})
@RequiredArgsConstructor
public class AdminReviewController {
    private final AdminReviewService reviews;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    // GET /api/admin/reviews?status=&rating=&providerId=&page=&size=
    @GetMapping
    public StandardResponse<PageResponse<AdminReviewResponse>> list(
            @RequestParam(required = false) ReviewStatus status,
            @RequestParam(required = false) Integer rating,
            @RequestParam(required = false) Long providerId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return StandardResponse.success(reviews.list(status, rating, providerId, page, size));
    }

    @GetMapping("/{id}")
    public StandardResponse<AdminReviewResponse> detail(@PathVariable Long id) {
        return StandardResponse.success(reviews.detail(id));
    }

    // Ẩn: body bắt buộc có reason
    @PostMapping("/{id}/hide")
    public StandardResponse<AdminReviewResponse> hide(@AuthenticationPrincipal CurrentAccount admin,
                                                      @PathVariable Long id,
                                                      @Valid @RequestBody HideReviewRequest request) {
        return StandardResponse.success("Đã ẩn đánh giá", reviews.hide(admin.getId(), id, request.getReason()));
    }

    // Hiện lại: body không bắt buộc
    @PostMapping("/{id}/unhide")
    public StandardResponse<AdminReviewResponse> unhide(@AuthenticationPrincipal CurrentAccount admin,
                                                        @PathVariable Long id,
                                                        @Valid @RequestBody(required = false) UnhideReviewRequest request) {
        return StandardResponse.success("Đã hiện lại đánh giá",
                reviews.unhide(admin.getId(), id, request == null ? null : request.getReason()));
    }

    // status/rating/providerId/id sai kiểu: trả VALIDATION_ERROR giống các controller khác
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.",
                Map.of(exception.getName(), "Giá trị không hợp lệ."));
    }
}