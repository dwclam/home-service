import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { GATEWAY_EVENT_TYPE_LABELS } from '../../../constants/status'
import { formatDateVi, formatTimeVi } from '../../../lib/date'
import { ChoiceMenu } from '../bookings/BookingToolbar'
import { money } from '../dashboard/dashboard'
import { PaymentStatus } from './PaymentStatus'
import { kindLabels, refundInfo, shortRef } from './paymentList'

const sizes = [8, 16, 20].map(size => [size, String(size)])
const stop = event => event.stopPropagation()

function Refund({ row }) {
  const { note, remaining } = refundInfo(row)
  if (remaining == null || remaining === 0) {
    return note ? <span className="done">{note}</span> : <span className="dim">—</span>
  }
  return <div className="amt"><b>{money(remaining)}</b><small>{note}</small></div>
}

function PaymentCells({ row }) {
  return (
    <>
      <td>
        <Link className="order" onClick={stop} to={'/admin/bookings/' + row.bookingId}>{row.bookingCode}</Link>
        <small title={row.merchantReference}>{shortRef(row.merchantReference)}</small>
      </td>
      <td>
        <strong className="truncate block" title={row.customerDisplayName}>
          {row.customerDisplayName || row.customerEmail || '—'}
        </strong>
        <small>{kindLabels[row.kind] || row.kind}</small>
      </td>
      <td className="num">
        <div className="amt">
          <strong>{money(row.receivedAmountVnd)}</strong>
          {row.receivedAmountVnd !== row.expectedAmountVnd && <small>Yêu cầu {money(row.expectedAmountVnd)}</small>}
        </div>
      </td>
      <td><PaymentStatus row={row} /></td>
      <td className="num"><Refund row={row} /></td>
    </>
  )
}

function EventCells({ row, detailState }) {
  return (
    <>
      <td>
        <strong title={row.merchantReference}>{shortRef(row.merchantReference)}</strong>
        <small>
          {row.paymentTransactionId ? (
            <Link className="order" onClick={stop} to={'/admin/payments/' + row.paymentTransactionId} state={detailState}>
              Xem giao dịch
            </Link>
          ) : row.refundId ? 'Phiếu hoàn tiền' : 'Chưa khớp giao dịch'}
        </small>
      </td>
      <td>
        {GATEWAY_EVENT_TYPE_LABELS[row.eventType] || row.eventType}
        <small className="truncate" title={row.externalReference}>{row.externalReference || '—'}</small>
      </td>
      <td><PaymentStatus row={row} /></td>
      <td><span className="event-note" title={row.processingError}>{row.processingError || '—'}</span></td>
    </>
  )
}

function MobilePayment({ row }) {
  const { remaining, note } = refundInfo(row)
  return (
    <>
      <div>
        <strong className="truncate">{row.customerDisplayName || row.customerEmail || '—'}</strong>
        <strong className="shrink-0">{money(row.receivedAmountVnd ?? row.expectedAmountVnd)}</strong>
      </div>
      <div className="sub">
        <span>{kindLabels[row.kind]} · {formatTimeVi(row.createdAt)} · {formatDateVi(row.createdAt)}</span>
        <span>{row.receivedAmountVnd == null ? 'Yêu cầu' : 'Thực thu'}</span>
      </div>
      {note && (
        <div className="return-text">
          <span>{remaining > 0 ? 'Còn phải hoàn' : note}</span>
          <b>{money(remaining === 0 ? row.refundedAmountVnd : remaining)}</b>
        </div>
      )}
    </>
  )
}

function MobileEvent({ row }) {
  return (
    <>
      <div>
        <span className="truncate">{GATEWAY_EVENT_TYPE_LABELS[row.eventType]} · {row.externalReference || '—'}</span>
        <span className="shrink-0">{formatTimeVi(row.receivedAt)} · {formatDateVi(row.receivedAt)}</span>
      </div>
      <div className="sub">{row.processingError || row.merchantReference}</div>
    </>
  )
}

export function PageControls({ data, itemName, onChange, sizeOptions = sizes }) {
  const { page, size, totalPages, totalElements, items } = data
  const first = Math.max(0, Math.min(page - 1, totalPages - 3))
  const pages = Array.from({ length: Math.min(3, totalPages) }, (_, index) => first + index)
  return (
    <footer className="bk-pages">
      <span aria-live="polite">
        {page * size + 1}–{page * size + items.length} trong {totalElements} {itemName}
      </span>
      {sizeOptions && (
        <div className="row-count">Số dòng
          <ChoiceMenu className="bk-sort sizes" buttonClassName="ov-btn" label="Số dòng"
            options={sizeOptions} selected={size} onSelect={size => onChange({ size })}>
            <span className="sr-only">Số dòng </span>{size}
          </ChoiceMenu>
        </div>
      )}
      <button disabled={!page} aria-label="Trang trước" onClick={() => onChange({ page: page - 1 })}><ChevronLeft /></button>
      {pages.map(index => (
        <button key={index} aria-current={index === page ? 'page' : undefined}
          onClick={() => onChange({ page: index })}>{index + 1}</button>
      ))}
      <button disabled={page + 1 >= totalPages} aria-label="Trang sau" onClick={() => onChange({ page: page + 1 })}>
        <ChevronRight />
      </button>
    </footer>
  )
}

export function PaymentList({ data, events, onPreview, onChange, detailState }) {
  const columns = events
    ? ['Tham chiếu', 'Loại & mã cổng', 'Trạng thái', 'Ghi chú xử lý', 'Nhận lúc']
    : ['Đơn & giao dịch', 'Khách hàng', 'Thực thu', 'Trạng thái', 'Còn phải hoàn', 'Tạo lúc']
  return (
    <>
      <div className="bk-table">
        <table className={events ? 'events' : 'payments'} aria-label={events ? 'Sự kiện VNPay' : 'Giao dịch thanh toán'}>
          <thead>
            <tr>
              {columns.map((label, i) => (
                <th scope="col" key={label} className={!events && [2, 4].includes(i) ? 'num' : i === columns.length - 1 ? 'date' : ''}>
                  {label}
                </th>
              ))}
              <th scope="col" aria-label="Xem nhanh" />
            </tr>
          </thead>
          <tbody>
            {data.items.map(row => {
              const date = events ? row.receivedAt : row.createdAt
              const title = events ? 'Xem bằng chứng ' + (row.merchantReference || row.id) : 'Xem giao dịch ' + row.bookingCode
              return (
                <tr key={row.id} onClick={() => onPreview(row)}>
                  {events ? <EventCells row={row} detailState={detailState} /> : <PaymentCells row={row} />}
                  <td className="date">{formatDateVi(date)}<small>{formatTimeVi(date)}</small></td>
                  <td><button aria-label={title} aria-haspopup="dialog"><ChevronRight size={16} /></button></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="phone-rows">
        {data.items.map(row => (
          <button className="phone-row" key={row.id} onClick={() => onPreview(row)} aria-haspopup="dialog">
            <div>
              <b title={row.merchantReference}>{events ? shortRef(row.merchantReference) : row.bookingCode}</b>
              <PaymentStatus row={row} />
            </div>
            {events ? <MobileEvent row={row} /> : <MobilePayment row={row} />}
          </button>
        ))}
      </div>
      <PageControls data={data} itemName={events ? 'sự kiện' : 'giao dịch'} onChange={onChange} />
    </>
  )
}
