import { getPaymentDisplayStatus } from '../../../constants/status'

const vnd = new Intl.NumberFormat('vi-VN')

export function money(amount) {
  return amount == null || !Number.isFinite(Number(amount))
    ? 'Chưa xác định'
    : vnd.format(amount) + ' đ'
}

export function paymentKind(kind) {
  if (kind === 'DEPOSIT') return 'Đặt cọc 30%'
  if (kind === 'BALANCE') return 'Phần còn lại 70%'
  return kind
}

export function hasOpenRefund(payment) {
  return payment.hasPendingRefund || payment.refunds?.some(r => ['PENDING', 'UNKNOWN'].includes(r.status))
}

export function hasRefundInfo(payment) {
  return payment.refundDueVnd === null || payment.refundDueVnd > 0 || payment.refundedAmountVnd > 0 ||
    Boolean(payment.remainingRefundVnd || payment.refundReason || hasOpenRefund(payment) || payment.refunds?.length)
}

export function paymentState(payment) {
  const { status, allocationStatus, remainingRefundVnd, refundedAmountVnd } = payment
  const state = getPaymentDisplayStatus(status, allocationStatus)
  if (status !== 'SUCCEEDED' || allocationStatus === 'UNRESOLVED') return state
  if (remainingRefundVnd < 0) return 'OVER_REFUNDED'
  if (hasOpenRefund(payment)) return 'REFUNDING'
  if (remainingRefundVnd > 0) {
    return payment.refunds?.at(-1)?.status === 'FAILED' ? 'REFUND_FAILED' : 'REFUND_DUE'
  }
  if (refundedAmountVnd > 0) {
    return refundedAmountVnd === payment.receivedAmountVnd ? 'REFUNDED' : 'PARTIALLY_REFUNDED'
  }
  return state
}

export function orderState({ payments, totalPaidVnd, depositPaid, balancePaid }) {
  // A retry must not hide a pending refund or an unresolved receipt from an earlier attempt.
  const attention = payments.find(p => p.status === 'UNKNOWN' || p.allocationStatus === 'UNRESOLVED') ??
    payments.find(p => hasOpenRefund(p) || p.remainingRefundVnd) ??
    payments.find(p => ['CREATED', 'PENDING'].includes(p.status))
  if (attention) return paymentState(attention)

  const refunded = payments.reduce((sum, p) => sum + p.refundedAmountVnd, 0)
  if (refunded > 0) return refunded === totalPaidVnd ? 'REFUNDED' : 'PARTIALLY_REFUNDED'
  const latest = payments[0]
  if (latest?.allocationStatus === 'APPLIED') {
    if (depositPaid && balancePaid) return 'PAID_IN_FULL'
    if (depositPaid) return 'DEPOSIT_PAID'
  }
  return latest ? paymentState(latest) : 'NO_PAYMENT'
}
