import { Ban, CalendarCheck, CircleCheck, Clock3, FileText, ShieldCheck, UserCheck } from 'lucide-react'
import { ACTOR_TYPE_LABELS, BOOKING_STATUS_CONFIG, SETTLEMENT_STATUS_CONFIG } from '../../../../constants/status'
import { formatDateTimeVi, formatTimeVi, formatWeekdayAndDayMonthVi } from '../../../../lib/date'
import { BookingInfoDialog } from './BookingInfoDialog'

const AUDIT_ACTION_LABELS = {
  ADMIN_CANCEL_BOOKING: 'Can thiệp hủy đơn',
  HOLD_SETTLEMENT: 'Tạm giữ đối soát',
  RELEASE_SETTLEMENT: 'Mở lại đối soát',
  FINALIZE_SETTLEMENT: 'Chốt đối soát đơn hàng',
  ADMIN_FINALIZE_SETTLEMENT: 'Chốt đối soát đơn hàng',
  REOPEN_SETTLEMENT: 'Thu hồi chốt đối soát',
  ADMIN_REOPEN_SETTLEMENT: 'Thu hồi chốt đối soát',
  CREATE_PAYOUT: 'Lập phiếu chi trả Nhà cung cấp',
  ADMIN_CREATE_PAYOUT: 'Lập phiếu chi trả Nhà cung cấp',
  CONFIRM_PAYOUT_SUCCEEDED: 'Xác nhận đã chuyển tiền chi trả',
  ADMIN_CONFIRM_PAYOUT_SUCCEEDED: 'Xác nhận đã chuyển tiền chi trả',
  MARK_PAYOUT_FAILED: 'Đánh dấu phiếu chi trả thất bại',
  ADMIN_MARK_PAYOUT_FAILED: 'Đánh dấu phiếu chi trả thất bại',
}

const HISTORY_STATUS_LABELS = {
  FINALIZE_SETTLEMENT: 'Đã chốt đối soát',
  REOPEN_SETTLEMENT: 'Thu hồi về chờ đối soát',
  HOLD_SETTLEMENT: 'Tạm giữ đối soát',
  RELEASE_SETTLEMENT: 'Mở lại đối soát',
}

const getHistoryStatusLabel = (code) =>
  BOOKING_STATUS_CONFIG[code]?.label ||
  SETTLEMENT_STATUS_CONFIG[code]?.label ||
  HISTORY_STATUS_LABELS[code] ||
  'Cập nhật trạng thái'

const getAuditActionLabel = (action) =>
  AUDIT_ACTION_LABELS[action] || 'Thao tác quản trị'

const icons = {
  PENDING_PROVIDER: FileText, PENDING_DEPOSIT: UserCheck, CONFIRMED: CalendarCheck,
  COMPLETED: CircleCheck, REJECTED: Ban, CANCELLED: Ban, EXPIRED: Clock3,
}

function Event({ icon: Icon, title, actor, date, children, compact = false }) {
  const time = formatDateTimeVi(date)
  return (
    <li>
      <span className="bd-dot"><Icon size={14} /></span>
      <div>
        <div className="bd-line">
          <strong>{title}</strong>
          <time dateTime={date} title={time}>
            {compact ? formatTimeVi(date) + ' · ' + formatWeekdayAndDayMonthVi(date).dayMonth : time}
          </time>
        </div>
        <p>{actor}</p>
        {children && <p>{children}</p>}
      </div>
    </li>
  )
}

function StatusEvents({ events, compact = false }) {
  return (
    <ol className="bd-timeline">
      {events.map(item => {
        const actor = ACTOR_TYPE_LABELS[item.actorType] || 'Hệ thống'
        const changed = item.fromStatus && item.fromStatus !== item.toStatus
        const action = changed ? null : HISTORY_STATUS_LABELS[item.reasonCode]
        const title = action || (
          <>
            {changed && <span className="bd-previous">{getHistoryStatusLabel(item.fromStatus)} → </span>}
            {getHistoryStatusLabel(item.toStatus)}
          </>
        )
        return (
          <Event key={item.id} title={title} icon={action ? ShieldCheck : icons[item.toStatus] || Clock3}
            actor={item.actorDisplayName ? actor + ' · ' + item.actorDisplayName : actor}
            date={item.createdAt} compact={compact}>
            {!compact && item.note}
          </Event>
        )
      })}
    </ol>
  )
}

export function BookingHistory({ history }) {
  const events = Array.isArray(history) ? history.slice().reverse() : []
  return (
    <section className="bd-history">
      <div className="bd-line">
        <h2>Lịch sử đơn hàng</h2>
        {events.length > 0 && (
          <BookingInfoDialog title="Lịch sử đơn hàng" label="Xem tất cả">
            <StatusEvents events={events} />
          </BookingInfoDialog>
        )}
      </div>
      {events.length ? <StatusEvents events={events.slice(0, 5)} compact />
        : <p className="pd-note mt-4">Chưa có lịch sử chuyển trạng thái.</p>}
    </section>
  )
}

export function BookingAudit({ logs }) {
  return (
    <ol className="bd-timeline">
      {logs.map(log => (
        <Event key={log.id} icon={ShieldCheck} title={getAuditActionLabel(log.action)}
          actor={log.adminDisplayName || 'Quản trị viên'} date={log.createdAt}>
          {log.reason}
        </Event>
      ))}
    </ol>
  )
}
