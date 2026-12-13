package com.homeservice.payment.service;

import com.homeservice.account.entity.Account;
import com.homeservice.admin.service.AdminAccountGuard;
import com.homeservice.audit.service.AdminAuditLogService;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.entity.BookingStatusHistory;
import com.homeservice.booking.enums.SettlementStatus;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.booking.repository.BookingStatusHistoryRepository;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.enums.ActorType;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.DataConflictException;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.payment.dto.request.AdminConfirmPayoutRequest;
import com.homeservice.payment.dto.request.AdminFailPayoutRequest;
import com.homeservice.payment.dto.response.AdminPayoutResponse;
import com.homeservice.payment.dto.response.ProviderPayoutResponse;
import com.homeservice.payment.entity.Payout;
import com.homeservice.payment.enums.PayoutStatus;
import com.homeservice.payment.repository.PayoutRepository;
import com.homeservice.payment.util.BankAccountCryptoService;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.BankVerificationStatus;
import com.homeservice.provider.repository.ProviderProfileRepository;
import com.homeservice.provider.service.ProviderAccountGuard;
import com.homeservice.support.enums.ComplaintStatus;
import com.homeservice.support.repository.ComplaintRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.StringUtils;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

@Service
@RequiredArgsConstructor
public class PayoutService {
    private static final String TRANSFER_CHANNEL_KEY = "MANUAL_BANK_TRANSFER";
    private static final Set<PayoutStatus> OPEN = Set.of(PayoutStatus.PENDING, PayoutStatus.UNKNOWN);
    private static final Pattern LINE_BREAK = Pattern.compile("\\R");
    private static final Pattern RECEIPT_URL = Pattern.compile("(?U)https?://\\S+");
    private final Object[] referenceLocks = IntStream.range(0, 64).mapToObj(i -> new Object()).toArray();

    private final PayoutRepository payouts;
    private final BookingRepository bookings;
    private final ProviderProfileRepository profiles;
    private final ComplaintRepository complaints;
    private final BookingStatusHistoryRepository history;
    private final AdminAccountGuard admins;
    private final ProviderAccountGuard providers;
    private final BankAccountCryptoService crypto;
    private final AdminAuditLogService audit;
    private final Clock clock;
    private final PlatformTransactionManager transactions;

