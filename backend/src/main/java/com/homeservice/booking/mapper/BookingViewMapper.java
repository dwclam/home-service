package com.homeservice.booking.mapper;

import com.homeservice.booking.dto.response.BookingHistoryItemResponse;
import com.homeservice.booking.dto.response.BookingPaymentSummaryResponse;
import com.homeservice.booking.dto.response.BookingViewDetailResponse;
import com.homeservice.booking.dto.response.ProviderBookingListItemResponse;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.entity.BookingStatusHistory;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.util.PaymentTotals;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
@RequiredArgsConstructor
public class BookingViewMapper {

    // Mapper của Thuỷ, dùng lại để dựng phần chi tiết cơ bản
    private final BookingMapper bookingMapper;

    // Đơn -> một dòng trong danh sách đơn được giao của NCC (UC40 & Lịch làm việc)
    public ProviderBookingListItemResponse toProviderListItem(Booking b) {
        ProviderBookingListItemResponse r = new ProviderBookingListItemResponse();
        r.setId(b.getId());
        r.setVersion(b.getVersion());
        r.setBookingCode(b.getBookingCode());
        r.setServiceTitle(b.getServiceTitleSnapshot());
        r.setDurationMinutes(b.getDurationMinutesSnapshot());
        r.setRecipientName(b.getRecipientName());
        if (b.getStatus() == BookingStatus.CONFIRMED
                || b.getStatus() == BookingStatus.IN_PROGRESS
                || b.getStatus() == BookingStatus.COMPLETED) {
            r.setRecipientPhone(b.getRecipientPhone());
            r.setAddressLine(b.getAddressLine());
            r.setWard(b.getWard());
        }
        r.setCity(b.getCity());
        r.setStartsAt(b.getStartsAt());
        r.setEndsAt(b.getEndsAt());
        r.setStatus(b.getStatus());
        r.setTotalAmountVnd(b.getTotalAmountVnd());
        r.setRequestExpiresAt(b.getRequestExpiresAt());
        r.setDepositDueAt(b.getDepositDueAt());
        r.setCreatedAt(b.getCreatedAt());
        return r;
    }

    // Một dòng lịch sử trạng thái (không lộ tài khoản người thao tác)
    public BookingHistoryItemResponse toHistoryItem(BookingStatusHistory h) {
        BookingHistoryItemResponse r = new BookingHistoryItemResponse();
        r.setFromStatus(h.getFromStatus());
        r.setToStatus(h.getToStatus());
        r.setActorType(h.getActorType());
        r.setReasonCode(h.getReasonCode());
        r.setNote(h.getNote());
        r.setCreatedAt(h.getCreatedAt());
        return r;
    }

    // Danh sách giao dịch của đơn -> tóm tắt tiền cho khách
    public BookingPaymentSummaryResponse toPaymentSummary(List<PaymentTransaction> payments) {
        PaymentTotals totals = PaymentTotals.from(payments);
        BookingPaymentSummaryResponse r = new BookingPaymentSummaryResponse();
        r.setPaidAmountVnd(totals.paidVnd());
        r.setRefundDueVnd(totals.refundDueVnd());
        r.setDepositPaid(totals.depositPaid());
        r.setBalancePaid(totals.balancePaid());
        return r;
    }

    // Ghép chi tiết: phần cơ bản của Thuỷ + tóm tắt tiền + lịch sử trạng thái
    public BookingViewDetailResponse toViewDetail(Booking booking,
                                                  List<BookingStatusHistory> history,
                                                  BookingPaymentSummaryResponse paymentSummary) {
        return toViewDetail(booking, history, null, paymentSummary);
    }

    // Ghép chi tiết kèm danh sách payment thực tế để ước tính hoàn tiền đồng nhất với paymentSummary
    public BookingViewDetailResponse toViewDetail(Booking booking,
                                                  List<BookingStatusHistory> history,
                                                  List<PaymentTransaction> payments,
                                                  BookingPaymentSummaryResponse paymentSummary) {
        BookingViewDetailResponse r = new BookingViewDetailResponse();
        // Chép toàn bộ trường của BookingDetailResponse sang bản kế thừa
        BeanUtils.copyProperties(bookingMapper.toDetailResponse(booking, payments), r);
        r.setPaymentSummary(paymentSummary);
        r.setHistory(history.stream().map(this::toHistoryItem).toList());
        return r;
    }

    // Che các trường nội bộ không nên lộ cho khách và NCC
    public BookingViewDetailResponse maskForCustomer(BookingViewDetailResponse r) {
        r.setClientRequestKey(null);
        r.setPlatformFeePercent(null);
        r.setSettlementStatus(null);
        r.setTerminatedByAccountId(null);
        return r;
    }

    // NCC chỉ thấy tổng giá trị đơn, không thấy cọc, phần còn lại, tỷ lệ hoàn và phí
    public BookingViewDetailResponse maskForProvider(BookingViewDetailResponse r) {
        maskForCustomer(r);
        r.setAddressId(null);
        r.setDepositPercent(null);
        r.setDepositAmountVnd(null);
        r.setBalanceAmountVnd(null);
        r.setFullRefundCutoffMinutes(null);
        r.setFullRefundPercent(null);
        r.setCancelCutoffMinutes(null);
        r.setEarlyRefundPercent(null);
        r.setLateRefundPercent(null);
        r.setProviderRefundPercent(null);
        r.setSystemRefundPercent(null);
        r.setRefundPercent(null);
        r.setEstimatedRefundAmountVnd(null);
        return r;
    }
}
