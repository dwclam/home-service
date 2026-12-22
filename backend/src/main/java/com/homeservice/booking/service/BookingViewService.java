package com.homeservice.booking.service;

import com.homeservice.booking.dto.request.BookingAgendaRequest;
import com.homeservice.booking.dto.request.BookingListRequest;
import com.homeservice.booking.dto.response.BookingAgendaResponse;
import com.homeservice.booking.dto.response.BookingPaymentSummaryResponse;
import com.homeservice.booking.dto.response.BookingResponse;
import com.homeservice.booking.dto.response.BookingViewDetailResponse;
import com.homeservice.booking.dto.response.ProviderBookingListItemResponse;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.entity.BookingStatusHistory;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.mapper.BookingMapper;
import com.homeservice.booking.mapper.BookingViewMapper;
import com.homeservice.booking.repository.BookingStatusHistoryRepository;
import com.homeservice.booking.repository.BookingViewRepository;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.provider.service.ProviderAccountGuard;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.EnumSet;
import java.util.List;

// UC10 (khách xem đơn của mình) và UC40 (NCC xem đơn được giao). Chỉ đọc, không sửa đơn
@Service
@RequiredArgsConstructor
public class BookingViewService {

    private final BookingViewRepository bookingViewRepository;
    private final BookingStatusHistoryRepository historyRepository;
    private final PaymentTransactionRepository paymentTransactionRepository;
    private final BookingMapper bookingMapper;
    private final BookingViewMapper bookingViewMapper;
    private final ProviderAccountGuard providerAccountGuard;

    // ===== UC10: khách =====

    @Transactional(readOnly = true)
    public BookingAgendaResponse customerAgenda(Long customerId, BookingAgendaRequest req, Instant now) {
        var statuses = switch (req.getView()) {
            case UPCOMING -> EnumSet.of(BookingStatus.PENDING_PROVIDER, BookingStatus.PENDING_DEPOSIT, BookingStatus.CONFIRMED);
            case ENDED -> EnumSet.of(BookingStatus.COMPLETED, BookingStatus.CANCELLED, BookingStatus.REJECTED, BookingStatus.EXPIRED);
            default -> EnumSet.allOf(BookingStatus.class);
        };
        if (req.getStatus() != null) {
            statuses.retainAll(EnumSet.of(req.getStatus()));
        }
        var pageable = PageRequest.of(req.getPage(), req.getSize());
        var page = statuses.isEmpty() ? Page.<Booking>empty(pageable) : bookingViewRepository.findCustomerAgenda(
                customerId, statuses, statuses.contains(BookingStatus.EXPIRED), req.getKeyword().strip(),
                req.getView() == BookingAgendaRequest.View.DUE,
                req.getView() == BookingAgendaRequest.View.UPCOMING, now, pageable);
        // Cảnh báo phải còn hiển thị ngay cả khi đơn quá hạn nằm ngoài trang hoặc bộ lọc.
        return new BookingAgendaResponse(toPageResponse(page.map(bookingMapper::toSummaryResponse)),
                bookingViewRepository.findCustomerPaymentsDue(customerId, now), now);
    }

    // Danh sách đơn của khách, dùng BookingResponse của Thuỷ
    @Transactional(readOnly = true)
    public PageResponse<BookingResponse> listForCustomer(Long customerId, BookingListRequest req) {
        boolean hasRange = hasDateRange(req);
        Pageable pageable = toPageable(req, hasRange);
        Page<Booking> page;
        if (hasRange) {
            page = (req.getStatus() == null)
                    ? bookingViewRepository.findCustomerBookingsInRange(customerId, req.getFrom(), req.getTo(), pageable)
                    : bookingViewRepository.findCustomerBookingsInRangeAndStatus(customerId, req.getStatus(), req.getFrom(), req.getTo(), pageable);
        } else {
            page = (req.getStatus() == null)
                    ? bookingViewRepository.findByCustomerId(customerId, pageable)
                    : bookingViewRepository.findByCustomerIdAndStatus(customerId, req.getStatus(), pageable);
        }
        return toPageResponse(page.map(bookingMapper::toSummaryResponse));
    }

