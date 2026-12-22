package com.homeservice.payment.service;

import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.enums.TerminationReason;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.booking.service.BookingExpirationService;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.payment.config.PaymentProperties;
import com.homeservice.payment.dto.request.CreatePaymentRequest;
import com.homeservice.payment.dto.request.CustomerPaymentSearchFilter;
import com.homeservice.payment.dto.response.CustomerBookingPaymentsResponse;
import com.homeservice.payment.dto.response.CustomerPaymentHistoryItemResponse;
import com.homeservice.payment.dto.response.CustomerPaymentListItemResponse;
import com.homeservice.payment.dto.response.CustomerPaymentOrderResponse;
import com.homeservice.payment.dto.response.CustomerPaymentSummaryResponse;
import com.homeservice.payment.dto.response.CustomerRefundItemResponse;
import com.homeservice.payment.dto.response.PaymentDetailResponse;
import com.homeservice.payment.dto.response.PaymentResponse;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.entity.Refund;
import com.homeservice.payment.enums.PaymentAllocationStatus;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.enums.RefundStatus;
import com.homeservice.payment.exception.BookingExpiredPaymentException;
import com.homeservice.payment.exception.PaymentException;
import com.homeservice.payment.gateway.GatewayPaymentUrlRequest;
import com.homeservice.payment.gateway.GatewayPaymentUrlResult;
import com.homeservice.payment.gateway.PaymentGateway;
import com.homeservice.payment.gateway.vnpay.VnpayTimeUtil;
import com.homeservice.payment.mapper.PaymentMapper;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.repository.RefundRepository;
import com.homeservice.payment.repository.specification.CustomerPaymentSpecification;
import com.homeservice.payment.util.BankAccountCryptoService;
import com.homeservice.payment.util.PaymentTotals;
import com.homeservice.payment.util.RefundTotals;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Customer payment creation, verified status lookup and history (UC09 / UC43 / UC45).
 * <p>
 * Canonical lock order: {@code Booking (FOR UPDATE) -> PaymentTransaction (FOR UPDATE)}.
 * Ownership is verified via scalar projection BEFORE locking {@code Booking} so unauthorized
 * accounts cannot acquire row locks and Hibernate's 1st-level cache is never pre-populated.
 * Creating a payment URL NEVER confirms the booking or marks payment settled; only verified IPN/QueryDR can.
 */
@Service
public class CustomerPaymentService {

    private static final int MAX_MERCHANT_REF_ATTEMPTS = 5;
    private static final int MERCHANT_REF_SUFFIX_LENGTH = 8;
    private static final int MERCHANT_REF_FALLBACK_SUFFIX_LENGTH = 12;

    public record CreatePaymentOutcome(boolean created, PaymentResponse response) {
    }

    private record PayableSpec(long expectedAmountVnd, Instant attemptExpiresAt) {
    }

    private final BookingRepository bookingRepository;
    private final PaymentTransactionRepository paymentRepository;
    private final RefundRepository refundRepository;
    private final CustomerPaymentAccessGuard customerAccessGuard;
    private final BookingExpirationService bookingExpirationService;
    private final PaymentExpirationService paymentExpirationService;
    private final PaymentGateway paymentGateway;
    private final PaymentProperties paymentProperties;
    private final PaymentMapper paymentMapper;
    private final CustomerRefundAccountService refundAccounts;
    private final BankAccountCryptoService crypto;
    private final Clock clock;

    public CustomerPaymentService(
            BookingRepository bookingRepository,
            PaymentTransactionRepository paymentRepository,
            RefundRepository refundRepository,
            CustomerPaymentAccessGuard customerAccessGuard,
            BookingExpirationService bookingExpirationService,
            PaymentGateway paymentGateway,
            PaymentProperties paymentProperties,
            PaymentMapper paymentMapper,
            CustomerRefundAccountService refundAccounts,
            BankAccountCryptoService crypto,
            Clock clock
    ) {
        this(
                bookingRepository,
                paymentRepository,
                refundRepository,
                customerAccessGuard,
                bookingExpirationService,
                null,
                paymentGateway,
                paymentProperties,
                paymentMapper,
                refundAccounts,
                crypto,
                clock
        );
    }

