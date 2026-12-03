package com.homeservice.review.dto.request;

import com.homeservice.common.dto.ApiError;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.review.dto.response.ProviderReviewResponse;
import com.homeservice.review.dto.response.ProviderReviewSummaryResponse;
import com.homeservice.review.service.ProviderReviewService;
import com.homeservice.security.CurrentAccount;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.Map;

// UC25: NCC xem đánh giá của mình. URL không chứa id NCC; id lấy từ token đăng nhập.
@RestController
@RequestMapping({"/api/provider/reviews", "/api/v1/provider/reviews"})
@RequiredArgsConstructor
public class ProviderReviewController {
    private final ProviderReviewService reviews;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    // GET /api/provider/reviews?serviceId=&rating=&page=&size=
    @GetMapping
    public PageResponse<ProviderReviewResponse> list(@AuthenticationPrincipal CurrentAccount me,
                                                     @RequestParam(required = false) Long serviceId,
                                                     @RequestParam(required = false) Integer rating,
                                                     @RequestParam(defaultValue = "0") int page,
                                                     @RequestParam(defaultValue = "20") int size) {
        return reviews.list(me.getId(), serviceId, rating, page, size);
    }

    // GET /api/provider/reviews/summary?serviceId=
    @GetMapping("/summary")
    public ProviderReviewSummaryResponse summary(@AuthenticationPrincipal CurrentAccount me,
                                                 @RequestParam(required = false) Long serviceId) {
        return reviews.summary(me.getId(), serviceId);
    }

    // Tham số không phải số: trả VALIDATION_ERROR giống các controller khác
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.",
                Map.of(exception.getName(), "Giá trị không hợp lệ."));
    }
}
