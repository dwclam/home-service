package com.homeservice.payment;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.booking.service.BookingExpirationService;
import com.homeservice.common.exception.ResourceNotFoundException;
import com.homeservice.payment.config.PaymentProperties;
import com.homeservice.payment.dto.request.CreatePaymentRequest;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.enums.PaymentKind;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.exception.PaymentException;
import com.homeservice.payment.gateway.GatewayPaymentUrlRequest;
import com.homeservice.payment.gateway.GatewayPaymentUrlResult;
import com.homeservice.payment.gateway.PaymentGateway;
import com.homeservice.payment.mapper.PaymentMapper;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.repository.RefundRepository;
import com.homeservice.payment.service.CustomerPaymentAccessGuard;
import com.homeservice.payment.service.CustomerPaymentService;
import com.homeservice.payment.service.CustomerRefundAccountService;
import com.homeservice.payment.util.BankAccountCryptoService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * Focused unit tests for CustomerPaymentService invariants that require verifying
 * exact repository interaction order and counts (FIX-01, FIX-04, FIX-07).
 */
@ExtendWith(MockitoExtension.class)
class CustomerPaymentServiceUnitTests {

    private static final Instant FIXED_RAW_NOW = Instant.parse("2026-12-05T08:02:00.999999700Z");
    private static final Instant FIXED_TRUNCATED_NOW = Instant.parse("2026-12-05T08:02:00Z");

    @Mock BookingRepository bookingRepository;
    @Mock PaymentTransactionRepository paymentRepository;
    @Mock CustomerRefundAccountService refundAccounts;
    @Mock BankAccountCryptoService crypto;
    @Mock RefundRepository refundRepository;
    @Mock AccountRepository accountRepository;
    @Mock BookingExpirationService bookingExpirationService;
    @Mock PaymentGateway paymentGateway;

    private CustomerPaymentService service;

    @BeforeEach
    void setUp() {
        PaymentProperties props = new PaymentProperties();
        props.setEnabled(true);
        props.getVnpay().setPaymentTimeout(Duration.ofMinutes(15));
        Clock fixedClock = Clock.fixed(FIXED_RAW_NOW, ZoneOffset.UTC);
        service = new CustomerPaymentService(
                bookingRepository,
                paymentRepository,
                refundRepository,
                new CustomerPaymentAccessGuard(accountRepository),
                bookingExpirationService,
                paymentGateway,
                props,
                new PaymentMapper(paymentGateway),
                refundAccounts,
                crypto,
                fixedClock
        );
    }

    @Test
    void createPaymentAttemptPersistsOnceWithPendingStatusAndExactClockTimestamps() {
        Account customer = activeVerifiedCustomer(10L);
        Booking booking = pendingDepositBooking(100L, customer, FIXED_TRUNCATED_NOW.plus(Duration.ofMinutes(10)));
        UUID requestKey = UUID.randomUUID();

        when(paymentGateway.isEnabled()).thenReturn(true);
        when(paymentGateway.processor()).thenReturn("VNPAY");
        when(accountRepository.findById(10L)).thenReturn(Optional.of(customer));
        when(bookingRepository.findCustomerIdById(100L)).thenReturn(Optional.of(10L));
        when(bookingRepository.findByIdForUpdate(100L)).thenReturn(Optional.of(booking));
        when(paymentRepository.findByBookingIdAndClientRequestKey(100L, requestKey)).thenReturn(List.of());
        when(bookingExpirationService.expireIfOverdueInCurrentTransaction(booking, FIXED_RAW_NOW)).thenReturn(false);
        when(paymentRepository.findByBookingIdForUpdate(100L)).thenReturn(List.of());
        when(paymentRepository.findByMerchantReference(anyString())).thenReturn(Optional.empty());
        when(paymentGateway.createPaymentUrl(any(GatewayPaymentUrlRequest.class))).thenAnswer(inv -> {
            GatewayPaymentUrlRequest req = inv.getArgument(0);
            return new GatewayPaymentUrlResult("https://sandbox.vnpaytest.vn/pay?ref=" + req.merchantReference(), "VNPAY", "sandbox", req.expiresAt());
        });
        when(paymentRepository.saveAndFlush(any(PaymentTransaction.class))).thenAnswer(inv -> {
            PaymentTransaction tx = inv.getArgument(0);
            tx.setId(555L);
            return tx;
        });

        CustomerPaymentService.CreatePaymentOutcome outcome = service.createPaymentAttempt(
                10L, 100L, new CreatePaymentRequest(PaymentKind.DEPOSIT, requestKey), "127.0.0.1"
        );

        assertThat(outcome.created()).isTrue();
        assertThat(outcome.response().getId()).isEqualTo(555L);
        assertThat(outcome.response().getStatus()).isEqualTo(PaymentStatus.PENDING);
        assertThat(outcome.response().getCreatedAt()).isEqualTo(FIXED_TRUNCATED_NOW);
        assertThat(outcome.response().getUpdatedAt()).isEqualTo(FIXED_TRUNCATED_NOW);

        ArgumentCaptor<PaymentTransaction> captor = ArgumentCaptor.forClass(PaymentTransaction.class);
        verify(paymentRepository, times(1)).saveAndFlush(captor.capture());
        PaymentTransaction persisted = captor.getValue();
        assertThat(persisted.getStatus()).isEqualTo(PaymentStatus.PENDING);
        assertThat(persisted.getCreatedAt()).isEqualTo(FIXED_TRUNCATED_NOW);
        assertThat(persisted.getUpdatedAt()).isEqualTo(FIXED_TRUNCATED_NOW);
        verify(bookingRepository, never()).findById(any());
    }

