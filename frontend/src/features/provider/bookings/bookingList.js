import { BOOKING_STATUS } from '../../../constants/status'
import { formatDateVi, formatTimeVi, parseLocalDateKey, toLocalDateInputValue } from '../../../lib/date'
import { startOfDay } from '../dashboard/schedule'

export const mainStatuses = [
  BOOKING_STATUS.PENDING_PROVIDER, BOOKING_STATUS.PENDING_DEPOSIT,
  BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.IN_PROGRESS, BOOKING_STATUS.COMPLETED,
]
export const statuses = [
  'ALL', ...mainStatuses, BOOKING_STATUS.CANCELLED, BOOKING_STATUS.REJECTED, BOOKING_STATUS.EXPIRED,
]

export function preset(key) {
  const today = new Date()
  const year = today.getFullYear()
  const month = today.getMonth()
  const monday = startOfDay(today, 1 - (today.getDay() || 7))
  const ranges = {
    TODAY: ['Hôm nay', today, today],
    THIS_WEEK: ['Tuần này', monday, startOfDay(monday, 6)],
    THIS_MONTH: ['Tháng này', new Date(year, month, 1), new Date(year, month + 1, 0)],
    ALL: ['Tất cả ngày', null, null],
  }
  const [label, from, to] = ranges[key]
  return { key, label, from: toLocalDateInputValue(from), to: toLocalDateInputValue(to) }
}

// API lấy các lịch giao với [from, to), nên tính đến đầu ngày kế tiếp.
export function bookingRange(range) {
  if (!range.from || !range.to) return {}
  return {
    from: parseLocalDateKey(range.from).toISOString(),
    to: startOfDay(parseLocalDateKey(range.to), 1).toISOString(),
  }
}

export function scheduleText(booking, now) {
  const { startsAt, endsAt, durationMinutes } = booking
  if (!startsAt) return { day: '—', time: '—' }
  const end = endsAt || new Date(Date.parse(startsAt) + (durationMinutes || 60) * 60_000)
  const dayKey = toLocalDateInputValue(startsAt)
  const today = toLocalDateInputValue(now)
  const tomorrow = toLocalDateInputValue(startOfDay(now, 1))
  const date = formatDateVi(startsAt)
  const relative = dayKey === today ? 'Hôm nay' : dayKey === tomorrow ? 'Ngày mai' : ''
  return {
    day: relative ? relative + ', ' + date.slice(0, 5) : date,
    time: formatTimeVi(startsAt) + ' – ' + formatTimeVi(end),
    nextDay: toLocalDateInputValue(end) !== dayKey,
  }
}

export function dueAt(booking) {
  if (booking.status === BOOKING_STATUS.PENDING_PROVIDER) return booking.requestExpiresAt
  if (booking.status === BOOKING_STATUS.PENDING_DEPOSIT) return booking.depositDueAt
  return null
}

export function countdown(booking, now) {
  const due = dueAt(booking)
  if (!due) return null
  const seconds = Math.floor((Date.parse(due) - now) / 1000)
  if (!Number.isFinite(seconds)) return null
  const action = booking.status === BOOKING_STATUS.PENDING_PROVIDER ? 'phản hồi' : 'đặt cọc'
  const clock = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
  return {
    expired: seconds <= 0,
    urgent: seconds <= 180,
    label: seconds <= 0 ? 'Hết hạn ' + action : 'Còn ' + clock + ' để ' + action,
    title: 'Hạn ' + action + ' lúc ' + formatTimeVi(due) + ' ngày ' + formatDateVi(due),
  }
}
