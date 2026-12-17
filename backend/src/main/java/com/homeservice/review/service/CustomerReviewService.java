package com.homeservice.review.service;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.notification.enums.NotificationType;
import com.homeservice.notification.service.NotificationService;
import com.homeservice.review.dto.request.CreateReviewRequest;
import com.homeservice.review.dto.response.ReviewResponse;
import com.homeservice.review.entity.Review;
import com.homeservice.review.enums.ReviewStatus;
import com.homeservice.review.repository.ReviewRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// UC12: khách đánh giá đơn đã hoàn thành của chính mình. Mỗi đơn một đánh giá, không sửa/xóa.
@Service
@RequiredArgsConstructor
public class CustomerReviewService {
    private final ReviewRepository reviews;
    private final BookingRepository bookings;   // của Thuỷ, chỉ gọi hàm có sẵn
    private final AccountRepository accounts;
    private NotificationService notificationService;

    @Autowired(required = false)
    public void setNotificationService(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @Transactional
    public ReviewResponse create(Long customerId, Long bookingId, CreateReviewRequest request) {
        Account customer = accounts.findById(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản."));
        if (customer.getStatus() != AccountStatus.ACTIVE) {
            throw new BusinessException("Tài khoản không ở trạng thái hoạt động nên không thể gửi đánh giá.");
        }
        // Khóa dòng đơn để hai request cùng lúc không tạo hai đánh giá
        Booking booking = bookings.findByIdForUpdate(bookingId)
                .filter(b -> b.getCustomer() != null && b.getCustomer().getId().equals(customerId))
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt lịch."));
        if (booking.getStatus() != BookingStatus.COMPLETED) {
            throw new BusinessException("Chỉ được đánh giá đơn đã hoàn thành.");
        }
        if (reviews.existsByBookingId(bookingId)) {
            throw new BusinessException("Đơn này đã được đánh giá.");
        }
        Review review = new Review();
        review.setBooking(booking);
        review.setRating(request.getRating());
        review.setComment(request.getComment());
        review.setStatus(ReviewStatus.VISIBLE);
        Review saved = reviews.save(review);

        if (notificationService != null && booking.getProvider() != null) {
            String commentPreview = request.getComment() != null && !request.getComment().trim().isEmpty()
                    ? ": \"" + request.getComment().trim() + "\""
                    : ".";
            notificationService.notifyUser(
                    booking.getProvider().getAccountId(),
                    NotificationType.REVIEW_RECEIVED,
                    "Bạn nhận được đánh giá " + request.getRating() + "★ mới",
                    customer.getDisplayName() + " vừa đánh giá đơn " + booking.getBookingCode()
                            + " (" + booking.getServiceTitleSnapshot() + ")" + commentPreview,
                    "/provider/reviews",
                    "REVIEW",
                    saved.getId()
            );
        }

        return ReviewResponse.from(saved);
    }

    // Xem đánh giá của mình cho một đơn; đơn người khác hoặc chưa đánh giá đều 404
    @Transactional(readOnly = true)
    public ReviewResponse get(Long customerId, Long bookingId) {
        bookings.findById(bookingId)
                .filter(b -> b.getCustomer() != null && b.getCustomer().getId().equals(customerId))
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt lịch."));
        Review review = reviews.findByBookingId(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Đơn này chưa có đánh giá."));
        return ReviewResponse.from(review);
    }
}
