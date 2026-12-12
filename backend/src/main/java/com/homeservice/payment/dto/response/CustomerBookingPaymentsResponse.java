package com.homeservice.payment.dto.response;

import com.homeservice.booking.enums.BookingStatus;
import lombok.Getter;
import lombok.Setter;

import java.util.List;

/** Customer-owned booking payment history, with nullable unresolved refund obligations. */
@Getter
@Setter
public class CustomerBookingPaymentsResponse {

    private Long bookingId;
    private String bookingCode;
    private BookingStatus bookingStatus;
    private Long totalAmountVnd;
    private Long depositAmountVnd;
    private Long balanceAmountVnd;
    private boolean depositPaid;
    private boolean balancePaid;
    private boolean hasOpenPayment;
    private boolean hasPendingRefund;
    private boolean canSubmitRefundBankAccount;
    private CustomerRefundBankAccountResponse refundBankAccount;
    private long totalPaidVnd;
    private Long totalRefundDueVnd;
    private long totalRefundedVnd;
    private Long remainingRefundVnd;
    private List<CustomerPaymentHistoryItemResponse> payments;
}