    @Autowired
    public CustomerPaymentService(
            BookingRepository bookingRepository,
            PaymentTransactionRepository paymentRepository,
            RefundRepository refundRepository,
            CustomerPaymentAccessGuard customerAccessGuard,
            BookingExpirationService bookingExpirationService,
            PaymentExpirationService paymentExpirationService,
            PaymentGateway paymentGateway,
            PaymentProperties paymentProperties,
            PaymentMapper paymentMapper,
            CustomerRefundAccountService refundAccounts,
            BankAccountCryptoService crypto,
            Clock clock
    ) {
        this.refundAccounts = refundAccounts;
        this.crypto = crypto;
        this.bookingRepository = bookingRepository;
        this.paymentRepository = paymentRepository;
        this.refundRepository = refundRepository;
        this.customerAccessGuard = customerAccessGuard;
        this.bookingExpirationService = bookingExpirationService;
        this.paymentExpirationService = paymentExpirationService;
        this.paymentGateway = paymentGateway;
        this.paymentProperties = paymentProperties;
        this.paymentMapper = paymentMapper;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    /**
     * Creates or idempotently replays a customer payment attempt for a booking.
     * Supports both {@link PaymentKind#DEPOSIT} (UC09) and {@link PaymentKind#BALANCE} (UC43).
     */
    @Transactional(noRollbackFor = BookingExpiredPaymentException.class)
    public CreatePaymentOutcome createPaymentAttempt(
            Long customerId,
            Long bookingId,
            CreatePaymentRequest request,
            String clientIpAddress
    ) {
        if (!paymentGateway.isEnabled()) {
            throw PaymentException.gatewayDisabled("Cổng thanh toán VNPay hiện đang tắt trên môi trường này.");
        }
        if (bookingId == null || bookingId <= 0) {
            throw new ResourceNotFoundException("Không tìm thấy đơn đặt lịch.");
        }
        if (request == null || request.getKind() == null || request.getClientRequestKey() == null) {
            throw new IllegalArgumentException("Thiếu thông tin loại thanh toán hoặc clientRequestKey.");
        }

        customerAccessGuard.requireActiveCustomer(customerId);

        // Scalar ownership check BEFORE acquiring Booking FOR UPDATE (avoids lock abuse and 1st-level cache stale reads)
        Long ownerCustomerId = bookingRepository.findCustomerIdById(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt lịch: " + bookingId));
        if (!ownerCustomerId.equals(customerId)) {
            throw PaymentException.forbidden("Bạn không có quyền thanh toán cho đơn đặt lịch này.");
        }

        // Canonical lock order: Booking (FOR UPDATE) -> PaymentTransaction (FOR UPDATE)
        Booking booking = bookingRepository.findByIdForUpdate(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt lịch: " + bookingId));

        if (booking.getCustomer() == null || !booking.getCustomer().getId().equals(customerId)) {
            throw PaymentException.forbidden("Bạn không có quyền thanh toán cho đơn đặt lịch này.");
        }

        Instant rawNow = clock.instant();

        // 1. Idempotency check on (bookingId, clientRequestKey) BEFORE creating anything new
        List<PaymentTransaction> sameKeyRows = paymentRepository.findByBookingIdAndClientRequestKey(
                bookingId, request.getClientRequestKey()
        );
        if (!sameKeyRows.isEmpty()) {
            return handleIdempotentReplay(booking, sameKeyRows, request.getKind(), rawNow, clientIpAddress);
        }

        // 2. Lazy-expire overdue booking in the SAME transaction (commits via noRollbackFor; safe no-op for COMPLETED)
        if (bookingExpirationService.expireIfOverdueInCurrentTransaction(booking, rawNow)) {
            String expiredMessage = booking.getTerminationReasonCode() == TerminationReason.PROVIDER_RESPONSE_TIMEOUT
                    ? "Đơn đặt lịch đã quá hạn phản hồi của Nhà cung cấp và đã tự động kết thúc (EXPIRED)."
                    : "Đơn đặt lịch đã quá hạn thanh toán cọc và đã tự động kết thúc (EXPIRED).";
            throw new BookingExpiredPaymentException(expiredMessage);
        }

        // 3. Validate booking eligibility, snapshot amount, and whole-second VNPay expiry window
        Instant attemptCreatedAt = VnpayTimeUtil.truncateToSeconds(rawNow);
        PayableSpec payableSpec = resolvePayableSpec(booking, request.getKind(), rawNow, attemptCreatedAt);

        // 4. Lock existing transactions of this booking to enforce prerequisite deposit, single-open, and single-applied invariants
        List<PaymentTransaction> existingPayments = paymentRepository.findByBookingIdForUpdate(bookingId);
        if (request.getKind() == PaymentKind.BALANCE && !hasAppliedPayment(existingPayments, PaymentKind.DEPOSIT)) {
            throw PaymentException.bookingNotPayable(
                    "Đơn đặt lịch chưa có khoản cọc hợp lệ (DEPOSIT APPLIED), không thể thanh toán phần còn lại."
            );
        }
        for (PaymentTransaction tx : existingPayments) {
            if (tx.getKind() != request.getKind()) {
                continue;
            }
            if (tx.getStatus() == PaymentStatus.SUCCEEDED
                    && tx.getAllocationStatus() == PaymentAllocationStatus.APPLIED) {
                throw PaymentException.bookingNotPayable("Đơn đặt lịch đã hoàn tất thanh toán cho khoản này.");
            }
            if (expireOverduePendingAttempt(tx, rawNow)) {
                continue;
            }
            if (PaymentTransactionRepository.OPEN_STATUSES.contains(tx.getStatus())) {
                throw PaymentException.paymentInProgress(
                        "Đơn đặt lịch đang có lượt thanh toán chờ xác minh. Vui lòng theo dõi hoặc đồng bộ lượt thanh toán hiện tại.",
                        tx.getId()
                );
            }
        }

        // 5. Generate unique merchantReference and sign VNPay URL in memory (no network I/O)
        String merchantReference = generateUniqueMerchantReference(bookingId, attemptCreatedAt);
        GatewayPaymentUrlResult urlResult = paymentGateway.createPaymentUrl(new GatewayPaymentUrlRequest(
                merchantReference,
                payableSpec.expectedAmountVnd(),
                buildOrderInfo(booking, request.getKind()),
                attemptCreatedAt,
                payableSpec.attemptExpiresAt(),
                clientIpAddress
        ));

        // 6. Single INSERT with status=PENDING and exact Clock timestamps (no double-flush / @PreUpdate override)
        PaymentTransaction tx = new PaymentTransaction();
        tx.setBooking(booking);
        tx.setKind(request.getKind());
        tx.setProcessor(paymentGateway.processor());
        tx.setMerchantReference(merchantReference);
        tx.setClientRequestKey(request.getClientRequestKey());
        tx.setExpectedAmountVnd(payableSpec.expectedAmountVnd());
        tx.setStatus(PaymentStatus.PENDING);
        tx.setExpiresAt(urlResult.expiresAt());
        tx.setCreatedAt(attemptCreatedAt);
        tx.setUpdatedAt(attemptCreatedAt);
        PaymentTransaction saved = paymentRepository.saveAndFlush(tx);

        PaymentResponse response = paymentMapper.toPaymentResponse(
                saved, booking, urlResult.environment(), urlResult.paymentUrl()
        );
        return new CreatePaymentOutcome(true, response);
    }

    /**
     * Read-only verified payment lookup strictly for the booking owner.
     * NEVER calls the external gateway and NEVER mutates payment status (browser expiry != confirmed failure).
     */
    @Transactional(readOnly = true)
    public PaymentDetailResponse getPaymentDetailForCustomer(Long customerId, Long paymentId) {
        if (paymentId == null || paymentId <= 0) {
            throw PaymentException.notFound("Không tìm thấy giao dịch thanh toán.");
        }
        customerAccessGuard.requireActiveCustomer(customerId);

        PaymentTransaction tx = paymentRepository.findByIdWithBookingAndCustomer(paymentId)
                .orElseThrow(() -> PaymentException.notFound("Không tìm thấy giao dịch thanh toán: " + paymentId));

        if (tx.getBooking() == null
                || tx.getBooking().getCustomer() == null
                || !tx.getBooking().getCustomer().getId().equals(customerId)) {
            throw PaymentException.forbidden("Bạn không có quyền xem giao dịch thanh toán này.");
        }

        return paymentMapper.toDetailResponse(tx, paymentGateway.environment());
    }

    /** Lists only the authenticated customer's payments; the count query uses the same ownership constraint. */
    @Transactional(readOnly = true)
    public PageResponse<CustomerPaymentListItemResponse> getPaymentsForCustomer(Long customerId, CustomerPaymentSearchFilter filter) {
        customerAccessGuard.requireActiveCustomer(customerId);
        CustomerPaymentSearchFilter search = filter != null ? filter : new CustomerPaymentSearchFilter();
        Page<PaymentTransaction> page = paymentRepository.findAll(CustomerPaymentSpecification.from(customerId, search),
                PageRequest.of(search.getPage(), search.getSize(), Sort.by(Sort.Direction.DESC, "createdAt", "id")));
        List<PaymentTransaction> payments = page.getContent();
        Map<Long, List<Refund>> refunds = loadRefundsByPayment(payments);
        String environment = paymentGateway.environment();
        List<CustomerPaymentListItemResponse> items = payments.stream().map(payment -> {
            List<Refund> paymentRefunds = refunds.getOrDefault(payment.getId(), List.of());
            CustomerPaymentListItemResponse response = new CustomerPaymentListItemResponse();
            populateHistoryItem(response, payment, environment, paymentRefunds);
            response.setBookingId(payment.getBooking().getId());
            response.setBookingCode(payment.getBooking().getBookingCode());
            response.setServiceTitle(payment.getBooking().getServiceTitleSnapshot());
            response.setBookingStatus(payment.getBooking().getStatus());
            response.setHasPendingRefund(paymentRefunds.stream().anyMatch(refund ->
                    refund.getStatus().isOpen()));
            return response;
        }).toList();
        return new PageResponse<>(items, page.getNumber(), page.getSize(), page.getTotalElements(), page.getTotalPages());
    }

    /** Filters select bookings. Their totals and histories always include all payment attempts. */
    @Transactional(readOnly = true)
    public PageResponse<CustomerPaymentOrderResponse> getPaymentsByBooking(
            Long customerId, CustomerPaymentSearchFilter filter
    ) {
        customerAccessGuard.requireActiveCustomer(customerId);
        Page<Long> ids = paymentRepository.findPaymentBookingIds(customerId, filter);
        List<PaymentTransaction> payments = ids.isEmpty() ? List.of()
                : paymentRepository.findCustomerPaymentHistory(customerId, ids.getContent());
        Map<Long, List<PaymentTransaction>> byBooking = payments.stream()
                .collect(Collectors.groupingBy(payment -> payment.getBooking().getId()));
        Map<Long, List<Refund>> refunds = loadRefundsByPayment(payments);
        String environment = paymentGateway.environment();
        List<CustomerPaymentOrderResponse> items = ids.stream()
                .filter(byBooking::containsKey)
                .map(id -> toPaymentOrder(byBooking.get(id), refunds, environment))
                .toList();
        return new PageResponse<>(items, ids.getNumber(), ids.getSize(), ids.getTotalElements(), ids.getTotalPages());
    }

    private CustomerPaymentOrderResponse toPaymentOrder(List<PaymentTransaction> payments,
                                                       Map<Long, List<Refund>> refunds, String environment) {
        Booking booking = payments.getFirst().getBooking();
        PaymentTotals totals = PaymentTotals.from(payments);
        return CustomerPaymentOrderResponse.builder()
                .bookingId(booking.getId())
                .bookingCode(booking.getBookingCode())
                .bookingStatus(booking.getStatus())
                .serviceTitle(booking.getServiceTitleSnapshot())
                .totalPaidVnd(totals.paidVnd())
                .depositPaid(totals.depositPaid())
                .balancePaid(totals.balancePaid())
                .payments(payments.stream()
                        .map(payment -> toHistoryItem(payment, environment, refunds.getOrDefault(payment.getId(), List.of())))
                        .toList())
                .build();
    }

    private Map<Long, List<Refund>> loadRefundsByPayment(List<PaymentTransaction> payments) {
        if (payments.isEmpty()) return Map.of();
        List<Long> ids = payments.stream().map(PaymentTransaction::getId).toList();
        return refundRepository.findByPaymentTransactionIdInOrderByCreatedAtAsc(ids).stream()
                .collect(Collectors.groupingBy(refund -> refund.getPaymentTransaction().getId()));
    }

    /** Read-only customer-scoped payment overview KPIs without calling external payment gateways. */
    @Transactional(readOnly = true)
    public CustomerPaymentSummaryResponse getPaymentSummaryForCustomer(Long customerId) {
        customerAccessGuard.requireActiveCustomer(customerId);
        long totalPaid = paymentRepository.sumSucceededReceivedAmountByCustomerId(customerId);
        long totalRefunded = refundRepository.sumSucceededSettledAmountByCustomerId(customerId);
        long pendingPaymentCount = paymentRepository.countByCustomerIdAndStatusIn(
                customerId, PaymentTransactionRepository.OPEN_STATUSES);
        long pendingRefundCount = refundRepository.countOpenRefundsByCustomerId(customerId);
        long totalTransactionCount = paymentRepository.countByCustomerId(customerId);
        return CustomerPaymentSummaryResponse.builder()
                .totalPaidVnd(totalPaid)
                .totalRefundedVnd(totalRefunded)
                .pendingPaymentCount(pendingPaymentCount)
                .pendingRefundCount(pendingRefundCount)
                .totalTransactionCount(totalTransactionCount)
                .build();
    }

    /** Reads history without gateway requests, row locks, or changes to booking/payment state. */
    @Transactional(readOnly = true)
    public CustomerBookingPaymentsResponse getBookingPaymentsForCustomer(Long customerId, Long bookingId) {
        if (bookingId == null || bookingId <= 0) {
            throw new ResourceNotFoundException("Không tìm thấy đơn đặt lịch.");
        }
        customerAccessGuard.requireActiveCustomer(customerId);
        Booking booking = bookingRepository.findById(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt lịch: " + bookingId));
        if (booking.getCustomer() == null || !booking.getCustomer().getId().equals(customerId)) {
            throw PaymentException.forbidden("Bạn không có quyền xem lịch sử thanh toán của đơn đặt lịch này.");
        }

        List<PaymentTransaction> payments = paymentRepository.findByBookingIdOrderByCreatedAtAsc(bookingId);
        Map<Long, List<Refund>> refundsByPayment = loadRefundsByPayment(payments);

        CustomerBookingPaymentsResponse response = new CustomerBookingPaymentsResponse();
        response.setBookingId(booking.getId());
        response.setBookingCode(booking.getBookingCode());
        response.setBookingStatus(booking.getStatus());
        response.setTotalAmountVnd(booking.getTotalAmountVnd());
        response.setDepositAmountVnd(booking.getDepositAmountVnd());
        response.setBalanceAmountVnd(booking.getBalanceAmountVnd());

        PaymentTotals totals = PaymentTotals.from(payments);
        long totalRefunded = 0L;
        String environment = paymentGateway.environment();
        List<CustomerPaymentHistoryItemResponse> history = new ArrayList<>(payments.size());
        for (PaymentTransaction payment : payments) {
            List<Refund> paymentRefunds = refundsByPayment.getOrDefault(payment.getId(), List.of());
            CustomerPaymentHistoryItemResponse item = toHistoryItem(payment, environment, paymentRefunds);
            history.add(item);
            totalRefunded += item.getRefundedAmountVnd();
            if (paymentRefunds.stream().anyMatch(refund -> refund.getStatus().isOpen())) {
                response.setHasPendingRefund(true);
            }
        }
        response.setHasOpenPayment(totals.hasOpenPayment());
        response.setDepositPaid(totals.depositPaid());
        response.setBalancePaid(totals.balancePaid());
        response.setTotalPaidVnd(totals.paidVnd());
        response.setTotalRefundDueVnd(totals.refundDueVnd());
        response.setTotalRefundedVnd(totalRefunded);
        response.setRemainingRefundVnd(totals.refundDueVnd() == null ? null : totals.refundDueVnd() - totalRefunded);
        response.setCanSubmitRefundBankAccount(response.getRemainingRefundVnd() != null
                && response.getRemainingRefundVnd() > 0 && !response.isHasPendingRefund());
        response.setRefundBankAccount(refundAccounts.findForHistory(bookingId));
        response.setPayments(history);
        return response;
    }

    private CustomerPaymentHistoryItemResponse toHistoryItem(
            PaymentTransaction payment, String environment, List<Refund> refunds
    ) {
        CustomerPaymentHistoryItemResponse response = new CustomerPaymentHistoryItemResponse();
        populateHistoryItem(response, payment, environment, refunds);
        return response;
    }

    private void populateHistoryItem(CustomerPaymentHistoryItemResponse response,
                                     PaymentTransaction payment, String environment, List<Refund> refunds) {
        long refundedAmount = RefundTotals.from(refunds).settledVnd();
        response.setId(payment.getId());
        response.setKind(payment.getKind());
        response.setProcessor(payment.getProcessor());
        response.setEnvironment(environment);
        response.setMerchantReference(payment.getMerchantReference());
        response.setExpectedAmountVnd(payment.getExpectedAmountVnd());
        response.setReceivedAmountVnd(payment.getReceivedAmountVnd());
        response.setStatus(payment.getStatus());
        response.setAllocationStatus(payment.getAllocationStatus());
        response.setRefundDueVnd(payment.getRefundDueVnd());
        response.setRefundedAmountVnd(refundedAmount);
        response.setRemainingRefundVnd(payment.getRefundDueVnd() == null
                ? null : payment.getRefundDueVnd() - refundedAmount);
        response.setRefundReason(payment.getRefundReason());
        response.setExpiresAt(payment.getExpiresAt());
        response.setGatewayPaidAt(payment.getGatewayPaidAt());
        response.setSucceededAt(payment.getSucceededAt());
        response.setFailureReason(paymentGateway.toCustomerFailureMessage(payment.getStatus(), payment.getFailureReason()));
        response.setCreatedAt(payment.getCreatedAt());
        response.setUpdatedAt(payment.getUpdatedAt());
        response.setRefunds(refunds.stream().map(this::toCustomerRefund).toList());
    }

    private CustomerRefundItemResponse toCustomerRefund(Refund refund) {
        CustomerRefundItemResponse response = new CustomerRefundItemResponse();
        response.setId(refund.getId());
        response.setProcessor(refund.getProcessor());
        response.setMerchantRefundReference(refund.getMerchantRefundReference());
        response.setExternalRefundId(refund.getStatus() == RefundStatus.SUCCEEDED ? refund.getExternalRefundId() : null);
        response.setBankNameSnapshot(refund.getBankNameSnapshot());
        response.setMaskedAccountNumberSnapshot(crypto.maskedEncryptedNumber(refund.getBankAccountNumberEncryptedSnapshot()));
        response.setAccountHolderNameSnapshot(refund.getBankAccountHolderNameSnapshot());
        response.setAmountVnd(refund.getAmountVnd());
        response.setSettledAmountVnd(refund.getSettledAmountVnd());
        response.setStatus(refund.getStatus());
        response.setRequestedAt(refund.getRequestedAt());
        response.setSettledAt(refund.getSettledAt());
        response.setFailureReason(switch (refund.getStatus()) {
            case FAILED -> refund.getFailureCode() == null ? "Giao dịch hoàn tiền không thành công."
                    : refund.getFailureCode().getCustomerMessage();
            case UNKNOWN -> "Giao dịch hoàn tiền đang chờ đối soát.";
            default -> null;
        });
        response.setCreatedAt(refund.getCreatedAt());
        return response;
    }

    private CreatePaymentOutcome handleIdempotentReplay(
            Booking booking,
            List<PaymentTransaction> sameKeyRows,
            PaymentKind requestedKind,
            Instant rawNow,
            String clientIpAddress
    ) {
        PaymentTransaction matched = null;
        for (PaymentTransaction row : sameKeyRows) {
            if (row.getKind() == requestedKind) {
                matched = row;
                break;
            }
        }
        if (matched == null) {
            throw PaymentException.idempotencyKeyConflict(
                    "clientRequestKey đã được sử dụng cho loại thanh toán khác trên đơn đặt lịch này."
            );
        }

        // Keep booking status accurate on replay if deposit deadline already passed, without mutating payment status
        bookingExpirationService.expireIfOverdueInCurrentTransaction(booking, rawNow);

        boolean stillPayable = (matched.getStatus() == PaymentStatus.CREATED || matched.getStatus() == PaymentStatus.PENDING)
                && matched.getExpiresAt() != null
                && rawNow.isBefore(matched.getExpiresAt())
                && matched.getCreatedAt() != null
                && matched.getExpiresAt().isAfter(VnpayTimeUtil.truncateToSeconds(matched.getCreatedAt()))
                && isBookingStillPayableForReplay(booking, matched, rawNow);

        String replayUrl = null;
        if (stillPayable) {
            GatewayPaymentUrlResult urlResult = paymentGateway.createPaymentUrl(new GatewayPaymentUrlRequest(
                    matched.getMerchantReference(),
                    matched.getExpectedAmountVnd(),
                    buildOrderInfo(booking, matched.getKind()),
                    matched.getCreatedAt(),
                    matched.getExpiresAt(),
                    clientIpAddress
            ));
            replayUrl = urlResult.paymentUrl();
        }

        PaymentResponse response = paymentMapper.toPaymentResponse(
                matched, booking, paymentGateway.environment(), replayUrl
        );
        return new CreatePaymentOutcome(false, response);
    }

    private PayableSpec resolvePayableSpec(
            Booking booking,
            PaymentKind kind,
            Instant rawNow,
            Instant attemptCreatedAt
    ) {
        return switch (kind) {
            case DEPOSIT -> {
                validateDepositBookingEligibility(booking, rawNow);
                Long depositAmountVnd = booking.getDepositAmountVnd();
                if (depositAmountVnd == null || depositAmountVnd <= 0) {
                    throw PaymentException.bookingNotPayable("Số tiền cọc trên đơn đặt lịch không hợp lệ.");
                }
                Instant gatewayDeadline = attemptCreatedAt.plus(paymentProperties.getVnpay().getPaymentTimeout());
                Instant bookingDeadline = VnpayTimeUtil.truncateToSeconds(booking.getDepositDueAt());
                Instant attemptExpiresAt = gatewayDeadline.isBefore(bookingDeadline) ? gatewayDeadline : bookingDeadline;
                if (!attemptExpiresAt.isAfter(attemptCreatedAt)) {
                    throw PaymentException.bookingNotPayable(
                            "Thời gian giữ chỗ thanh toán cọc còn lại dưới 1 giây, không đủ để khởi tạo giao dịch VNPay."
                    );
                }
                yield new PayableSpec(depositAmountVnd, attemptExpiresAt);
            }
            case BALANCE -> {
                validateBalanceBookingEligibility(booking);
                Long balanceAmountVnd = booking.getBalanceAmountVnd();
                if (balanceAmountVnd == null || balanceAmountVnd <= 0) {
                    throw PaymentException.bookingNotPayable("Số tiền thanh toán phần còn lại trên đơn đặt lịch không hợp lệ.");
                }
                // Overdue balances (past balanceDueAt) remain payable so customers can settle debt and lift MD09 blocks
                Instant attemptExpiresAt = attemptCreatedAt.plus(paymentProperties.getVnpay().getPaymentTimeout());
                if (!attemptExpiresAt.isAfter(attemptCreatedAt)) {
                    throw PaymentException.bookingNotPayable(
                            "Thời hạn lượt thanh toán phần còn lại không hợp lệ."
                    );
                }
                yield new PayableSpec(balanceAmountVnd, attemptExpiresAt);
            }
        };
    }

    private boolean isBookingStillPayableForReplay(Booking booking, PaymentTransaction matched, Instant rawNow) {
        return switch (matched.getKind()) {
            case DEPOSIT -> {
                if (booking.getStatus() != BookingStatus.PENDING_DEPOSIT
                        || booking.getDepositDueAt() == null
                        || !rawNow.isBefore(booking.getDepositDueAt())) {
                    yield false;
                }
                List<PaymentTransaction> bookingPayments = paymentRepository.findByBookingIdForUpdate(booking.getId());
                yield !hasAppliedPayment(bookingPayments, PaymentKind.DEPOSIT);
            }
            case BALANCE -> {
                if (booking.getStatus() != BookingStatus.COMPLETED) {
                    yield false;
                }
                List<PaymentTransaction> bookingPayments = paymentRepository.findByBookingIdForUpdate(booking.getId());
                yield hasAppliedPayment(bookingPayments, PaymentKind.DEPOSIT)
                        && !hasAppliedPayment(bookingPayments, PaymentKind.BALANCE);
            }
        };
    }

    private void validateDepositBookingEligibility(Booking booking, Instant rawNow) {
        BookingStatus status = booking.getStatus();
        if (status == BookingStatus.EXPIRED) {
            throw PaymentException.bookingExpired("Đơn đặt lịch đã hết hạn, không thể thanh toán cọc.");
        }
        if (status != BookingStatus.PENDING_DEPOSIT) {
            throw PaymentException.bookingNotPayable(
                    "Đơn đặt lịch không ở trạng thái chờ thanh toán cọc (PENDING_DEPOSIT). Trạng thái hiện tại: " + status
            );
        }
        if (booking.getDepositDueAt() == null || !rawNow.isBefore(booking.getDepositDueAt())) {
            throw PaymentException.bookingExpired("Đơn đặt lịch đã quá hạn thanh toán cọc.");
        }
    }

    private void validateBalanceBookingEligibility(Booking booking) {
        BookingStatus status = booking.getStatus();
        if (status != BookingStatus.COMPLETED) {
            throw PaymentException.bookingNotPayable(
                    "Chỉ có thể thanh toán phần còn lại (70%) khi đơn đặt lịch đã hoàn thành (COMPLETED). Trạng thái hiện tại: " + status
            );
        }
    }

    private boolean expireOverduePendingAttempt(PaymentTransaction tx, Instant now) {
        if (paymentExpirationService != null) {
            return paymentExpirationService.expireIfOverdueInCurrentTransaction(tx, now);
        }
        if (!PaymentTransactionRepository.EXPIRABLE_STATUSES.contains(tx.getStatus())) {
            return false;
        }
        if (tx.getExpiresAt() == null || now.isBefore(tx.getExpiresAt())) {
            return false;
        }
        tx.setStatus(PaymentStatus.EXPIRED);
        tx.setFailureReason(PaymentExpirationService.EXPIRED_TIMEOUT_REASON);
        tx.setUpdatedAt(now);
        paymentRepository.saveAndFlush(tx);
        return true;
    }

    private static boolean hasAppliedPayment(List<PaymentTransaction> bookingPayments, PaymentKind kind) {
        for (PaymentTransaction p : bookingPayments) {
            if (p.getKind() == kind
                    && p.getStatus() == PaymentStatus.SUCCEEDED
                    && p.getAllocationStatus() == PaymentAllocationStatus.APPLIED) {
                return true;
            }
        }
        return false;
    }

    private String generateUniqueMerchantReference(Long bookingId, Instant createdAt) {
        String ts = VnpayTimeUtil.formatTimestamp(createdAt);
        for (int attempt = 0; attempt < MAX_MERCHANT_REF_ATTEMPTS; attempt++) {
            String suffix = UUID.randomUUID().toString().replace("-", "")
                    .substring(0, MERCHANT_REF_SUFFIX_LENGTH)
                    .toUpperCase(Locale.ROOT);
            String candidate = "NP" + ts + "B" + bookingId + "R" + suffix;
            if (paymentRepository.findByMerchantReference(candidate).isEmpty()) {
                return candidate;
            }
        }
        String fallback = UUID.randomUUID().toString().replace("-", "")
                .substring(0, MERCHANT_REF_FALLBACK_SUFFIX_LENGTH)
                .toUpperCase(Locale.ROOT);
        return "NP" + ts + "B" + bookingId + "R" + fallback;
    }

    private String buildOrderInfo(Booking booking, PaymentKind kind) {
        String code = booking.getBookingCode() != null && !booking.getBookingCode().isBlank()
                ? booking.getBookingCode()
                : ("BK" + booking.getId());
        if (kind == PaymentKind.DEPOSIT) {
            return "Thanh toan coc 30 phan tram don " + code;
        }
        return "Thanh toan phan con lai 70 phan tram don " + code;
    }
}
