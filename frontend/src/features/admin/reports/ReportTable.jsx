import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownLeft, ArrowUpRight, ChevronRight, CircleAlert, CircleCheck, Clock3, Info, RotateCcw } from 'lucide-react'
import { money } from '../dashboard/dashboard'
import { PaymentDrawer } from '../payments/PaymentDrawer'
import { PageControls } from '../payments/PaymentList'
import { CopyField } from '../payments/PaymentPreview'
import { shortRef } from '../payments/paymentList'
import { bookings, cash, pageSizes, reportTime } from './reports'

const settlementIcons = { DRAFT: Clock3, FINALIZED: CircleCheck, ON_HOLD: CircleAlert }
const cashIcons = { PAYMENT: ArrowDownLeft, REFUND: RotateCcw, PAYOUT: ArrowUpRight }
const detailLabels = { DEPOSIT: 'Thu tiền cọc', BALANCE: 'Thu phần còn lại' }
const cashLabel = row => detailLabels[row.detail] || cash.options[row.type] || row.detail
const signedAmount = row => (row.type === 'PAYMENT' ? '+ ' : '− ') + money(row.amountVnd)

function Settlement({ status }) {
  const Icon = settlementIcons[status]
  return Icon ? (
    <span className={'status ' + status}><Icon size={14} />{bookings.options[status]}</span>
  ) : '—'
}

function BookingLink({ row }) {
  return row.bookingId ? (
    <Link className="order" to={'/admin/bookings/' + row.bookingId} onClick={e => e.stopPropagation()}>
      {row.bookingCode || '#' + row.bookingId}
    </Link>
  ) : '—'
}

function BookingCells({ row }) {
  return (
    <>
      <td className="code"><BookingLink row={row} /><small>{reportTime(row.completedAt)}</small></td>
      <td className="service">
        <span className="block truncate" title={row.serviceTitle}>{row.serviceTitle || '—'}</span>
        <small title={row.providerName}>{row.providerName || '—'}</small>
      </td>
      <td className="num amount"><strong>{money(row.totalAmountVnd)}</strong></td>
      <td className="num share">{money(row.platformFeeVnd)}</td>
      <td className="num share">{money(row.providerDueVnd)}</td>
      <td className="settlement"><Settlement status={row.settlementStatus} /></td>
    </>
  )
}

function CashCells({ row }) {
  const Icon = cashIcons[row.type]
  return (
    <>
      <td className="kind"><span className="status">
        {Icon && <Icon size={16} className={row.type === 'PAYMENT' ? 'text-emerald-700' : 'text-neutral-500'} />}
        {cashLabel(row)}
      </span></td>
      <td className="time">{reportTime(row.occurredAt)}</td>
      <td className="ref"><span className="block truncate" title={row.reference}>{shortRef(row.reference)}</span></td>
      <td className="booking"><BookingLink row={row} /></td>
      <td className="num amount"><strong className={row.type === 'PAYMENT' ? 'inflow' : ''}>
        {signedAmount(row)}
      </strong></td>
    </>
  )
}

function ReportDetail({ report, row, onClose }) {
  const completed = report === bookings
  const fields = completed ? [
    ['Mã đơn', <CopyField value={row.bookingCode} label="mã đơn" />],
    ['Hoàn thành', reportTime(row.completedAt)],
    ['Đối tác', row.providerName || '—'],
    ['Đối soát', <Settlement status={row.settlementStatus} />],
    ['Hoa hồng Nestify', money(row.platformFeeVnd)],
    ['Phần đối tác', money(row.providerDueVnd)],
  ] : [
    ['Loại', cash.options[row.type]],
    ['Thời điểm', reportTime(row.occurredAt)],
    ['Đơn đặt lịch', <BookingLink row={row} />],
    ['Mã giao dịch', '#' + row.id],
    ['Mã tham chiếu', <CopyField value={row.reference} label="mã tham chiếu" />],
  ]

  return (
    <PaymentDrawer centered title={completed ? 'Chi tiết đơn hoàn thành' : 'Chi tiết dòng tiền'} onClose={onClose}
      footer={<>
        {row.bookingId && <Link className="ov-link mr-auto" to={'/admin/bookings/' + row.bookingId}>Xem đơn đặt lịch</Link>}
        <button className="ov-btn" onClick={onClose}>Đóng</button>
      </>}>
      <div className="report-summary">
        <strong>{completed ? row.serviceTitle : cashLabel(row)}</strong>
        <p className="font-display text-3xl font-bold text-ink mt-1">
          {completed ? money(row.totalAmountVnd) : signedAmount(row)}
        </p>
      </div>
      <dl>{fields.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
      {completed && row.settlementStatus !== 'FINALIZED' && (
        <p className="pd-hint"><Info size={16} />Hoa hồng và phần đối tác được ghi nhận khi chốt đối soát.</p>
      )}
    </PaymentDrawer>
  )
}

export function ReportTable({ report, rows, onChange }) {
  const [detail, setDetail] = useState(null)
  const completed = report === bookings
  return (
    <>
      <div className="bk-table">
        <table aria-label={report.label}>
          <thead>
            <tr>
              {completed ? (
                <>
                  <th scope="col" className="code">Mã đơn</th>
                  <th scope="col">Dịch vụ và đối tác</th>
                  <th scope="col" className="num">Giá trị đơn</th>
                  <th scope="col" className="num">Hoa hồng</th>
                  <th scope="col" className="num">Phần đối tác</th>
                  <th scope="col" className="settlement">Đối soát</th>
                </>
              ) : (
                <>
                  <th scope="col" className="kind">Loại giao dịch</th>
                  <th scope="col" className="time">Thời điểm</th>
                  <th scope="col">Mã tham chiếu</th>
                  <th scope="col" className="booking">Đơn đặt lịch</th>
                  <th scope="col" className="num amount">Số tiền</th>
                </>
              )}
              <th scope="col" aria-label="Xem chi tiết" />
            </tr>
          </thead>
          <tbody>
            {rows.items.map(row => (
              <tr key={completed ? row.bookingId : row.type + '-' + row.id} onClick={() => setDetail(row)}>
                {completed ? <BookingCells row={row} /> : <CashCells row={row} />}
                <td className="open">
                  <button aria-label={'Xem chi tiết ' + (row.bookingCode || row.reference || row.id)} aria-haspopup="dialog">
                    <ChevronRight size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PageControls data={rows} itemName={report.item} sizeOptions={pageSizes} onChange={onChange} />
      {detail && <ReportDetail report={report} row={detail} onClose={() => setDetail(null)} />}
    </>
  )
}
