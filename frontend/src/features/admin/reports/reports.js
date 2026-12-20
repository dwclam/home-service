import {
  exportCompletedBookingsCsv, exportMoneyTransactionsCsv,
  getCompletedBookingsReport, getMoneyTransactionsReport,
} from '../operationsApi'
import { presetRange } from '../dashboard/dashboard'

export const bookings = {
  key: 'completed-bookings',
  label: 'Đơn hoàn thành',
  basis: 'Theo ngày hoàn thành',
  item: 'đơn',
  filter: 'Đối soát',
  options: { ALL: 'Tất cả trạng thái', DRAFT: 'Chờ đối soát', ON_HOLD: 'Tạm giữ', FINALIZED: 'Đã chốt' },
  metrics: {
    count: 'Số đơn', totalAmountVnd: 'Giá trị đơn',
    platformFeeVnd: 'Hoa hồng đã chốt', providerDueVnd: 'Phần đối tác đã chốt',
  },
  load: getCompletedBookingsReport,
  exportCsv: exportCompletedBookingsCsv,
}

export const cash = {
  key: 'money-transactions',
  label: 'Dòng tiền',
  basis: 'Theo ngày giao dịch thành công',
  item: 'giao dịch',
  filter: 'Loại giao dịch',
  options: { ALL: 'Tất cả giao dịch', PAYMENT: 'Khách thanh toán', REFUND: 'Hoàn tiền khách', PAYOUT: 'Chi trả đối tác' },
  metrics: {
    count: 'Số giao dịch', collectedVnd: 'Khách thanh toán',
    refundedVnd: 'Đã hoàn khách', paidVnd: 'Đã chi đối tác',
  },
  load: getMoneyTransactionsReport,
  exportCsv: exportMoneyTransactionsCsv,
}

export const defaultSize = 7
export const pageSizes = [defaultSize, 15, 30].map(size => [size, String(size)])

export function initialFilters() {
  return { range: presetRange('MONTH'), settlementStatus: 'ALL', provider: null, type: 'ALL' }
}

// Danh sách, số tổng và CSV luôn dùng chung điều kiện, chỉ danh sách có phân trang.
export function reportParams(report, { range: { from, to }, settlementStatus, provider, type }) {
  return report === bookings
    ? { from, to, settlementStatus, providerId: provider?.id }
    : { from, to, type }
}

export function reportRange(preset) {
  if (preset !== 'LAST_MONTH') return presetRange(preset)
  const date = new Date(presetRange('MONTH').from)
  date.setUTCDate(0)
  const to = date.toISOString().slice(0, 10)
  return { preset, from: to.slice(0, 8) + '01', to }
}

const timestamp = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function reportTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const { day, month, year, hour, minute } = Object.fromEntries(
    timestamp.formatToParts(date).map(part => [part.type, part.value])
  )
  return day + '/' + month + '/' + year + ' · ' + hour + ':' + minute
}
