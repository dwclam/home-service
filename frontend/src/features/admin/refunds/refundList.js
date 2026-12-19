import { ADMIN_REFUND_STATUS_CONFIG } from '../../../constants/status'
import { getAdminPayments } from '../paymentReconciliationApi'
import { getAdminRefunds } from '../refundApi'
import { allTime } from '../payments/paymentList'

export const refundLabels = Object.fromEntries(
  Object.entries(ADMIN_REFUND_STATUS_CONFIG).map(([key, { label }]) => [key, label])
)
export const accountLabels = { READY: 'Đã có tài khoản', WAIT: 'Chờ tài khoản' }
export const accountState = payment => payment.refundBankAccountSubmitted ? 'READY' : 'WAIT'
export const emptyOptions = { status: 'ALL', range: allTime, bookingId: '', paymentTransactionId: '' }
export const initialFilters = { ...emptyOptions, keyword: '', page: 0, size: 8 }

export function refundCustomer({ customerDisplayName, customerEmail }) {
  const name = customerDisplayName || customerEmail || '—'
  return { name, email: customerEmail === name ? null : customerEmail }
}

export function maskedAccount(value) {
  if (!value) return '—'
  const suffix = value.match(/[*•]\s*([a-zA-Z0-9]{4})$/)?.[1]
  return suffix ? '•••• ' + suffix : '••••'
}

// API khoản phải hoàn gồm cả giao dịch đã có lệnh mở. Lọc trước khi chia trang
// để không bỏ sót giao dịch phía sau hoặc hiển thị một trang trống ở giữa.
async function getWaitingPayments(params, signal) {
  const rows = new Map()
  let page = 0
  let result
  do {
    result = await getAdminPayments({ ...params, pendingRefundObligation: true, page, size: 100 }, { signal })
    for (const payment of result.items) {
      if (!payment.hasPendingRefund) rows.set(payment.id, payment)
    }
    page++
  } while (page < result.totalPages && result.items.length && !signal.aborted)
  return Array.from(rows.values())
}

function waitingPage(payments, { status, size, page }) {
  const rows = status === 'ALL' ? payments : payments.filter(row => accountState(row) === status)
  const totalPages = Math.ceil(rows.length / size)
  const current = Math.max(0, Math.min(page, totalPages - 1))
  const start = current * size
  return { items: rows.slice(start, start + size), totalElements: rows.length, totalPages, size, page: current }
}

export function refundQuery(queue, filters) {
  const { keyword, bookingId, paymentTransactionId, status, range, page, size } = filters
  if (queue) {
    const params = { keyword, bookingId, createdFrom: range.from, createdTo: range.to }
    return {
      queryKey: ['admin', 'refund-queue', params],
      queryFn: ({ signal }) => getWaitingPayments(params, signal),
      select: payments => waitingPage(payments, filters),
    }
  }
  const params = {
    keyword, bookingId, paymentTransactionId, status, page, size,
    requestedFrom: range.from, requestedTo: range.to,
  }
  return {
    queryKey: ['admin', 'refunds', params],
    queryFn: ({ signal }) => getAdminRefunds(params, { signal }),
  }
}
