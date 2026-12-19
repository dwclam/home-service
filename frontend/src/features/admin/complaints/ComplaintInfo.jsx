import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import {
  BOOKING_STATUS_CONFIG, COMPLAINT_CATEGORY_LABELS, SETTLEMENT_STATUS_CONFIG,
} from '../../../constants/status'
import { formatDateTimeVi } from '../../../lib/date'
import { money } from '../dashboard/dashboard'
import { ComplaintDialog } from './ComplaintDialog'
import { ComplaintStatus } from './ComplaintStatus'

const actions = {
  COMPLAINT_ASSIGNED: 'Tiếp nhận xử lý',
  COMPLAINT_REASSIGNED: 'Chuyển giao phụ trách',
  COMPLAINT_RESOLVED: 'Đã giải quyết',
  COMPLAINT_REJECTED: 'Đã từ chối',
  ASSIGN_COMPLAINT: 'Tiếp nhận xử lý',
  REASSIGN_COMPLAINT: 'Chuyển giao phụ trách',
  RESOLVE_COMPLAINT: 'Đã giải quyết',
  REJECT_COMPLAINT: 'Đã từ chối',
}

function Row({ label, children }) {
  return <div className="ov-row"><span>{label}</span><b>{children || '—'}</b></div>
}

export function OrderLink({ booking }) {
  return (
    <Link className="cp-order" to={'/admin/bookings/' + booking.id}>
      {booking.bookingCode}<ArrowUpRight size={14} />
    </Link>
  )
}

export function ComplaintInfo({ item, owner, onClose }) {
  const { booking, customer } = item
  return (
    <ComplaintDialog title="Chi tiết yêu cầu" drawer onClose={onClose}>
      <div className="ov-details cp-inspect">
        <div className="cp-inspect-title">
          <ComplaintStatus status={item.status} />
          <h3>{item.subject}</h3>
          <small>{COMPLAINT_CATEGORY_LABELS[item.category]} · {formatDateTimeVi(item.createdAt)}</small>
        </div>
        <Row label="Phụ trách">{owner || 'Chưa phân công'}</Row>
        <h3>Khách hàng</h3>
        <Row label="Họ tên">{customer?.displayName}</Row>
        <Row label="Điện thoại">{customer?.phone}</Row>
        <Row label="Email">{customer?.email}</Row>
        <h3>Đơn hàng liên quan</h3>
        {booking ? (
          <>
            <Row label="Mã đơn"><OrderLink booking={booking} /></Row>
            <Row label="Dịch vụ">{booking.serviceTitleSnapshot}</Row>
            <Row label="Trạng thái đơn">{BOOKING_STATUS_CONFIG[booking.status]?.label ?? booking.status}</Row>
            {booking.settlementStatus && (
              <Row label="Đối soát">{SETTLEMENT_STATUS_CONFIG[booking.settlementStatus]?.label ?? booking.settlementStatus}</Row>
            )}
            <Row label="Tổng tiền">{money(booking.totalAmountVnd)}</Row>
          </>
        ) : <p className="ov-note">Yêu cầu này không gắn với đơn hàng.</p>}
        <h3>Lịch sử xử lý</h3>
        {item.adminAuditLogs?.map(log => (
          <div className="ov-row" key={log.id}>
            <span>{actions[log.action] || 'Thao tác xử lý'}{log.reason && <small>{log.reason}</small>}</span>
            <b>{log.adminDisplayName || 'Quản trị viên'}<small>{formatDateTimeVi(log.createdAt)}</small></b>
          </div>
        ))}
        <Row label="Gửi yêu cầu">{customer?.displayName}<small>{formatDateTimeVi(item.createdAt)}</small></Row>
      </div>
      <footer><button onClick={onClose} className="ov-link">Trở về trao đổi</button></footer>
    </ComplaintDialog>
  )
}
