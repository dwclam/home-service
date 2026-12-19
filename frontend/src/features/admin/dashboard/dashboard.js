import { formatDateVi } from '../../../lib/date'
import { BOOKING_STATUS_CONFIG } from '../../../constants/status'

const vnd = new Intl.NumberFormat('vi-VN')
export const money = amount => amount == null || !Number.isFinite(Number(amount)) ? '—' : vnd.format(amount) + '\u00a0đ'
export const statuses = Object.keys(BOOKING_STATUS_CONFIG)
export const statusLabel = status => BOOKING_STATUS_CONFIG[status]?.label ?? status

export const presets = {
  ALL: 'Toàn thời gian', TODAY: 'Hôm nay', '7D': '7 ngày qua',
  '30D': '30 ngày qua', MONTH: 'Tháng này',
}

// UC32 tính theo ngày Việt Nam, kể cả khi trình duyệt ở múi giờ khác.
export function presetRange(preset) {
  if (preset === 'ALL') return { preset }
  const to = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
  const start = new Date(to)
  if (preset === 'MONTH') start.setUTCDate(1)
  if (preset === '7D') start.setUTCDate(start.getUTCDate() - 6)
  if (preset === '30D') start.setUTCDate(start.getUTCDate() - 29)
  return { preset, from: start.toISOString().slice(0, 10), to }
}

export function rangeLabel({ from, to }) {
  if (!from && !to) return presets.ALL
  if (!from) return 'Đến ' + formatDateVi(to)
  if (!to) return 'Từ ' + formatDateVi(from)
  if (from === to) return formatDateVi(from)
  return formatDateVi(from) + ' – ' + formatDateVi(to)
}

// Bộ lọc danh sách đơn nhận Instant và bao gồm cả hai đầu mút.
export function bookingDates({ from, to }) {
  return {
    dateFilterType: 'CREATED_AT',
    from: from && from + 'T00:00:00+07:00',
    to: to && to + 'T23:59:59.999999+07:00',
  }
}
