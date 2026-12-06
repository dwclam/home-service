package com.homeservice.review.controller;

import com.homeservice.common.dto.ApiError;
import com.homeservice.common.dto.StandardResponse;
import com.homeservice.review.dto.request.CreateReviewRequest;
import com.homeservice.review.dto.response.ReviewResponse;
import com.homeservice.review.service.CustomerReviewService;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.Map;

// UC12: đánh giá đơn của khách. Bọc StandardResponse.
@RestController
@RequestMapping({"/api/customer/bookings", "/api/v1/customer/bookings"})
@RequiredArgsConstructor
public class CustomerReviewController {
    private final CustomerReviewService reviews;

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    @PostMapping("/{bookingId}/review")
    @ResponseStatus(HttpStatus.CREATED)
    public StandardResponse<ReviewResponse> create(@AuthenticationPrincipal CurrentAccount me,
                                                   @PathVariable Long bookingId,
                                                   @Valid @RequestBody CreateReviewRequest request) {
        return StandardResponse.success("Đã gửi đánh giá", reviews.create(me.getId(), bookingId, request));
    }

    @GetMapping("/{bookingId}/review")
    public StandardResponse<ReviewResponse> get(@AuthenticationPrincipal CurrentAccount me,
                                                @PathVariable Long bookingId) {
        return StandardResponse.success(reviews.get(me.getId(), bookingId));
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiError invalidParameter(MethodArgumentTypeMismatchException exception) {
        return new ApiError("VALIDATION_ERROR", "Tham số không hợp lệ.",
                Map.of(exception.getName(), "Giá trị không hợp lệ."));
    }
}