    @Test
    void foreignCustomerIsRejectedViaScalarOwnershipCheckWithoutAcquiringBookingLock() {
        Account stranger = activeVerifiedCustomer(20L);
        when(paymentGateway.isEnabled()).thenReturn(true);
        when(accountRepository.findById(20L)).thenReturn(Optional.of(stranger));
        when(bookingRepository.findCustomerIdById(100L)).thenReturn(Optional.of(10L));

        assertThatThrownBy(() -> service.createPaymentAttempt(
                20L, 100L, new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()), "127.0.0.1"
        ))
                .isInstanceOf(PaymentException.class)
                .satisfies(ex -> {
                    PaymentException pe = (PaymentException) ex;
                    assertThat(pe.getStatus()).isEqualTo(HttpStatus.FORBIDDEN);
                    assertThat(pe.getCode()).isEqualTo(PaymentException.CODE_PAYMENT_FORBIDDEN);
                });

        verify(bookingRepository, times(1)).findCustomerIdById(100L);
        verify(bookingRepository, never()).findByIdForUpdate(any());
        verify(bookingRepository, never()).findById(any());
        verifyNoInteractions(paymentRepository);
    }

    @Test
    void foreignCustomerIsRejectedOnBalanceRequestWithoutAcquiringBookingLock() {
        Account stranger = activeVerifiedCustomer(20L);
        when(paymentGateway.isEnabled()).thenReturn(true);
        when(accountRepository.findById(20L)).thenReturn(Optional.of(stranger));
        when(bookingRepository.findCustomerIdById(100L)).thenReturn(Optional.of(10L));

        assertThatThrownBy(() -> service.createPaymentAttempt(
                20L, 100L, new CreatePaymentRequest(PaymentKind.BALANCE, UUID.randomUUID()), "127.0.0.1"
        ))
                .isInstanceOf(PaymentException.class)
                .extracting(ex -> ((PaymentException) ex).getCode())
                .isEqualTo(PaymentException.CODE_PAYMENT_FORBIDDEN);

        verify(bookingRepository, times(1)).findCustomerIdById(100L);
        verify(bookingRepository, never()).findByIdForUpdate(any());
        verifyNoInteractions(paymentRepository);
    }

    @Test
    void activeCustomerWithoutVerifiedEmailIsRejectedOnCreateAndDetail() {
        Account activeUnverified = new Account();
        activeUnverified.setId(30L);
        activeUnverified.setAccountType(AccountType.CUSTOMER);
        activeUnverified.setStatus(AccountStatus.ACTIVE);
        activeUnverified.setEmailVerifiedAt(null);

        when(paymentGateway.isEnabled()).thenReturn(true);
        when(accountRepository.findById(30L)).thenReturn(Optional.of(activeUnverified));

        assertThatThrownBy(() -> service.createPaymentAttempt(
                30L, 100L, new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()), "127.0.0.1"
        ))
                .isInstanceOf(PaymentException.class)
                .extracting(ex -> ((PaymentException) ex).getCode())
                .isEqualTo(PaymentException.CODE_PAYMENT_FORBIDDEN);

        assertThatThrownBy(() -> service.getPaymentDetailForCustomer(30L, 555L))
                .isInstanceOf(PaymentException.class)
                .extracting(ex -> ((PaymentException) ex).getCode())
                .isEqualTo(PaymentException.CODE_PAYMENT_FORBIDDEN);

        verifyNoInteractions(bookingRepository, paymentRepository);
    }

    @Test
    void nonPositiveIdsFailFastBeforeTouchingRepositories() {
        when(paymentGateway.isEnabled()).thenReturn(true);

        for (Long badBookingId : new Long[]{null, 0L, -7L}) {
            assertThatThrownBy(() -> service.createPaymentAttempt(
                    10L, badBookingId, new CreatePaymentRequest(PaymentKind.DEPOSIT, UUID.randomUUID()), "127.0.0.1"
            )).isInstanceOf(ResourceNotFoundException.class);
        }

        for (Long badPaymentId : new Long[]{null, 0L, -3L}) {
            assertThatThrownBy(() -> service.getPaymentDetailForCustomer(10L, badPaymentId))
                    .isInstanceOf(PaymentException.class)
                    .extracting(ex -> ((PaymentException) ex).getCode())
                    .isEqualTo(PaymentException.CODE_PAYMENT_NOT_FOUND);
        }

        verifyNoInteractions(accountRepository, bookingRepository, paymentRepository);
    }

    private static Account activeVerifiedCustomer(Long id) {
        Account account = new Account();
        account.setId(id);
        account.setAccountType(AccountType.CUSTOMER);
        account.setStatus(AccountStatus.ACTIVE);
        account.setEmailVerifiedAt(FIXED_TRUNCATED_NOW.minusSeconds(3600));
        return account;
    }

    private static Booking pendingDepositBooking(Long id, Account customer, Instant depositDueAt) {
        Booking booking = new Booking();
        booking.setId(id);
        booking.setBookingCode("BK-UNIT-" + id);
        booking.setCustomer(customer);
        booking.setStatus(BookingStatus.PENDING_DEPOSIT);
        booking.setDepositAmountVnd(300_000L);
        booking.setDepositDueAt(depositDueAt);
        return booking;
    }
}
