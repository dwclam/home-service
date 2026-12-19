import {
  GATEWAY_EVENT_STATUS_CONFIG,
  PAYMENT_DISPLAY_STATUS_CONFIG,
  parseAdminPaymentStatusFilter,
} from '../../../constants/status'

const labels = config => Object.fromEntries(
  Object.entries(config).map(([key, { label }]) => [key, label])
)

export const paymentLabels = labels(PAYMENT_DISPLAY_STATUS_CONFIG)
export const eventLabels = labels(GATEWAY_EVENT_STATUS_CONFIG)
export const kindLabels = { DEPOSIT: 'Tiền cọc', BALANCE: 'Phần còn lại' }
export const allTime = { preset: 'ALL' }
export const defaultOptions = { status: 'ALL', kind: 'ALL', range: allTime }
export const initialFilters = { ...defaultOptions, keyword: '', orphanOnly: false, page: 0, size: 8 }

export function canReprocess(event) {
  return Boolean(event.id) && event.eventType === 'PAYMENT' && event.processingStatus !== 'APPLIED'
}

export function buildListParams(filters, events, quickFilter) {
  const { keyword, status, kind, range, page, size, orphanOnly } = filters
  const common = { keyword, page, size }
  if (events) {
    return {
      ...common, processingStatus: status, eventType: kind, orphanOnly,
      receivedFrom: range.from, receivedTo: range.to,
    }
  }
  return {
    ...common, ...parseAdminPaymentStatusFilter(status), kind,
    createdFrom: range.from, createdTo: range.to,
    needsAttention: quickFilter === 'needsAttention',
    pendingRefundObligation: quickFilter === 'pendingRefundObligation',
  }
}

export function refundInfo(row) {
  const { refundDueVnd: due, refundedAmountVnd: refunded, hasPendingRefund, refundBankAccountSubmitted } = row
  const remaining = due == null ? null : due - (refunded ?? 0)
  let note = ''
  if (hasPendingRefund) note = 'Đã lập lệnh'
  else if (remaining < 0) note = 'Hoàn vượt nghĩa vụ'
  else if (remaining === 0 && due > 0) note = 'Đã hoàn đủ'
  else if (remaining > 0) note = refundBankAccountSubmitted ? 'Đã có tài khoản' : 'Chờ tài khoản'
  return { remaining, note }
}

export const shortRef = ref => ref?.length > 18 ? ref.slice(0, 5) + '…' + ref.slice(-10) : ref || '—'
