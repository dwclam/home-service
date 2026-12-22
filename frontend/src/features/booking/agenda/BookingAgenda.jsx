import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronRight, Loader2, MessageCircle, Star, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { ServiceIcon } from '../../../components/customer/ServiceIcon'
import { StaggerItem } from '../../../components/motion/MotionPrimitives'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { BOOKING_STATUS_CONFIG } from '../../../constants/status'
import { openCustomerConversation } from '../../chat/customerChatApi'
import { money } from '../../payment/history/paymentDisplay'
import { evaluateCancellationPolicy } from '../api'

const zone = 'Asia/Ho_Chi_Minh'
const day = new Intl.DateTimeFormat('vi-VN', { timeZone: zone, day: '2-digit', month: '2-digit', year: 'numeric' })
const weekday = new Intl.DateTimeFormat('vi-VN', { timeZone: zone, weekday: 'long' })
const time = new Intl.DateTimeFormat('vi-VN', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const oneDay = 86400000

function groupByAppointmentDay(bookings, now) {
  const today = day.format(now)
  const tomorrow = day.format(now + oneDay)
  const groups = new Map()
  for (const booking of bookings) {
    const start = Date.parse(booking.startsAt)
    const date = day.format(start)
    if (!groups.has(date)) {
      groups.set(date, {
        date,
        shortDate: date.slice(-4) === today.slice(-4) ? date.slice(0, 5) : date,
        label: date === today ? 'Hôm nay' : date === tomorrow ? 'Ngày mai' : weekday.format(start),
        isToday: date === today,
        bookings: [],
      })
    }
    groups.get(date).bookings.push(booking)
  }
  return Array.from(groups.values())
}

function deadline(iso) {
  const at = Date.parse(iso)
  return time.format(at) + ' · ' + day.format(at).slice(0, 5)
}

function countdown(seconds) {
  const mm = Math.floor(seconds / 60)
  const ss = String(seconds % 60).padStart(2, '0')
  return 'Còn ' + String(mm).padStart(2, '0') + ':' + ss
}

function AppointmentStatus({ booking, due, now }) {
  const { status, depositDueAt, requestExpiresAt } = booking
  const deposit = status === 'PENDING_DEPOSIT'
  const expiresAt = deposit ? depositDueAt : status === 'PENDING_PROVIDER' ? requestExpiresAt : null
  const seconds = Math.ceil((Date.parse(expiresAt) - now) / 1000)
  const expired = seconds <= 0
  const depositExpired = (deposit && expired) || (status === 'EXPIRED' && depositDueAt)
  const overdue = status === 'COMPLETED' && Date.parse(due?.dueAt) < now
  return (
    <div className="agenda-status">
      <StatusBadge configMap={BOOKING_STATUS_CONFIG} status={expired ? 'EXPIRED' : status}
        customLabel={depositExpired ? 'Hết hạn đặt cọc' : expired ? 'Hết hạn phản hồi' : ''} className="ph-state" />
      {seconds > 0 && (
        <small className={seconds <= 180 ? 'text-red-700' : ''}>
          <span className="sr-only">{deposit ? 'Hạn đặt cọc' : 'Hạn đối tác phản hồi'} · </span>
          {countdown(seconds)}
        </small>
      )}
      {status === 'COMPLETED' && due && (
        <small className={overdue ? 'text-red-700 font-medium' : ''}>
          {due.dueAt ? (overdue ? 'Quá hạn ' : 'Hạn trả ') + deadline(due.dueAt) : 'Còn phải trả'}
        </small>
      )}
    </div>
  )
}

function ChatButton({ booking }) {
  const [opening, setOpening] = useState(false)
  const navigate = useNavigate()
  async function openChat() {
    setOpening(true)
    try {
      const conversation = await openCustomerConversation({ providerId: booking.providerId, bookingId: booking.id })
      navigate('/customer/messages/' + conversation.id, {
        state: { bookingContext: { bookingId: booking.id, bookingCode: booking.bookingCode || '' } },
      })
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Không thể mở cuộc trò chuyện với nhà cung cấp lúc này.')
    } finally {
      setOpening(false)
    }
  }

  return (
    <button className="agenda-action" disabled={opening} onClick={openChat}>
      {opening ? <Loader2 className="animate-spin" size={16} /> : <MessageCircle size={16} />}Nhắn tin
    </button>
  )
}

function PayButton({ due }) {
  const navigate = useNavigate()
  const deposit = due.status === 'PENDING_DEPOSIT'
  return (
    <button className={'ph-btn agenda-pay' + (deposit ? ' ph-primary' : '')}
      aria-label={(deposit ? 'Thanh toán cọc ' : 'Thanh toán 70% còn lại ') + money(due.amountVnd)}
      onClick={() => navigate('/customer/bookings/' + due.bookingId + (deposit ? '#deposit' : '#balance'))}>
      {deposit ? 'Đặt cọc ' : 'Trả '}{money(due.amountVnd)}
    </button>
  )
}

function ReviewButton({ booking }) {
  const navigate = useNavigate()
  return (
    <button className="agenda-action" onClick={() => navigate('/customer/bookings/' + booking.id + '#review')}>
      <Star size={16} />Đánh giá
    </button>
  )
}

function AppointmentDialog({ booking, due, now, onClose, onCancel }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  const { status, startsAt, endsAt, providerId, providerName } = booking
  const expiry = status === 'PENDING_DEPOSIT' ? booking.depositDueAt : status === 'PENDING_PROVIDER' ? booking.requestExpiresAt : null
  const canCancel = evaluateCancellationPolicy(booking, new Date(now)).canCancel && !(Date.parse(expiry) <= now)
  const start = Date.parse(startsAt)
  const address = [booking.addressLine, booking.ward, booking.city].filter(Boolean).join(', ')

  return (
    <dialog ref={ref} className="ph-dialog" aria-labelledby="agenda-title" onCancel={onClose}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <div>
        <header>
          <h2 id="agenda-title" className="font-semibold">Thông tin lịch hẹn</h2>
          <button className="ph-icon-btn" onClick={onClose} aria-label="Đóng"><X size={18} /></button>
        </header>
        <div className="agenda-details">
          <div className="grid gap-1.5 text-center justify-items-center">
            <ServiceIcon title={booking.serviceTitle} />
            <h3 className="ph-service">{booking.serviceTitle}</h3>
            {providerId ? <Link className="ph-link" to={'/providers/' + providerId}>{providerName}</Link> : providerName}
            <AppointmentStatus booking={booking} due={due} now={now} />
          </div>
          <dl>
            <dt>Lịch hẹn</dt><dd>{time.format(start)} – {time.format(Date.parse(endsAt))} · {day.format(start)}</dd>
            <dt>Mã đơn</dt><dd>{booking.bookingCode}</dd>
            <dt>Địa chỉ</dt><dd>{address || '—'}</dd>
            <dt>Giá trị đơn</dt><dd>{money(booking.totalAmountVnd)}</dd>
            <dt>Tiền cọc 30%</dt><dd>{money(booking.depositAmountVnd)}</dd>
            {due && status === 'COMPLETED' && <><dt>Còn phải trả</dt><dd>{money(due.amountVnd)}</dd></>}
          </dl>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {canCancel && <button className="font-medium text-red-700" onClick={() => onCancel(booking)}>Hủy đơn</button>}
            {providerId && <ChatButton booking={booking} />}
            {status === 'COMPLETED' && <ReviewButton booking={booking} />}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Link className="ph-btn" to={'/customer/bookings/' + booking.id}>Chi tiết đơn</Link>
            {due && <PayButton due={due} />}
          </div>
        </div>
      </div>
    </dialog>
  )
}

function Appointment({ booking, due, now, highlighted, onCancel, children }) {
  const [open, setOpen] = useState(false)
  const canMessage = booking.providerId && !['REJECTED', 'CANCELLED', 'EXPIRED'].includes(booking.status)
  return (
    <article className={'agenda-row' + (highlighted ? ' is-highlighted' : '')}>
      {children}
      <div className="agenda-time">
        <time dateTime={booking.startsAt}>{time.format(Date.parse(booking.startsAt))}</time>
        <time dateTime={booking.endsAt}>{time.format(Date.parse(booking.endsAt))}</time>
      </div>
      <ServiceIcon title={booking.serviceTitle} />
      <div className="ph-desc">
        <button className="ph-service agenda-open" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          <span className="agenda-title">{booking.serviceTitle || 'Đơn đặt lịch'}</span>
          <span className="sr-only"> · {booking.bookingCode}</span>
        </button>
        <span className="ph-meta">{booking.providerName}</span>
      </div>
      <AppointmentStatus booking={booking} due={due} now={now} />
      <div className="agenda-cta">
        {due ? <PayButton due={due} />
          : booking.status === 'COMPLETED' ? <ReviewButton booking={booking} />
            : canMessage ? <ChatButton booking={booking} />
              : <Link className="ph-link" to={'/customer/bookings/' + booking.id}>Chi tiết</Link>}
      </div>
      <ChevronRight className="agenda-arrow" size={17} aria-hidden="true" />
      {open && (
        <AppointmentDialog booking={booking} due={due} now={now} onClose={() => setOpen(false)}
          onCancel={order => { setOpen(false); onCancel(order) }} />
      )}
    </article>
  )
}

export function BookingAgenda({ bookings, dues, now, onCancel }) {
  const { state } = useLocation()
  const byBooking = new Map(dues.map(item => [item.bookingId, item]))
  return groupByAppointmentDay(bookings, now).map(({ date, shortDate, label, isToday, bookings: items }, index) => {
    const stamp = (
      <>
        <strong className={shortDate === date ? 'agenda-date-with-year' : undefined}>{shortDate}</strong>
        <span>{label}</span>
      </>
    )
    return (
      <StaggerItem key={date} index={index} stepMs={28} className="agenda-group">
        <h2 className="agenda-day" aria-label={label + ', ' + shortDate} aria-current={isToday ? 'date' : undefined}>
          {stamp}
        </h2>
        <div>
          {items.map(booking => (
            <Appointment key={booking.id} booking={booking} due={byBooking.get(booking.id)} now={now}
              highlighted={String(state?.highlightBookingId) === String(booking.id)} onCancel={onCancel}>
              <span className="agenda-mobile-date" aria-hidden="true">{stamp}</span>
            </Appointment>
          ))}
        </div>
      </StaggerItem>
    )
  })
}
