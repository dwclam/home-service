import { Link } from 'react-router-dom'
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, CircleCheck, Clock3, MapPin } from 'lucide-react'
import { BOOKING_STATUS, BOOKING_STATUS_CONFIG } from '../../../constants/status'
import { formatDateVi, formatTimeVi, formatWeekdayAndDayMonthVi } from '../../../lib/date'
import { formatVndShort } from '../utils/availabilityTimeline'
import { appointmentTime, dayLabel, groupAppointments, responseDeadline, startOfDay } from './schedule'

function PanelState({ query, children }) {
  if (query.isPending) return <div className="np-empty" role="status">Đang tải…</div>
  if (query.isError && !query.data) {
    return (
      <div className="np-empty" role="alert">
        Không tải được danh sách đơn.
        <button className="np-link" onClick={() => query.refetch()}>Thử lại</button>
      </div>
    )
  }
  return children
}

function Appointment({ booking, onOpen }) {
  const { startsAt, endsAt, serviceTitle, recipientName, ward, city, status } = booking
  const live = status === BOOKING_STATUS.IN_PROGRESS
  const completed = status === BOOKING_STATUS.COMPLETED
  const Icon = completed ? CircleCheck : live ? Clock3 : CalendarDays
  return (
    <button className="np-visit" data-live={live} data-completed={completed} onClick={() => onOpen(booking)}>
      <span><time dateTime={startsAt}>{formatTimeVi(startsAt)}</time><small>{formatTimeVi(endsAt)}</small></span>
      <span className="np-rail" />
      <span>
        <b className="truncate">{serviceTitle}</b>
        <small className="truncate">{[recipientName, ward || city].filter(Boolean).join(' · ')}</small>
      </span>
      <span className="np-state"><Icon />{live ? 'Đang làm' : BOOKING_STATUS_CONFIG[status].label}</span>
    </button>
  )
}

export function AppointmentCalendar({ calendar, sunday, selected, setPicked, now, onOpen }) {
  const days = groupAppointments(sunday, calendar.data ?? [])
  const { visits } = days[selected.getDay()]
  const backToToday = () => setPicked(null)
  return (
    <section className="np-box" aria-label="Lịch hẹn">
      <div className="np-cap">
        <h2>Lịch hẹn</h2>
        <div className="np-period">
          <button className="np-icon" aria-label="Ngày trước" onClick={() => setPicked(startOfDay(selected, -1))}>
            <ChevronLeft size={16} />
          </button>
          <button className="np-when" title="Về hôm nay" onClick={backToToday}>{dayLabel(selected, now)}</button>
          <button className="np-icon" aria-label="Ngày sau" onClick={() => setPicked(startOfDay(selected, 1))}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="np-week" role="group" aria-label="Chọn ngày">
        {days.map(({ date, visits: jobs }) => (
          <button key={date.getTime()} aria-pressed={selected.getDay() === date.getDay()}
            aria-label={dayLabel(date, now) + (calendar.data ? ', ' + jobs.length + ' lịch hẹn' : '')}
            data-jobs={jobs.length > 0} onClick={() => setPicked(date)}>
            {formatWeekdayAndDayMonthVi(date).weekday}
            <b>{String(date.getDate()).padStart(2, '0')}</b>
          </button>
        ))}
      </div>
      <div key={selected.toDateString()} className="np-items" aria-live="polite">
        <PanelState query={calendar}>
          {visits.length ? visits.map(booking => (
            <Appointment key={booking.id} booking={booking} onOpen={onOpen} />
          )) : (
            <div className="np-empty">
              <CalendarDays />
              <b>Chưa có lịch hẹn ngày {formatDateVi(selected).slice(0, 5)}</b>
              {selected.toDateString() !== now.toDateString() && (
                <button onClick={backToToday} className="np-link">Về hôm nay</button>
              )}
            </div>
          )}
        </PanelState>
      </div>
      <div className="np-bottom">
        <span>{calendar.data && visits.length + ' lịch hẹn'}</span>
        <Link className="np-link" to="/provider/bookings">Tất cả đơn <ArrowRight /></Link>
      </div>
    </section>
  )
}

function BookingRequest({ booking, now, onOpen }) {
  const { serviceTitle, ward, city, recipientName, totalAmountVnd } = booking
  const deadline = responseDeadline(booking, now)
  return (
    <button className="np-request" onClick={() => onOpen(booking)}>
      <span className="np-pair">
        <b className="truncate">{serviceTitle}</b>
        <span className="np-money">{formatVndShort(totalAmountVnd)}</span>
      </span>
      <span className="np-check"><CalendarDays />{appointmentTime(booking, now)}</span>
      <span className="np-sub">
        <MapPin />
        <span className="truncate">
          {ward || city}{ward && city && <span className="np-city">, {city}</span>}
          {(ward || city) && recipientName && ' · '}{recipientName}
        </span>
      </span>
      <span className="np-pair">
        <span className="np-deadline">
          {deadline && <><Clock3 size={15} />{deadline.expired ? 'Đã hết hạn phản hồi' : 'Phản hồi trước ' + deadline.label}</>}
        </span>
        <span className="np-link">Xem đơn <ArrowRight /></span>
      </span>
    </button>
  )
}

export function BookingRequests({ pending, deposits, now, onOpen }) {
  const requests = pending.data ?? []
  // Trong lúc chờ máy chủ cập nhật trạng thái, ưu tiên các đơn vẫn có thể phản hồi.
  const firstActive = requests.findIndex(booking => !responseDeadline(booking, now)?.expired)
  const ordered = firstActive > 0 ? requests.slice(firstActive).concat(requests.slice(0, firstActive)) : requests
  return (
    <section className="np-box np-wait" aria-label="Chờ xác nhận">
      <div className="np-cap">
        <h2>Chờ xác nhận {pending.data && <span>{requests.length}</span>}</h2>
        <Link className="np-link" to="/provider/bookings?status=PENDING_PROVIDER">Xem tất cả</Link>
      </div>
      <div className="np-list" aria-live="polite">
        <PanelState query={pending}>
          {requests.length ? ordered.slice(0, 3).map(booking => (
            <BookingRequest key={booking.id} booking={booking} now={now} onOpen={onOpen} />
          )) : (
            <div className="np-empty"><CircleCheck /><b>Không có đơn chờ xác nhận</b></div>
          )}
        </PanelState>
      </div>
      {deposits.data > 0 && (
        <div className="np-bottom">
          <span>{deposits.data} đơn chờ khách đặt cọc</span>
          <Link className="np-link" to="/provider/bookings?status=PENDING_DEPOSIT">Xem đơn <ArrowRight /></Link>
        </div>
      )}
    </section>
  )
}
