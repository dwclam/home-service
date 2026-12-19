package com.homeservice.booking.service;

import com.homeservice.booking.dto.response.BookingExpirationResult;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.entity.BookingStatusHistory;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.enums.TerminationKind;
import com.homeservice.booking.enums.TerminationReason;
import com.homeservice.booking.policy.BookingExpirationProperties;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.booking.repository.BookingStatusHistoryRepository;
import com.homeservice.common.enums.ActorType;
import com.homeservice.notification.enums.NotificationType;
import com.homeservice.notification.service.NotificationService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Service chuyên trách xử lý nghiệp vụ hết hạn đơn đặt lịch và giải phóng lịch độc quyền (UC 51).
 * <p>
 * Đảm bảo:
 * 1. Tác vụ quét định kỳ chạy độc lập thực sự theo từng đơn (TransactionTemplate REQUIRES_NEW), lỗi trên 1 đơn không làm dừng cả batch.
 * 2. Mỗi đơn được khóa bi quan (FOR UPDATE) trước khi chuyển trạng thái để đồng bộ với thanh toán và hủy đơn.
 * 3. Cung cấp cơ chế kiểm tra & hết hạn trong cùng transaction đang giữ khóa (tránh self-deadlock khi gọi từ endpoint/callback).
 */
@Slf4j
@Service
public class BookingExpirationService {

    public static final String PROVIDER_TIMEOUT_NOTE =
            "Quá hạn phản hồi của Nhà cung cấp (30 phút hoặc sát giờ hẹn)";
    public static final String DEPOSIT_TIMEOUT_NOTE =
            "Quá thời hạn giữ chỗ chờ thanh toán cọc (15 phút hoặc sát giờ hẹn)";

    private final BookingRepository bookingRepository;
    private final BookingStatusHistoryRepository historyRepository;
    private final BookingExpirationProperties properties;
    private final Clock clock;
    private final TransactionTemplate requiresNewTransaction;
    private NotificationService notificationService;

