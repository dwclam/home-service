package com.homeservice.booking.service;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.booking.dto.request.BookingListRequest;
import com.homeservice.booking.dto.response.ProviderBookingListItemResponse;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.mapper.BookingMapper;
import com.homeservice.booking.mapper.BookingViewMapper;
import com.homeservice.booking.policy.BookingPolicyProperties;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.booking.repository.BookingStatusHistoryRepository;
import com.homeservice.booking.repository.BookingViewRepository;
import com.homeservice.catalog.dto.ServiceAvailableSlotsResponse;
import com.homeservice.catalog.entity.Category;
import com.homeservice.catalog.entity.ServiceOffering;
import com.homeservice.catalog.enums.ServiceStatus;
import com.homeservice.catalog.repository.ServiceOfferingRepository;
import com.homeservice.catalog.service.ServiceAvailabilityService;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.provider.entity.ProviderAvailability;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.AvailabilityState;
import com.homeservice.provider.repository.ProviderAvailabilityRepository;
import com.homeservice.provider.service.ProviderAccountGuard;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class BookingScheduleSyncTest {

    @Mock
    private BookingViewRepository bookingViewRepository;
    @Mock
    private BookingStatusHistoryRepository historyRepository;
    @Mock
    private PaymentTransactionRepository paymentTransactionRepository;
    @Mock
    private BookingMapper bookingMapper;
    @Mock
    private ProviderAccountGuard providerAccountGuard;

    @Mock
    private ServiceOfferingRepository serviceOfferingRepository;
    @Mock
    private ProviderAvailabilityRepository providerAvailabilityRepository;
    @Mock
    private BookingRepository bookingRepository;

    private BookingViewService bookingViewService;
    private ServiceAvailabilityService serviceAvailabilityService;
    private final Instant fixedNow = Instant.parse("2026-12-16T13:30:00Z");

    @BeforeEach
    void setUp() {
        BookingViewMapper bookingViewMapper = new BookingViewMapper(bookingMapper);
        bookingViewService = new BookingViewService(
                bookingViewRepository,
                historyRepository,
                paymentTransactionRepository,
                bookingMapper,
                bookingViewMapper,
                providerAccountGuard
        );

        BookingPolicyProperties policyProperties = new BookingPolicyProperties();
        policyProperties.setLeadTimeMinutes(60);
        serviceAvailabilityService = new ServiceAvailabilityService(
                serviceOfferingRepository,
                providerAvailabilityRepository,
                bookingRepository,
                policyProperties,
                Clock.fixed(fixedNow, ZoneOffset.UTC)
        );
    }

    @Test
    void bookingListRequest_allowsSize200AndRangeFiltersForWeeklySchedule() {
        Validator validator = Validation.buildDefaultValidatorFactory().getValidator();
        BookingListRequest req = new BookingListRequest();
        req.setPage(0);
        req.setSize(200);
        req.setFrom(Instant.parse("2026-12-16T00:00:00Z"));
        req.setTo(Instant.parse("2026-12-23T00:00:00Z"));

        assertTrue(validator.validate(req).isEmpty());
    }

    @Test
    void listForProvider_withDateRange_queriesOverlappingWindowSortedByStartsAtAsc() {
        Long providerId = 10L;
        Instant from = Instant.parse("2026-12-16T00:00:00Z");
        Instant to = Instant.parse("2026-12-23T00:00:00Z");

        Booking confirmed = new Booking();
        confirmed.setId(99L);
        confirmed.setBookingCode("BK-20261216-036032");
        confirmed.setServiceTitleSnapshot("Tổng vệ sinh căn hộ chung cư (2-3 phòng ngủ)");
        confirmed.setDurationMinutesSnapshot(120);
        confirmed.setRecipientName("Trần Thu Hà");
        confirmed.setRecipientPhone("0912345678");
        confirmed.setAddressLine("Số 45 Cầu Giấy");
        confirmed.setWard("Dịch Vọng");
        confirmed.setCity("Hà Nội");
        confirmed.setStartsAt(Instant.parse("2026-12-17T06:30:00Z"));
        confirmed.setEndsAt(Instant.parse("2026-12-17T08:30:00Z"));
        confirmed.setDepositDueAt(Instant.parse("2026-12-16T14:00:00Z"));
        confirmed.setStatus(BookingStatus.CONFIRMED);

        when(bookingViewRepository.findProviderBookingsInRange(eq(providerId), eq(from), eq(to), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(confirmed)));

        BookingListRequest req = new BookingListRequest();
        req.setFrom(from);
        req.setTo(to);
        req.setSize(200);

        PageResponse<ProviderBookingListItemResponse> result = bookingViewService.listForProvider(providerId, req);

        assertEquals(1, result.getItems().size());
        ProviderBookingListItemResponse item = result.getItems().get(0);
        assertEquals("BK-20261216-036032", item.getBookingCode());
        assertEquals(BookingStatus.CONFIRMED, item.getStatus());
        assertEquals(120, item.getDurationMinutes());
        assertEquals("Trần Thu Hà", item.getRecipientName());
        assertEquals("0912345678", item.getRecipientPhone());
        assertEquals("Số 45 Cầu Giấy", item.getAddressLine());
        assertEquals(Instant.parse("2026-12-16T14:00:00Z"), item.getDepositDueAt());

        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(bookingViewRepository).findProviderBookingsInRange(eq(providerId), eq(from), eq(to), pageableCaptor.capture());
        Sort.Order startsAtOrder = pageableCaptor.getValue().getSort().getOrderFor("startsAt");
        assertNotNull(startsAtOrder);
        assertEquals(Sort.Direction.ASC, startsAtOrder.getDirection());
    }

    @Test
    void listForProvider_rejectsInvertedDateRange() {
        BookingListRequest req = new BookingListRequest();
        req.setFrom(Instant.parse("2026-12-23T00:00:00Z"));
        req.setTo(Instant.parse("2026-12-16T00:00:00Z"));

        assertThrows(BusinessException.class, () -> bookingViewService.listForProvider(10L, req));
    }

    @Test
    void availableSlots_occupiesWhenConfirmedAndRestoresAutomaticallyWhenCancelledBeforeStart() {
        Long providerId = 10L;
        Long serviceId = 5L;

        Account providerAcc = new Account();
        providerAcc.setId(providerId);
        providerAcc.setStatus(AccountStatus.ACTIVE);
        providerAcc.setMustChangePassword(false);

        ProviderProfile provider = new ProviderProfile();
        provider.setAccountId(providerId);
        provider.setAccount(providerAcc);
        provider.setBusinessName("Dọn Nhà Minh Tuấn");
        provider.setCity("Hà Nội");
        provider.setIsVisible(true);

        Category category = new Category();
        category.setIsActive(true);

        ServiceOffering service = new ServiceOffering();
        service.setId(serviceId);
        service.setTitle("Tổng vệ sinh căn hộ");
        service.setDurationMinutes(120);
        service.setBasePriceVnd(450_000L);
        service.setStatus(ServiceStatus.PUBLISHED);
        service.setCategory(category);
        service.setProvider(provider);

        // Ca mở nhận việc 13:00 - 17:00 ngày 17/12 (06:00Z - 10:00Z)
        ProviderAvailability afternoonShift = new ProviderAvailability();
        afternoonShift.setProvider(provider);
        afternoonShift.setStartsAt(Instant.parse("2026-12-17T06:00:00Z"));
        afternoonShift.setEndsAt(Instant.parse("2026-12-17T10:00:00Z"));
        afternoonShift.setState(AvailabilityState.AVAILABLE);

        Instant queryFrom = Instant.parse("2026-12-17T00:00:00Z");
        Instant queryTo = Instant.parse("2026-12-18T00:00:00Z");

        when(serviceOfferingRepository.findByIdWithDetails(serviceId)).thenReturn(Optional.of(service));
        when(providerAvailabilityRepository.findAvailableSlotsInRange(providerId, queryFrom, queryTo))
                .thenReturn(List.of(afternoonShift));
        when(providerAvailabilityRepository.findSlotsInRangeByState(providerId, AvailabilityState.BLOCKED, queryFrom, queryTo))
                .thenReturn(List.of());

        // 1. Khi khách đã đặt và đặt cọc (CONFIRMED) 13:30 - 15:30 (06:30Z - 08:30Z):
        // Khoảng còn lại 06:00-06:30 (30p) và 08:30-10:00 (90p) đều < 120p nên ca này kín lịch
        Booking confirmedBooking = new Booking();
        confirmedBooking.setStartsAt(Instant.parse("2026-12-17T06:30:00Z"));
        confirmedBooking.setEndsAt(Instant.parse("2026-12-17T08:30:00Z"));
        confirmedBooking.setStatus(BookingStatus.CONFIRMED);

        when(bookingRepository.findExclusiveBookingsInRange(eq(providerId), eq(queryFrom), eq(queryTo), any(Instant.class)))
                .thenReturn(List.of(confirmedBooking));

        ServiceAvailableSlotsResponse whenConfirmed = serviceAvailabilityService.getAvailableSlots(serviceId, queryFrom, queryTo);
        assertTrue(whenConfirmed.getAvailableSlots().isEmpty());

        // 2. Khi khách hủy đơn đã cọc trước giờ làm việc -> đơn chuyển sang CANCELLED, không còn trong exclusiveBookings
        // Khung giờ 13:00 - 17:00 tự động mở lại ngay lập tức
        when(bookingRepository.findExclusiveBookingsInRange(eq(providerId), eq(queryFrom), eq(queryTo), any(Instant.class)))
                .thenReturn(List.of());

        ServiceAvailableSlotsResponse afterCancelled = serviceAvailabilityService.getAvailableSlots(serviceId, queryFrom, queryTo);
        assertEquals(1, afterCancelled.getAvailableSlots().size());
        assertEquals(Instant.parse("2026-12-17T06:00:00Z"), afterCancelled.getAvailableSlots().get(0).getStartsAt());
        assertEquals(Instant.parse("2026-12-17T10:00:00Z"), afterCancelled.getAvailableSlots().get(0).getEndsAt());
    }
}
