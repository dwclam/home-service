import { BOOKING_STATUS } from '../../../constants/status'
import { formatDateVi, formatTimeVi, formatWeekdayAndDayMonthVi, toLocalDateInputValue } from '../../../lib/date'
import { BOOKING_TIMELINE_THEME } from '../utils/availabilityTimeline'

export function startOfDay(date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset)
}

export function dayLabel(date, today) {
  const { weekday, dayMonth } = formatWeekdayAndDayMonthVi(date)
  const key = toLocalDateInputValue(date)
  if (key === toLocalDateInputValue(today)) return 'Hôm nay, ' + dayMonth
  if (key === toLocalDateInputValue(startOfDay(today, 1))) return 'Ngày mai, ' + dayMonth
  return weekday + ', ' + dayMonth
}

export function appointmentTime({ startsAt, endsAt }, today) {
  const sameDay = toLocalDateInputValue(startsAt) === toLocalDateInputValue(endsAt)
  const endDate = sameDay ? '' : ' (' + formatDateVi(endsAt).slice(0, 5) + ')'
  return dayLabel(startsAt, today) + ' · ' + formatTimeVi(startsAt) + ' – ' + formatTimeVi(endsAt) + endDate
}

export function responseDeadline(booking, now) {
  if (booking.status !== BOOKING_STATUS.PENDING_PROVIDER || !booking.requestExpiresAt) return null
  const deadline = new Date(booking.requestExpiresAt)
  const today = toLocalDateInputValue(deadline) === toLocalDateInputValue(now)
  return {
    expired: deadline <= now,
    label: formatTimeVi(deadline) + (today ? '' : ' · ' + formatDateVi(deadline)),
  }
}

// Dùng cùng trạng thái và khoảng [from, to) với Lịch làm việc, kể cả lịch qua nửa đêm.
export function groupAppointments(sunday, bookings) {
  const appointments = bookings.filter(booking => BOOKING_TIMELINE_THEME[booking.status])
  return Array.from({ length: 7 }, (_, index) => {
    const date = startOfDay(sunday, index)
    const end = startOfDay(date, 1)
    return {
      date,
      visits: appointments.filter(booking =>
        Date.parse(booking.startsAt) < end && Date.parse(booking.endsAt) > date
      ),
    }
  })
}