    @Autowired(required = false)
    public void setNotificationService(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @Autowired
    public BookingExpirationService(
            BookingRepository bookingRepository,
            BookingStatusHistoryRepository historyRepository,
            BookingExpirationProperties properties,
            Clock clock,
            PlatformTransactionManager transactionManager
    ) {
        this.bookingRepository = bookingRepository;
        this.historyRepository = historyRepository;
        this.properties = properties;
        this.clock = clock != null ? clock : Clock.systemUTC();
        if (transactionManager != null) {
            TransactionTemplate template = new TransactionTemplate(transactionManager);
            template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            this.requiresNewTransaction = template;
        } else {
            this.requiresNewTransaction = null;
        }
    }

    public BookingExpirationService(
            BookingRepository bookingRepository,
            BookingStatusHistoryRepository historyRepository,
            BookingExpirationProperties properties,
            Clock clock
    ) {
        this(bookingRepository, historyRepository, properties, clock, null);
    }

    public BookingExpirationService(
            BookingRepository bookingRepository,
            BookingStatusHistoryRepository historyRepository,
            BookingExpirationProperties properties
    ) {
        this(bookingRepository, historyRepository, properties, Clock.systemUTC(), null);
    }

    /**
     * Hết hạn một đơn đặt lịch trong một Transaction độc lập thực sự (REQUIRES_NEW) dưới khóa bi quan.
     * Chỉ dùng cho Background Job / Admin quét batch — KHÔNG gọi khi transaction ngoài đang giữ khóa trên chính bookingId đó.
     */
    public boolean expireSingleBookingInNewTransaction(Long bookingId, TerminationReason reason, String note, Instant now) {
        if (requiresNewTransaction != null) {
            Boolean result = requiresNewTransaction.execute(status -> lockAndExpireBooking(bookingId, reason, note, now));
            return Boolean.TRUE.equals(result);
        }
        return lockAndExpireBooking(bookingId, reason, note, now);
    }

    private boolean lockAndExpireBooking(Long bookingId, TerminationReason reason, String note, Instant now) {
        Optional<Booking> bookingOpt = bookingRepository.findByIdForUpdate(bookingId);
        if (bookingOpt.isEmpty()) {
            log.warn("Không tìm thấy đơn đặt lịch id={} để hết hạn", bookingId);
            return false;
        }
        return processExpiration(bookingOpt.get(), reason, note, now);
    }

    /**
     * Hết hạn đơn đặt lịch trong Transaction hiện tại của luồng gọi (caller đã khóa booking).
     */
    @Transactional
    public Booking expireBookingInCurrentTransaction(Booking booking, TerminationReason reason, String note, Instant now) {
        processExpiration(booking, reason, note, now);
        return booking;
    }

    /**
     * Kiểm tra deadline và hết hạn ngay trong Transaction hiện tại nếu đơn đang PENDING_PROVIDER hoặc PENDING_DEPOSIT đã đến/quá hạn.
     * Caller phải khóa bi quan booking trước khi gọi.
     *
     * @return true nếu đơn vừa được chuyển sang EXPIRED trong lời gọi này
     */
    @Transactional
    public boolean expireIfOverdueInCurrentTransaction(Booking lockedBooking, Instant now) {
        if (lockedBooking == null) {
            return false;
        }
        Instant effectiveNow = now != null ? now : clock.instant();
        BookingStatus status = lockedBooking.getStatus();
        if (status == BookingStatus.PENDING_PROVIDER
                && lockedBooking.getRequestExpiresAt() != null
                && !effectiveNow.isBefore(lockedBooking.getRequestExpiresAt())) {
            return processExpiration(
                    lockedBooking,
                    TerminationReason.PROVIDER_RESPONSE_TIMEOUT,
                    PROVIDER_TIMEOUT_NOTE,
                    effectiveNow
            );
        }
        if (status == BookingStatus.PENDING_DEPOSIT
                && lockedBooking.getDepositDueAt() != null
                && !effectiveNow.isBefore(lockedBooking.getDepositDueAt())) {
            return processExpiration(
                    lockedBooking,
                    TerminationReason.DEPOSIT_TIMEOUT,
                    DEPOSIT_TIMEOUT_NOTE,
                    effectiveNow
            );
        }
        return false;
    }

    /**
     * Quét và hết hạn các đơn đặt lịch quá hạn định kỳ (UC 51).
     */
    public BookingExpirationResult expireOverdueBookings() {
        return expireOverdueBookings(clock.instant());
    }

    /**
     * Quét và hết hạn các đơn đặt lịch quá hạn tại thời điểm cụ thể (phục vụ test và vận hành).
     */
    public BookingExpirationResult expireOverdueBookings(Instant now) {
        int batchSize = properties != null ? properties.getBatchSize() : 50;
        Pageable pageable = PageRequest.of(0, batchSize);

        int providerExpired = 0;
        int depositExpired = 0;
        int totalErrors = 0;

        // 1. Quét các đơn PENDING_PROVIDER đến/quá hạn phản hồi của NCC (requestExpiresAt <= now)
        List<Booking> overdueProviders = bookingRepository.findByStatusAndRequestExpiresAtLessThanEqual(
                BookingStatus.PENDING_PROVIDER, now, pageable
        );
        for (Booking b : overdueProviders) {
            try {
                boolean success = expireSingleBookingInNewTransaction(
                        b.getId(),
                        TerminationReason.PROVIDER_RESPONSE_TIMEOUT,
                        PROVIDER_TIMEOUT_NOTE,
                        now
                );
                if (success) {
                    providerExpired++;
                }
            } catch (Exception ex) {
                totalErrors++;
                log.warn("Lỗi khi tự động hết hạn đơn PENDING_PROVIDER id={}: {}", b.getId(), ex.getMessage());
            }
        }

        // 2. Quét các đơn PENDING_DEPOSIT đến/quá hạn thanh toán tiền cọc (depositDueAt <= now) - Nhả lịch độc quyền
        List<Booking> overdueDeposits = bookingRepository.findByStatusAndDepositDueAtLessThanEqual(
                BookingStatus.PENDING_DEPOSIT, now, pageable
        );
        for (Booking b : overdueDeposits) {
            try {
                boolean success = expireSingleBookingInNewTransaction(
                        b.getId(),
                        TerminationReason.DEPOSIT_TIMEOUT,
                        DEPOSIT_TIMEOUT_NOTE,
                        now
                );
                if (success) {
                    depositExpired++;
                }
            } catch (Exception ex) {
                totalErrors++;
                log.warn("Lỗi khi tự động hết hạn đơn PENDING_DEPOSIT id={}: {}", b.getId(), ex.getMessage());
            }
        }

        log.info("Kết quả quét hết hạn đơn: {} đơn PENDING_PROVIDER, {} đơn PENDING_DEPOSIT, {} lỗi",
                providerExpired, depositExpired, totalErrors);

        return BookingExpirationResult.builder()
                .providerExpiredCount(providerExpired)
                .depositExpiredCount(depositExpired)
                .totalErrors(totalErrors)
                .build();
    }

    /**
     * Tự động giải phóng (nhả lịch) các đơn PENDING_DEPOSIT đã quá hạn cọc của NCC đang chồng lấn với [startsAt, endsAt].
     * Được gọi tức thì trong Transaction khi NCC xét duyệt đơn mới cạnh tranh cùng khung giờ (caller đã khóa ProviderProfile).
     */
    @Transactional
    public int releaseOverdueHoldSlots(Long providerId, Instant startsAt, Instant endsAt, Instant now) {
        List<Booking> overdueHolds = bookingRepository.findOverduePendingDepositOverlappingForUpdate(
                providerId, startsAt, endsAt, now
        );

        int released = 0;
        for (Booking booking : overdueHolds) {
            boolean success = processExpiration(
                    booking,
                    TerminationReason.DEPOSIT_TIMEOUT,
                    DEPOSIT_TIMEOUT_NOTE,
                    now
            );
            if (success) {
                released++;
            }
        }

        if (released > 0) {
            log.info("Đã tự động giải phóng (nhả lịch) {} đơn PENDING_DEPOSIT quá hạn cọc cho NCC id={} trong khung [{}, {}]",
                    released, providerId, startsAt, endsAt);
        }

        return released;
    }

    private boolean processExpiration(Booking booking, TerminationReason reason, String note, Instant now) {
        BookingStatus currentStatus = booking.getStatus();

        // 1. Kiểm tra tính hợp lệ trước khi hết hạn
        if (currentStatus == BookingStatus.EXPIRED
                || currentStatus == BookingStatus.CANCELLED
                || currentStatus == BookingStatus.REJECTED
                || currentStatus == BookingStatus.CONFIRMED
                || currentStatus == BookingStatus.IN_PROGRESS
                || currentStatus == BookingStatus.COMPLETED) {
            // Đơn đã kết thúc hoặc đã xác nhận/đang làm/hoàn thành, bỏ qua (idempotent)
            return false;
        }

        if (reason == TerminationReason.PROVIDER_RESPONSE_TIMEOUT) {
            if (currentStatus != BookingStatus.PENDING_PROVIDER) {
                return false;
            }
            if (booking.getRequestExpiresAt() != null && now.isBefore(booking.getRequestExpiresAt())) {
                // Chưa đến hạn, không hết hạn
                return false;
            }
        } else if (reason == TerminationReason.DEPOSIT_TIMEOUT) {
            if (currentStatus != BookingStatus.PENDING_DEPOSIT) {
                return false;
            }
            if (booking.getDepositDueAt() != null && now.isBefore(booking.getDepositDueAt())) {
                // Chưa đến hạn, không hết hạn
                return false;
            }
        }

        // 2. Chuyển trạng thái sang EXPIRED và cập nhật thông tin termination
        booking.setStatus(BookingStatus.EXPIRED);
        booking.setTerminationKind(TerminationKind.EXPIRE);
        booking.setTerminationActorType(ActorType.SYSTEM);
        booking.setTerminatedByAccount(null);
        booking.setTerminationReasonCode(reason);
        booking.setTerminationReason(note);
        booking.setTerminatedAt(now);
        booking.setRefundPercent(booking.getSystemRefundPercent() != null ? booking.getSystemRefundPercent() : 100);

        Booking savedBooking = bookingRepository.saveAndFlush(booking);

        // 3. Ghi log lịch sử trạng thái
        BookingStatusHistory history = new BookingStatusHistory();
        history.setBooking(savedBooking);
        history.setFromStatus(currentStatus);
        history.setToStatus(BookingStatus.EXPIRED);
        history.setActorType(ActorType.SYSTEM);
        history.setActorAccount(null);
        history.setReasonCode(reason.name());
        history.setNote(note);
        history.setCreatedAt(now);
        historyRepository.saveAndFlush(history);

        if (notificationService != null && savedBooking.getCustomer() != null) {
            try {
                String title = reason == TerminationReason.DEPOSIT_TIMEOUT
                        ? "Đơn " + savedBooking.getBookingCode() + " đã hết hạn thanh toán cọc"
                        : "Đơn " + savedBooking.getBookingCode() + " đã hết hạn chờ xác nhận";
                String body = reason == TerminationReason.DEPOSIT_TIMEOUT
                        ? "Đơn " + savedBooking.getServiceTitleSnapshot()
                                + " đã tự động hủy do quá thời hạn đặt cọc 15 phút."
                        : "Nhà cung cấp không kịp phản hồi đơn " + savedBooking.getServiceTitleSnapshot()
                                + " trong 30 phút. Bạn có thể chọn lịch hoặc đối tác khác.";
                Long customerId = savedBooking.getCustomer().getId();
                Long expiredBookingId = savedBooking.getId();
                if (requiresNewTransaction != null) {
                    requiresNewTransaction.executeWithoutResult(tx -> notificationService.notifyUser(
                            customerId,
                            NotificationType.BOOKING_EXPIRED,
                            title,
                            body,
                            "/customer/bookings/" + expiredBookingId,
                            "BOOKING",
                            expiredBookingId
                    ));
                } else {
                    notificationService.notifyUser(
                            customerId,
                            NotificationType.BOOKING_EXPIRED,
                            title,
                            body,
                            "/customer/bookings/" + expiredBookingId,
                            "BOOKING",
                            expiredBookingId
                    );
                }
            } catch (Exception ex) {
                log.warn("Không thể tạo thông báo hết hạn cho đơn id={}: {}", savedBooking.getId(), ex.getMessage());
            }
        }

        return true;
    }
}