    // Chi tiết đơn của khách; đơn của người khác coi như không tồn tại (404)
    @Transactional(readOnly = true)
    public BookingViewDetailResponse getForCustomer(Long customerId, Long bookingId) {
        Booking booking = bookingViewRepository.findByIdAndCustomerId(bookingId, customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt lịch"));

        List<BookingStatusHistory> history = historyRepository.findByBookingIdOrderByCreatedAtAsc(bookingId);
        List<PaymentTransaction> payments = paymentTransactionRepository.findByBookingId(bookingId);
        BookingPaymentSummaryResponse paymentSummary = bookingViewMapper.toPaymentSummary(payments);

        return bookingViewMapper.maskForCustomer(
                bookingViewMapper.toViewDetail(booking, history, payments, paymentSummary));
    }

    // ===== UC40: NCC =====

    // Danh sách đơn được giao cho NCC
    @Transactional(readOnly = true)
    public PageResponse<ProviderBookingListItemResponse> listForProvider(Long providerId, BookingListRequest req) {
        providerAccountGuard.requireActive(providerId);
        boolean hasRange = hasDateRange(req);
        Pageable pageable = toPageable(req, hasRange);
        Page<Booking> page;
        if (hasRange) {
            page = (req.getStatus() == null)
                    ? bookingViewRepository.findProviderBookingsInRange(providerId, req.getFrom(), req.getTo(), pageable)
                    : bookingViewRepository.findProviderBookingsInRangeAndStatus(providerId, req.getStatus(), req.getFrom(), req.getTo(), pageable);
        } else {
            page = (req.getStatus() == null)
                    ? bookingViewRepository.findByProviderAccountId(providerId, pageable)
                    : bookingViewRepository.findByProviderAccountIdAndStatus(providerId, req.getStatus(), pageable);
        }
        return toPageResponse(page.map(bookingViewMapper::toProviderListItem));
    }

    // Chi tiết đơn được giao; NCC không xem phần tiền thanh toán (paymentSummary để null)
    @Transactional(readOnly = true)
    public BookingViewDetailResponse getForProvider(Long providerId, Long bookingId) {
        providerAccountGuard.requireActive(providerId);
        Booking booking = bookingViewRepository.findByIdAndProviderAccountId(bookingId, providerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt lịch"));

        List<BookingStatusHistory> history = historyRepository.findByBookingIdOrderByCreatedAtAsc(bookingId);
        return bookingViewMapper.maskForProvider(
                bookingViewMapper.toViewDetail(booking, history, null));
    }

    // ===== Hàm dùng chung =====

    private boolean hasDateRange(BookingListRequest req) {
        if (req.getFrom() == null && req.getTo() == null) {
            return false;
        }
        if (req.getFrom() == null || req.getTo() == null) {
            throw new BusinessException("Vui lòng truyền đầy đủ cả mốc thời gian bắt đầu (from) và kết thúc (to).");
        }
        if (req.getFrom().isAfter(req.getTo())) {
            throw new BusinessException("Thời gian bắt đầu tìm kiếm phải trước thời gian kết thúc.");
        }
        return true;
    }

    // Khi lọc theo khung giờ lịch làm việc thì ưu tiên sắp theo giờ hẹn tăng dần; mặc định mới nhất trước
    private Pageable toPageable(BookingListRequest req, boolean sortBySchedule) {
        Sort sort = sortBySchedule
                ? Sort.by(Sort.Order.asc("startsAt"), Sort.Order.asc("id"))
                : Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id"));
        return PageRequest.of(req.getPage(), req.getSize(), sort);
    }

    // Đổi Page của Spring sang PageResponse dùng chung của nhóm
    private <T> PageResponse<T> toPageResponse(Page<T> page) {
        return new PageResponse<>(page.getContent(), page.getNumber(), page.getSize(),
                page.getTotalElements(), page.getTotalPages());
    }
}
