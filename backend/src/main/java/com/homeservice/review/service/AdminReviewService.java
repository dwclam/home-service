package com.homeservice.review.service;

import com.homeservice.account.entity.Account;
import com.homeservice.admin.service.AdminAccountGuard;
import com.homeservice.audit.service.AdminAuditLogService;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.review.dto.response.AdminReviewResponse;
import com.homeservice.review.entity.Review;
import com.homeservice.review.enums.ReviewStatus;
import com.homeservice.review.repository.ReviewRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

// UC52: admin kiểm duyệt đánh giá. Chỉ đổi trạng thái hiển thị, không bao giờ sửa rating/comment của khách.
@Service
@RequiredArgsConstructor
public class AdminReviewService {
    private final ReviewRepository reviews;
    private final AdminAccountGuard adminGuard;
    private final AdminAuditLogService audit;
    private final Clock clock;

    @Transactional(readOnly = true)
    public PageResponse<AdminReviewResponse> list(ReviewStatus status, Integer rating, Long providerId,
                                                  int page, int size) {
        if (page < 0 || size < 1 || size > 50) {
            throw new BusinessException("page phải từ 0 và size từ 1 đến 50.");
        }
        if (rating != null && (rating < 1 || rating > 5)) {
            throw new BusinessException("rating phải từ 1 đến 5.");
        }
        Page<Review> result = reviews.searchForAdmin(status, rating, providerId, PageRequest.of(page, size));
        return new PageResponse<>(
                result.getContent().stream().map(AdminReviewResponse::from).toList(),
                result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public AdminReviewResponse detail(Long id) {
        Review review = reviews.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đánh giá."));
        return AdminReviewResponse.from(review);
    }

    // Ẩn: chỉ đánh giá VISIBLE, lý do bắt buộc (đã kiểm tra ở request)
    @Transactional
    public AdminReviewResponse hide(Long adminId, Long id, String reason) {
        Account admin = adminGuard.requireActiveAdmin(adminId);
        Review review = reviews.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đánh giá."));
        if (review.getStatus() != ReviewStatus.VISIBLE) {
            throw new BusinessException("Chỉ ẩn được đánh giá đang hiển thị.");
        }
        Instant now = clock.instant();
        review.setStatus(ReviewStatus.HIDDEN);
        review.setHiddenByAdmin(admin);
        review.setHiddenAt(now);
        review.setHiddenReason(reason);

        Map<String, Object> changes = new LinkedHashMap<>();
        changes.put("status", Map.of("from", ReviewStatus.VISIBLE.name(), "to", ReviewStatus.HIDDEN.name()));
        audit.record(admin, "REVIEW_HIDE", "REVIEW", String.valueOf(review.getId()), reason, changes, now);
        return AdminReviewResponse.from(reviews.saveAndFlush(review));
    }

    // Hiện lại: chỉ đánh giá HIDDEN; xóa thông tin ẩn (lý do ẩn cũ vẫn lưu trong nhật ký)
    @Transactional
    public AdminReviewResponse unhide(Long adminId, Long id, String reason) {
        Account admin = adminGuard.requireActiveAdmin(adminId);
        Review review = reviews.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đánh giá."));
        if (review.getStatus() != ReviewStatus.HIDDEN) {
            throw new BusinessException("Đánh giá không ở trạng thái bị ẩn.");
        }
        Instant now = clock.instant();
        Map<String, Object> changes = new LinkedHashMap<>();
        changes.put("status", Map.of("from", ReviewStatus.HIDDEN.name(), "to", ReviewStatus.VISIBLE.name()));
        // Lưu lý do ẩn trước đó vào nhật ký để còn truy vết (có thể null nếu dữ liệu nhập bằng SQL)
        if (review.getHiddenReason() != null) {
            changes.put("previousHiddenReason", review.getHiddenReason());
        }

        review.setStatus(ReviewStatus.VISIBLE);
        review.setHiddenByAdmin(null);
        review.setHiddenAt(null);
        review.setHiddenReason(null);

        audit.record(admin, "REVIEW_UNHIDE", "REVIEW", String.valueOf(review.getId()), reason, changes, now);
        return AdminReviewResponse.from(reviews.saveAndFlush(review));
    }
}
