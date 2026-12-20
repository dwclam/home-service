import { Link } from 'react-router-dom'
import { ArrowUpRight, MapPin, MessageSquare, Phone } from 'lucide-react'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { BOOKING_STATUS, BOOKING_STATUS_CONFIG } from '../../../constants/status'
import { formatVndShort } from '../utils/availabilityTimeline'
import { countdown, scheduleText } from './bookingList'

function BookingCode({ booking, open }) {
  return (
    <button className="pbk-code" title="Xem chi tiết đơn" onClick={() => open('DETAIL', booking)}>
      {booking.bookingCode} <ArrowUpRight size={13} />
    </button>
  )
}

function Appointment({ schedule }) {
  return (
    <div className="pbk-time">
      <strong>{schedule.time}{schedule.nextDay && <sup> +1</sup>}</strong>
      <span>{schedule.day}</span>
    </div>
  )
}

function Recipient({ booking }) {
  const { recipientName, recipientPhone, addressLine, ward, city } = booking
  const address = [addressLine, ward, city].filter(Boolean).join(', ')
  return (
    <div className="pbk-recipient">
      <div>
        <span className="truncate">{recipientName || 'Khách hàng'}</span>
        {recipientPhone && <a href={'tel:' + recipientPhone}><Phone size={13} />{recipientPhone}</a>}
      </div>
      {address && (
        <div className="pbk-address"><MapPin size={14} /><span title={address} className="truncate">{address}</span></div>
      )}
    </div>
  )
}

function Progress({ booking, due, early }) {
  return (
    <div className="pbk-progress">
      <StatusBadge status={booking.status} configMap={BOOKING_STATUS_CONFIG} />
      {due && <small title={due.title} className={due.urgent ? 'text-red-700' : ''}>{due.label}</small>}
      {booking.status === BOOKING_STATUS.CONFIRMED && booking.startsAt && (
        <small>{early ? 'Chưa đến giờ hẹn' : 'Có thể bắt đầu'}</small>
      )}
    </div>
  )
}

function Actions({ booking, actions, due, early }) {
  const { open, busyId } = actions
  const busy = busyId != null
  const pending = booking.status === BOOKING_STATUS.PENDING_PROVIDER
  const starting = booking.status === BOOKING_STATUS.CONFIRMED
  const cancellable = starting || booking.status === BOOKING_STATUS.PENDING_DEPOSIT
  const working = booking.status === BOOKING_STATUS.IN_PROGRESS

  return (
    <div className="pbk-actions">
      <Link className="pbk-chat" to={'/provider/messages?bookingId=' + booking.id}
        aria-label={'Nhắn tin với ' + (booking.recipientName || 'khách hàng')} title="Nhắn tin với khách hàng">
        <MessageSquare size={17} />
      </Link>
      {pending && (
        <>
          <button className="pbk-action pbk-negative" disabled={busy || due?.expired}
            onClick={() => open('REJECT', booking)}>Từ chối</button>
          <button className="pbk-action pbk-primary" disabled={busy || due?.expired}
            onClick={() => open('ACCEPT', booking)}>Chấp nhận</button>
        </>
      )}
      {cancellable && (
        <button className="pbk-action pbk-negative" disabled={busy} onClick={() => open('CANCEL', booking)}>Hủy đơn</button>
      )}
      {starting && (
        <button className="pbk-action pbk-primary" disabled={busy || early}
          title={early ? 'Chỉ có thể bắt đầu từ giờ hẹn' : undefined}
          onClick={() => open('START', booking)}>Bắt đầu</button>
      )}
      {working && (
        <button className="pbk-action pbk-primary" disabled={busy}
          onClick={() => open('COMPLETE', booking)}>Hoàn thành</button>
      )}
      {!pending && !starting && !working && (
        <button className="pbk-action" onClick={() => open('DETAIL', booking)}>Chi tiết</button>
      )}
    </div>
  )
}

function BookingRow({ booking, now, actions, table }) {
  const schedule = scheduleText(booking, now)
  const due = countdown(booking, now)
  const early = booking.status === BOOKING_STATUS.CONFIRMED && Date.parse(booking.startsAt) > now
  const code = <BookingCode booking={booking} open={actions.open} />
  const title = <strong className="pbk-service" title={booking.serviceTitle}>{booking.serviceTitle}</strong>
  const appointment = <Appointment schedule={schedule} />
  const recipient = <Recipient booking={booking} />
  const amount = <span className="pbk-price">{formatVndShort(booking.totalAmountVnd)}</span>
  const progress = <Progress booking={booking} due={due} early={early} />
  const buttons = <Actions booking={booking} due={due} early={early} actions={actions} />

  function showDetail(event) {
    if (event.target.closest('a, button') || window.getSelection()?.toString()) return
    actions.open('DETAIL', booking)
  }

  if (table) {
    return (
      <tr onClick={showDetail}>
        <td>{code}{title}</td>
        <td>{appointment}</td>
        <td>{recipient}</td>
        <td>{amount}</td>
        <td>{progress}</td>
        <td>{buttons}</td>
      </tr>
    )
  }

  return (
    <article className="pbk-card" onClick={showDetail}>
      <div className="pbk-when">{appointment}{code}</div>
      <div className="pbk-info">{title}{recipient}</div>
      {progress}
      <div className="pbk-end">{amount}{buttons}</div>
    </article>
  )
}

export function BookingList({ items, now, actions, table }) {
  const rows = items.map(booking => (
    <BookingRow key={booking.id} booking={booking} now={now} actions={actions} table={table} />
  ))

  if (!table) return <div>{rows}</div>

  return (
    <div className="pbk-table" role="region" aria-label="Bảng đơn đặt lịch" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th>Đơn / Dịch vụ</th>
            <th>Lịch hẹn</th>
            <th>Người nhận / Địa chỉ</th>
            <th>Giá trị</th>
            <th>Trạng thái</th>
            <th>Thao tác</th>
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  )
}
