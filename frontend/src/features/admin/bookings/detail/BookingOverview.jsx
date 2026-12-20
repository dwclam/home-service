import { MapPin, Store } from 'lucide-react'
import { ACTOR_TYPE_LABELS, BOOKING_STATUS, TERMINATION_REASON_LABELS } from '../../../../constants/status'
import { formatDateTimeVi, formatDateVi, formatTimeVi } from '../../../../lib/date'
import { money } from '../../dashboard/dashboard'
import { CopyField } from '../../payments/PaymentPreview'
import { BookingStatus } from '../BookingSummary'
import { BookingInfoDialog } from './BookingInfoDialog'

const cancellable = [
  BOOKING_STATUS.PENDING_PROVIDER, BOOKING_STATUS.PENDING_DEPOSIT,
  BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.IN_PROGRESS,
]
const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'long' })

function AppointmentCalendar({ date }) {
  return (
    <svg className="bd-calendar" viewBox="0 0 91 97" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
        <rect x="8" y="14" width="75" height="72" rx="10" />
        <path d="M26 6v16M65 6v16M8 32h75" />
      </g>
      <g fill="currentColor" textAnchor="middle">
        <text x="45.5" y="60" fontFamily="Fira Sans, sans-serif" fontSize="28" fontWeight="600">
          {date.getDate()}
        </text>
        <text x="45.5" y="76" fontSize="11.5" fontWeight="500">Tháng {date.getMonth() + 1}</text>
      </g>
    </svg>
  )
}

function Termination({ termination }) {
  const {
    terminationReasonCode, terminationActorType, terminatedByDisplayName, terminatedAt,
    terminationReason, estimatedRefundAmountVnd, refundPercent,
  } = termination
  const reason = TERMINATION_REASON_LABELS[terminationReasonCode] || 'Đơn đã kết thúc'
  return (
    <div className="bd-line bd-end">
      <span><strong>{reason}</strong> · {formatDateTimeVi(terminatedAt)}</span>
      <BookingInfoDialog label="Xem lý do" title="Thông tin hủy / kết thúc">
        <dl>
          <div><dt>Nguyên nhân</dt><dd>{reason}</dd></div>
          <div>
            <dt>Bên thực hiện</dt>
            <dd>{ACTOR_TYPE_LABELS[terminationActorType] || '—'}
              {terminatedByDisplayName && <p>{terminatedByDisplayName}</p>}
            </dd>
          </div>
          <div><dt>Thời điểm</dt><dd>{formatDateTimeVi(terminatedAt)}</dd></div>
          {terminationReason && <div><dt>Chi tiết</dt><dd>{terminationReason}</dd></div>}
          {estimatedRefundAmountVnd != null && (
            <div>
              <dt>Tiền hoàn dự kiến</dt>
              <dd>{money(estimatedRefundAmountVnd)}{refundPercent != null && ' (' + refundPercent + '%)'}</dd>
            </div>
          )}
        </dl>
      </BookingInfoDialog>
    </div>
  )
}

function ExecutionTimes({ startedAt, completedAt }) {
  const sameDay = startedAt && completedAt && formatDateVi(startedAt) === formatDateVi(completedAt)
  return (
    <>
      <span>{startedAt && completedAt ? 'Thời gian thực hiện' : startedAt ? 'Bắt đầu thực tế' : 'Hoàn thành thực tế'}</span>
      <strong>
        {startedAt && (sameDay ? formatTimeVi(startedAt) : formatDateTimeVi(startedAt))}
        {startedAt && completedAt && ' – '}
        {completedAt && (sameDay
          ? formatTimeVi(completedAt) + ' ngày ' + formatDateVi(completedAt)
          : formatDateTimeVi(completedAt))}
      </strong>
    </>
  )
}

export function BookingOverview({ booking, onCancel }) {
  const {
    bookingCode, status, startsAt, durationMinutesSnapshot, serviceTitleSnapshot,
    startedAt, completedAt, termination, customerNote,
  } = booking
  const canCancel = cancellable.includes(status)
  const address = booking.address ?? {}
  const location = [address.addressLine, address.ward, address.city].filter(Boolean).join(', ')
  const date = new Date(startsAt)
  const hasDate = startsAt && !Number.isNaN(date.getTime())
  return (
    <section className="pd-card bd-summary" aria-label="Lịch hẹn">
      <div className="bd-line bd-code">
        <CopyField value={bookingCode} label="mã đơn" />
        <BookingStatus status={status} />
      </div>
      <div className="bd-appointment">
        {hasDate && <AppointmentCalendar date={date} />}
        <div className="bd-service">
          <h2>{serviceTitleSnapshot || '—'}</h2>
          <p>
            <strong>{hasDate ? formatTimeVi(date) + ' · ' + weekday.format(date) + ', ' + formatDateVi(date) : '—'}</strong>
            {durationMinutesSnapshot != null && <span>{durationMinutesSnapshot} phút</span>}
          </p>
        </div>
        <p className="bd-place"><MapPin size={16} />{location || '—'}</p>
        <BookingInfoDialog title="Người nhận và ghi chú">
          <dl className="bd-notes">
            <div><dt>Người nhận dịch vụ</dt><dd>{address.recipientName || '—'} · {address.recipientPhone || '—'}</dd></div>
            {address.addressInstructions && <div><dt>Chỉ dẫn</dt><dd>{address.addressInstructions}</dd></div>}
            {customerNote && <div><dt>Ghi chú của khách</dt><dd>{customerNote}</dd></div>}
          </dl>
        </BookingInfoDialog>
      </div>
      {(startedAt || completedAt || canCancel) && (
        <div className="bd-line bd-end">
          {startedAt || completedAt
            ? <ExecutionTimes startedAt={startedAt} completedAt={completedAt} />
            : <span>{status === BOOKING_STATUS.CONFIRMED ? 'Đối tác đã nhận lịch' : 'Thao tác quản trị'}</span>}
          {canCancel && <button className="ov-btn pd-danger" onClick={onCancel}>Can thiệp hủy đơn</button>}
        </div>
      )}
      {termination && <Termination termination={termination} />}
    </section>
  )
}

function Contact({ label, name, email, phone, icon }) {
  return (
    <section className="bd-person">
      <span className="bd-avatar" aria-hidden="true">{icon}</span>
      <div>
        <p>{label}</p>
        <h3>{name || '—'}</h3>
        <CopyField value={email} label={'email ' + label.toLowerCase()} />
        {phone && <CopyField value={phone} label={'số điện thoại ' + label.toLowerCase()} />}
      </div>
    </section>
  )
}

export function BookingContacts({ customer, provider }) {
  const initial = customer?.displayName?.trim().split(/\s+/).at(-1).charAt(0).toUpperCase()
  return (
    <section>
      <h2>Thông tin liên hệ</h2>
      <div className="bd-people">
        <Contact label="Khách hàng" name={customer?.displayName} email={customer?.email}
          phone={customer?.phone} icon={initial || '—'} />
        <Contact label="Đối tác" name={provider?.businessName} email={provider?.email}
          phone={provider?.phone} icon={<Store size={21} />} />
      </div>
    </section>
  )
}
