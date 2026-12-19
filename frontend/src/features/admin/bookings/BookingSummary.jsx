import { Link } from 'react-router-dom'
import {
  AirVent, CalendarCheck2, CircleCheck, CircleSlash, CircleX, Clock, CreditCard,
  Brush, Droplets, GraduationCap, Hammer, House, Sofa, Sparkles, TimerOff, Truck, WashingMachine, Zap,
} from 'lucide-react'
import { statusLabel } from '../dashboard/dashboard'

function WorkingIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9.6" fill="none" stroke="currentColor" strokeWidth="2" />
      <path fill="currentColor" d="M12 5a7 7 0 0 1 0 14z" />
    </svg>
  )
}

const indicators = {
  PENDING_PROVIDER: [Clock, 'wait'],
  PENDING_DEPOSIT: [CreditCard, 'wait'],
  CONFIRMED: [CalendarCheck2, 'active'],
  IN_PROGRESS: [WorkingIcon, 'active'],
  COMPLETED: [CircleCheck, 'done'],
  CANCELLED: [CircleSlash, 'closed'],
  REJECTED: [CircleX, 'closed'],
  EXPIRED: [TimerOff, 'closed'],
}

export function BookingStatus({ status }) {
  const [Icon, tone] = indicators[status] ?? [null, 'closed']
  return (
    <span className={'bk-status bk-' + tone}>
      {Icon && <Icon aria-hidden="true" />}
      {statusLabel(status) || '—'}
    </span>
  )
}

// Bản tóm tắt đơn chỉ có tên dịch vụ tại lúc đặt, không có biểu tượng danh mục.
const serviceIcons = [
  [/điều hòa|điều hoà|máy lạnh/i, AirVent], [/máy giặt/i, WashingMachine],
  [/gia sư/i, GraduationCap], [/giặt sofa|giặt thảm/i, Brush],
  [/nội thất|sofa/i, Sofa], [/chuyển nhà/i, Truck], [/vệ sinh|dọn/i, Sparkles],
  [/nước/i, Droplets], [/điện/i, Zap], [/lắp|sửa/i, Hammer],
]

export function Service({ row, linkCode = false }) {
  const name = row.service?.serviceTitleSnapshot || '—'
  const Icon = serviceIcons.find(([pattern]) => pattern.test(name))?.[1] ?? House
  return (
    <span className="bk-service">
      <span className="bk-art"><Icon size={20} aria-hidden="true" /></span>
      <span className="min-w-0"><strong className="block truncate" title={name}>{name}</strong>
        <small>
          {linkCode ? (
            <Link to={'/admin/bookings/' + row.id} onClick={event => event.stopPropagation()}
              aria-label={'Chi tiết đơn ' + row.bookingCode}>{row.bookingCode}</Link>
          ) : row.bookingCode}
        </small>
      </span>
    </span>
  )
}