    @Transactional(readOnly = true)
    public PageResponse<AdminPayoutResponse> listForAdmin(Long adminId, PayoutStatus status, Long providerId,
                                                           Long bookingId, String keyword, int page, int size) {
        admins.requireActiveAdmin(adminId);
        String term = keyword == null ? "" : keyword.strip().toLowerCase(Locale.ROOT);
        String pattern = "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        return pageResponse(payouts.searchForAdmin(status, providerId, bookingId, !term.isEmpty(), pattern, pageable(page, size))
                .map(p -> AdminPayoutResponse.forList(p, crypto)));
    }

    @Transactional(readOnly = true)
    public PageResponse<ProviderPayoutResponse> listForProvider(Long providerId, PayoutStatus status, int page, int size) {
        providers.requireActive(providerId);
        return pageResponse(payouts.findByProviderAccountId(providerId, status, pageable(page, size))
                .map(p -> new ProviderPayoutResponse(p, crypto)));
    }

    private PageRequest pageable(int page, int size) {
        if (page < 0 || size < 1 || size > 50) {
            throw new BusinessException("page phải từ 0 và size từ 1 đến 50.");
        }
        return PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "requestedAt", "id"));
    }

    private <T> PageResponse<T> pageResponse(Page<T> page) {
        return new PageResponse<>(page.getContent(), page.getNumber(), page.getSize(), page.getTotalElements(), page.getTotalPages());
    }

    @Transactional(readOnly = true)
    public AdminPayoutResponse detailForAdmin(Long adminId, Long payoutId) {
        admins.requireActiveAdmin(adminId);
        if (payoutId <= 0) {
            throw payoutNotFound();
        }
        Payout payout = payouts.findWithDetailsById(payoutId).orElseThrow(this::payoutNotFound);
        return AdminPayoutResponse.forDetail(payout, crypto.decrypt(payout.getBankAccountNumberEncryptedSnapshot()));
    }

    @Transactional
    public AdminPayoutResponse createForAdmin(Long adminId, Long bookingId) {
        Account admin = admins.requireActiveAdmin(adminId);
        Long providerId = payouts.findBookingProviderId(bookingId).orElseThrow(this::bookingNotFound);
        ProviderProfile provider = profiles.findByAccountIdForUpdate(providerId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy hồ sơ Nhà cung cấp."));
        Booking booking = bookings.findByIdForUpdate(bookingId).orElseThrow(this::bookingNotFound);
        List<Payout> existing = payouts.findByBookingIdForUpdate(bookingId);
        if (!providerId.equals(booking.getProvider().getAccountId())) {
            throw new DataConflictException("Nhà cung cấp của đơn đã thay đổi, vui lòng tải lại đơn.");
        }
        long remaining = remainingPayable(booking, existing);
        String number = verifiedAccountNumber(provider);

        Instant now = now();
        Payout payout = new Payout();
        payout.setBooking(booking);
        payout.setProvider(provider);
        payout.setMerchantTransferReference(newReference(bookingId, now, existing));
        payout.setTransferChannelKey(TRANSFER_CHANNEL_KEY);
        payout.setBankCodeSnapshot(provider.getBankCode());
        payout.setBankAccountNumberEncryptedSnapshot(provider.getBankAccountNumberEncrypted());
        payout.setBankAccountHolderNameSnapshot(provider.getBankAccountHolderName());
        payout.setAmountVnd(remaining);
        payout.setStatus(PayoutStatus.PENDING);
        payout.setApprovedByAdmin(admin);
        payout.setApprovedAt(now);
        payout.setRequestedAt(now);
        payout.setCreatedAt(now);
        payout.setUpdatedAt(now);
        payouts.saveAndFlush(payout);

        audit.record(admin, "ADMIN_CREATE_PAYOUT", "PAYOUT", payout.getId().toString(), null,
                Map.of("bookingId", bookingId, "providerId", providerId, "amountVnd", remaining,
                        "merchantTransferReference", payout.getMerchantTransferReference(),
                        "bankCodeSnapshot", payout.getBankCodeSnapshot(), "maskedAccountNumberSnapshot", BankAccountCryptoService.mask(number),
                        "accountHolderNameSnapshot", payout.getBankAccountHolderNameSnapshot()), now);
        return AdminPayoutResponse.forDetail(payout, number);
    }

    private long remainingPayable(Booking booking, List<Payout> existing) {
        if (booking.getSettlementStatus() != SettlementStatus.FINALIZED) {
            throw new DataConflictException("Đơn đặt lịch chưa được chốt đối soát.");
        }
        if (complaints.existsByBookingIdAndStatusIn(booking.getId(), List.of(ComplaintStatus.OPEN, ComplaintStatus.IN_REVIEW))) {
            throw new DataConflictException("Đơn đặt lịch còn khiếu nại đang mở hoặc đang xử lý.");
        }
        if (existing.stream().anyMatch(p -> OPEN.contains(p.getStatus()))) {
            throw new DataConflictException("Đơn đặt lịch đang có lệnh chi trả chờ xử lý.");
        }
        long due = Objects.requireNonNullElse(booking.getProviderDueVnd(), 0L);
        if (due <= 0) {
            throw new DataConflictException("Đơn đặt lịch có nghĩa vụ trả Nhà cung cấp bằng 0 VND, không tạo lệnh chuyển tiền.");
        }
        for (Payout p : existing) {
            if (p.getStatus() == PayoutStatus.SUCCEEDED) {
                if (p.getSettledAmountVnd() == null || p.getSettledAmountVnd() < 0) {
                    throw new DataConflictException("Lệnh chi trả thành công thiếu số thực chi hợp lệ, cần đối chiếu lại.");
                }
                if (p.getSettledAmountVnd() >= due) {
                    throw new DataConflictException("Đơn đặt lịch đã hoàn tất chi trả đủ nghĩa vụ cho Nhà cung cấp.");
                }
                due -= p.getSettledAmountVnd();
            }
        }
        return due;
    }

    private String verifiedAccountNumber(ProviderProfile provider) {
        if (provider.getBankVerificationStatus() != BankVerificationStatus.VERIFIED || !StringUtils.hasText(provider.getBankCode())
                || !StringUtils.hasText(provider.getBankAccountHolderName()) || !StringUtils.hasText(provider.getBankAccountNumberEncrypted())) {
            throw new DataConflictException("Nhà cung cấp cần khai báo và xác minh đầy đủ tài khoản ngân hàng trước khi chi trả.");
        }
        String number;
        try {
            number = crypto.decrypt(provider.getBankAccountNumberEncrypted());
        } catch (IllegalStateException ex) {
            throw new DataConflictException("Không thể giải mã số tài khoản đã xác minh của Nhà cung cấp.");
        }
        // UC44 rejects these values on input. Check historical profiles before copying public snapshot fields.
        Pattern account = accountPattern(number);
        if (!StringUtils.hasText(number) || account.matcher(provider.getBankCode()).find()
                || account.matcher(provider.getBankAccountHolderName()).find()) {
            throw new DataConflictException("Thông tin tài khoản ngân hàng chưa hợp lệ, vui lòng kiểm tra và xác minh lại.");
        }
        return number;
    }

    private String newReference(Long bookingId, Instant now, List<Payout> existing) {
        Set<String> used = existing.stream().map(Payout::getMerchantTransferReference).collect(Collectors.toSet());
        String prefix = "PO-" + bookingId + "-" + now.getEpochSecond() + "-";
        String reference;
        do {
            reference = prefix + UUID.randomUUID().toString().substring(0, 6);
        } while (used.contains(reference));
        return reference;
    }

    public AdminPayoutResponse confirmForAdmin(Long adminId, Long payoutId, AdminConfirmPayoutRequest request) {
        // Keep simultaneous claims for a reference on this instance ordered through commit.
        String ref = request.getExternalTransferReference().strip();
        synchronized (referenceLocks[Math.floorMod(ref.hashCode(), referenceLocks.length)]) {
            return confirmInTransaction(adminId, payoutId, request, ref);
        }
    }

    private AdminPayoutResponse confirmInTransaction(Long adminId, Long payoutId, AdminConfirmPayoutRequest request, String ref) {
        // Across instances PostgreSQL also protects the lookup of a reference that has no row yet.
        var tx = new TransactionTemplate(transactions);
        tx.setIsolationLevel(TransactionDefinition.ISOLATION_SERIALIZABLE);
        for (int attempt = 1; ; attempt++) {
            try {
                return tx.execute(ignored -> confirm(adminId, payoutId, request, ref));
            } catch (ConcurrencyFailureException ex) {
                if (attempt == 3) {
                    throw new DataConflictException("Lệnh chi trả đang được cập nhật, vui lòng tải lại và thử lại.");
                }
            }
        }
    }

    private AdminPayoutResponse confirm(Long adminId, Long payoutId, AdminConfirmPayoutRequest request, String ref) {
        Account admin = admins.requireActiveAdmin(adminId);
        Payout payout = lockPayout(payoutId);
        String number = crypto.decrypt(payout.getBankAccountNumberEncryptedSnapshot());
        Pattern account = accountPattern(number);
        if (ref.length() < 3 || ref.length() > 150 || LINE_BREAK.matcher(request.getExternalTransferReference()).find()
                || account.matcher(ref).find()) {
            throw new BusinessException("Mã giao dịch phải từ 3 đến 150 ký tự, nằm trên một dòng và không chứa số tài khoản.");
        }
        String receipt = StringUtils.hasText(request.getReceiptUrl()) ? request.getReceiptUrl().strip() : null;
        if (receipt != null && (receipt.length() > 1000 || !RECEIPT_URL.matcher(receipt).matches() || account.matcher(receipt).find())) {
            throw new BusinessException("Đường dẫn chứng từ phải là URL HTTP(S) hợp lệ và không chứa số tài khoản.");
        }
        if (payout.getStatus() == PayoutStatus.SUCCEEDED) {
            if (ref.equals(payout.getExternalTransferReference())) {
                return AdminPayoutResponse.forDetail(payout, number);
            }
            throw new DataConflictException("Lệnh chi trả đã được xác nhận với mã giao dịch khác.");
        }
        if (payout.getStatus() == PayoutStatus.FAILED) {
            throw new DataConflictException("Lệnh chi trả đã ở trạng thái thất bại, vui lòng lập lệnh chi trả mới.");
        }
        String channel = payout.getTransferChannelKey();
        String key = channel + ":" + ref;
        if (key.length() > 200) {
            throw new BusinessException("Khóa đối soát tối đa 200 ký tự.");
        }
        if (payouts.findIdByTransferChannelKeyAndReconciliationKey(channel, key).filter(id -> !id.equals(payoutId)).isPresent()
                || payouts.findIdByTransferChannelKeyAndExternalTransferReference(channel, ref).filter(id -> !id.equals(payoutId)).isPresent()) {
            throw new DataConflictException("Mã giao dịch chuyển khoản này đã được sử dụng cho một lệnh chi trả khác.");
        }

        Instant now = now();
        payout.setStatus(PayoutStatus.SUCCEEDED);
        payout.setSettledAmountVnd(payout.getAmountVnd());
        payout.setProcessingFeeVnd(request.getProcessingFeeVnd());
        payout.setExternalTransferReference(ref);
        payout.setReconciliationKey(key);
        payout.setReceiptUrl(receipt);
        payout.setFailureReason(null);
        payout.setSettledAt(now);
        payout.setVerifiedByAdmin(admin);
        payouts.saveAndFlush(payout);

        Booking booking = payout.getBooking();
        var entry = new BookingStatusHistory();
        entry.setBooking(booking);
        entry.setFromStatus(booking.getStatus());
        entry.setToStatus(booking.getStatus());
        entry.setActorType(ActorType.ADMIN);
        entry.setActorAccount(admin);
        entry.setReasonCode("PAYOUT_SUCCEEDED");
        entry.setNote("Đã hoàn tất chi trả NCC (" + payout.getMerchantTransferReference() + ")");
        entry.setCreatedAt(now);
        history.save(entry);
        audit.record(admin, "ADMIN_CONFIRM_PAYOUT_SUCCEEDED", "PAYOUT", payoutId.toString(), null,
                Map.of("maskedAccountNumberSnapshot", BankAccountCryptoService.mask(number)), now);
        return AdminPayoutResponse.forDetail(payout, number);
    }

    @Transactional
    public AdminPayoutResponse failForAdmin(Long adminId, Long payoutId, AdminFailPayoutRequest request) {
        Account admin = admins.requireActiveAdmin(adminId);
        Payout payout = lockPayout(payoutId);
        if (!OPEN.contains(payout.getStatus())) {
            throw new DataConflictException("Chỉ có thể đánh dấu thất bại cho lệnh chi trả đang chờ xử lý.");
        }
        String reason = request.getReason().strip();
        if (reason.length() < 5) {
            throw new BusinessException("Lý do thất bại phải từ 5 đến 500 ký tự.");
        }
        String number = crypto.decrypt(payout.getBankAccountNumberEncryptedSnapshot());
        String masked = BankAccountCryptoService.mask(number);
        String maskedReason = accountPattern(number).matcher(reason).replaceAll(Matcher.quoteReplacement(masked));
        payout.setStatus(PayoutStatus.FAILED);
        payout.setFailureReason(maskedReason);
        payout.setVerifiedByAdmin(admin);
        payout.setSettledAmountVnd(null);
        payout.setSettledAt(null);
        payouts.saveAndFlush(payout);
        audit.record(admin, "ADMIN_MARK_PAYOUT_FAILED", "PAYOUT", payoutId.toString(), maskedReason,
                Map.of("maskedAccountNumberSnapshot", masked), now());
        return AdminPayoutResponse.forDetail(payout, number);
    }

    private Payout lockPayout(Long payoutId) {
        Long bookingId = payouts.findBookingIdById(payoutId).orElseThrow(this::payoutNotFound);
        bookings.findByIdForUpdate(bookingId).orElseThrow(this::bookingNotFound);
        return payouts.findByBookingIdForUpdate(bookingId).stream().filter(p -> payoutId.equals(p.getId()))
                .findFirst().orElseThrow(this::payoutNotFound);
    }

    private Pattern accountPattern(String number) {
        // UC44 normalizes alphanumeric accounts. Recognize mixed case and spaces when pasted back.
        String pattern = number.chars().mapToObj(c -> Pattern.quote(String.valueOf((char) c)))
                .collect(Collectors.joining("\\s*"));
        return Pattern.compile(pattern, Pattern.UNICODE_CHARACTER_CLASS | Pattern.CASE_INSENSITIVE);
    }

    private Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MICROS);
    }

    private ResourceNotFoundException payoutNotFound() {
        return new ResourceNotFoundException("Không tìm thấy lệnh chi trả.");
    }

    private ResourceNotFoundException bookingNotFound() {
        return new ResourceNotFoundException("Không tìm thấy đơn đặt lịch.");
    }
}
