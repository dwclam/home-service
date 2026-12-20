import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { REFUND_FAILURE_CODE_LABELS, REFUND_REASON_LABELS } from '../../../constants/status'
import { formatDateTimeVi, formatDateVi, formatTimeVi } from '../../../lib/date'
import { money } from '../dashboard/dashboard'
import { PageControls } from '../payments/PaymentList'
import { kindLabels, refundInfo, shortRef } from '../payments/paymentList'
import { RefundStatus } from './RefundStatus'
import { maskedAccount, refundCustomer } from './refundList'

const shortReasons = {
  CANCEL_POLICY: 'Hủy đơn',
  DUPLICATE: 'Thu trùng',
  AMOUNT_MISMATCH: 'Sai số tiền',
  LATE_AFTER_EXPIRY: 'Thu sau hạn',
  INVALID_PHASE: 'Đơn không hợp lệ',
}

const failureHints = {
  INVALID_BANK_ACCOUNT: 'Sai tài khoản',
  HOLDER_NAME_MISMATCH: 'Sai tên người nhận',
  BANK_REJECTED: 'Ngân hàng từ chối',
  CANCELLED_BY_ADMIN: 'Hủy để đối soát',
}

function rowInfo(row, queue) {
  return {
    reference: queue ? row.merchantReference : row.merchantRefundReference,
    customer: refundCustomer(row),
    date: queue ? row.createdAt : row.requestedAt,
    amount: money(queue ? refundInfo(row).remaining : row.amountVnd),
    reason: REFUND_REASON_LABELS[row.refundReason] || row.refundReason || '—',
  }
}

function TableRow({ row, queue, onPreview }) {
  const { reference, customer, amount, date, reason } = rowInfo(row, queue)
  return (
    <tr onClick={() => onPreview(row)}>
      <td>
        <Link className="order" to={'/admin/bookings/' + row.bookingId} onClick={e => e.stopPropagation()}>
          {row.bookingCode}
        </Link>
        <small title={reference}>{shortRef(reference)}</small>
      </td>
      <td>
        <strong className="truncate" title={customer.name}>{customer.name}</strong>
        {customer.email && <small className="customer-email" title={customer.email}>{customer.email}</small>}
      </td>
      <td>
        {queue ? (
          <>
            <span className="reason" title={reason}>{shortReasons[row.refundReason] || reason}</span>
            <small>{kindLabels[row.kind] || row.kind}</small>
          </>
        ) : (
          <>
            <span className="block truncate" title={row.bankNameSnapshot}>{row.bankNameSnapshot || '—'}</span>
            {row.maskedAccountNumberSnapshot && <small>{maskedAccount(row.maskedAccountNumberSnapshot)}</small>}
          </>
        )}
      </td>
      <td className="num amt">
        <strong>{amount}</strong>
        {queue && row.refundedAmountVnd > 0 && <small>Đã hoàn {money(row.refundedAmountVnd)}</small>}
      </td>
      <td>
        <RefundStatus row={row} queue={queue} />
        {row.failureCode && (
          <small className="fail-hint" title={REFUND_FAILURE_CODE_LABELS[row.failureCode]}>
            {failureHints[row.failureCode] || row.failureCode}
          </small>
        )}
      </td>
      <td className="date">{formatDateVi(date)}<small>{formatTimeVi(date)}</small></td>
      <td>
        <button aria-label={'Xem nhanh ' + row.bookingCode} aria-haspopup="dialog">
          <ChevronRight size={16} />
        </button>
      </td>
    </tr>
  )
}

function MobileRow({ row, queue, onPreview }) {
  const { customer, amount, date, reason } = rowInfo(row, queue)
  return (
    <button className="phone-row" onClick={() => onPreview(row)} aria-haspopup="dialog">
      <div><b>{row.bookingCode}</b><strong>{amount}</strong></div>
      <div><span className="truncate">{customer.name}</span><RefundStatus row={row} queue={queue} /></div>
      {customer.email && <small className="customer-email">{customer.email}</small>}
      <div className="sub">
        <span className="truncate">
          {queue ? reason : <>{row.bankNameSnapshot} {maskedAccount(row.maskedAccountNumberSnapshot)}</>}
        </span>
        <span>{formatDateTimeVi(date)}</span>
      </div>
    </button>
  )
}

export function RefundList({ data, queue, onPreview, onChange }) {
  const columns = queue
    ? ['Đơn & giao dịch', 'Khách hàng', 'Lý do hoàn', 'Còn phải hoàn', 'Tài khoản nhận', 'Ngày tạo']
    : ['Đơn & lệnh hoàn', 'Khách hàng', 'Tài khoản nhận', 'Số tiền', 'Trạng thái', 'Ngày lập']
  return (
    <>
      <div className="bk-table">
        <table aria-label={queue ? 'Giao dịch chưa lập lệnh' : 'Lệnh hoàn tiền đã lập'}>
          <thead>
            <tr>
              {columns.map((name, i) => (
                <th key={name} scope="col" className={i === 3 ? 'num' : i === 5 ? 'date' : ''}>{name}</th>
              ))}
              <th scope="col" aria-label="Xem nhanh" />
            </tr>
          </thead>
          <tbody>
            {data.items.map(row => <TableRow key={row.id} row={row} queue={queue} onPreview={onPreview} />)}
          </tbody>
        </table>
      </div>
      <div className="phone-rows">
        {data.items.map(row => <MobileRow key={row.id} row={row} queue={queue} onPreview={onPreview} />)}
      </div>
      <PageControls data={data} itemName={queue ? 'giao dịch' : 'lệnh hoàn'} onChange={onChange} />
    </>
  )
}
