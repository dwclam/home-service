import { ArrowDown, ArrowRight, ArrowUp, CalendarDays, ChevronLeft, ChevronRight, UserRound } from 'lucide-react'
import { formatDateVi, formatTimeVi } from '../../../lib/date'
import { money } from '../dashboard/dashboard'
import { BookingStatus, Service } from './BookingSummary'
import { columns, settlementLabel, timeSlot } from './bookingList'

function Party({ name, contact }) {
  return (
    <>
      <span className="line-clamp-2" title={name}>{name || '—'}</span>
      {contact && <small>{contact}</small>}
    </>
  )
}

function ColumnTitle({ field, query, change }) {
  const next = {
    time: 'startsAt:ASC', total: 'totalAmountVnd:DESC',
    created: query.sort === 'createdAt:DESC' ? 'createdAt:ASC' : 'createdAt:DESC',
  }[field]
  if (!next) return columns[field]
  const sorted = query.sort.split(':')[0] === next.split(':')[0]
  const Arrow = query.sort.endsWith('ASC') ? ArrowUp : ArrowDown
  return (
    <button onClick={() => change({ sort: next })}>
      {columns[field]} {sorted && <Arrow size={14} />}
    </button>
  )
}

function BookingRow({ row, fields, phone, onPreview }) {
  const hold = row.settlementStatus === 'ON_HOLD'
  const settlement = <span className={hold ? 'bk-hold' : ''}>{settlementLabel(row.settlementStatus)}</span>
  const cells = {
    time: <>{formatDateVi(row.startsAt)}<small>{timeSlot(row)}</small></>,
    customer: <Party name={row.customer?.displayName} contact={phone && (row.customer?.phone || row.customer?.email)} />,
    provider: <Party name={row.provider?.businessName} contact={phone && (row.provider?.phone || row.provider?.email)} />,
    total: <strong>{money(row.totalAmountVnd)}</strong>,
    status: <BookingStatus status={row.status} />,
    settlement,
    created: <>{formatDateVi(row.createdAt)}<small>{formatTimeVi(row.createdAt)}</small></>,
  }
  return (
    <tr onClick={onPreview}>
      <td>
        <Service row={row} linkCode />
        {hold && !fields.includes('settlement') && <small>{settlement}</small>}
      </td>
      {fields.map(field => <td key={field} data-col={field}>{cells[field]}</td>)}
      <td><button aria-label={'Xem nhanh ' + row.bookingCode} aria-haspopup="dialog"><ChevronRight size={16} /></button></td>
    </tr>
  )
}

function BookingCard({ row, onPreview }) {
  return (
    <button className="bk-mobile-row" onClick={onPreview} aria-haspopup="dialog">
      <span className="bk-line"><Service row={row} /><BookingStatus status={row.status} /></span>
      <span className="bk-line">
        <CalendarDays size={15} />{formatDateVi(row.startsAt)} · {timeSlot(row)}
        <strong>{money(row.totalAmountVnd)}</strong>
      </span>
      <span className="bk-line">
        <UserRound size={15} /><span className="truncate">{row.customer?.displayName || '—'}</span>
        <ArrowRight size={14} /><span className="truncate">{row.provider?.businessName || '—'}</span>
      </span>
      {row.settlementStatus === 'ON_HOLD' && <small className="bk-hold">{settlementLabel(row.settlementStatus)}</small>}
    </button>
  )
}

function PageControls({ data, change }) {
  const { page, size, totalElements, totalPages, items } = data
  const first = Math.max(0, Math.min(page - 1, totalPages - 3))
  const pages = Array.from({ length: Math.min(totalPages, 3) }, (_, i) => first + i)
  return (
    <footer className="bk-pages">
      <span aria-live="polite">{page * size + 1}–{page * size + items.length} trong {totalElements} đơn</span>
      <label>Số dòng
        <select value={size} onChange={e => change({ size: Number(e.target.value) })}>
          {[8, 16, 32].map(n => <option key={n}>{n}</option>)}
        </select>
      </label>
      <button disabled={!page} onClick={() => change({ page: page - 1 })} aria-label="Trang trước"><ChevronLeft /></button>
      {pages.map(n => (
        <button key={n} aria-current={n === page ? 'page' : undefined}
          onClick={() => change({ page: n })}>{n + 1}</button>
      ))}
      <button disabled={page + 1 >= totalPages} onClick={() => change({ page: page + 1 })} aria-label="Trang sau"><ChevronRight /></button>
    </footer>
  )
}

export function BookingList({ data, visible, query, change, preview }) {
  const fields = Object.keys(columns).filter(key => visible.includes(key))
  return (
    <>
      <div className="bk-table">
        <table aria-label="Danh sách đơn đặt lịch">
          <thead><tr>
            <th scope="col">Dịch vụ &amp; mã đơn</th>
            {fields.map(field => (
              <th key={field} data-col={field} scope="col">
                <ColumnTitle field={field} query={query} change={change} />
              </th>
            ))}
            <th scope="col" aria-label="Xem nhanh" />
          </tr></thead>
          <tbody>{data.items.map((row, index) =>
            <BookingRow key={row.id} row={row} fields={fields} phone={visible.includes('phone')}
              onPreview={() => preview(index)} />
          )}</tbody>
        </table>
      </div>
      <div className="bk-cards">
        {data.items.map((row, index) =>
          <BookingCard key={row.id} row={row} onPreview={() => preview(index)} />
        )}
      </div>
      <PageControls data={data} change={change} />
    </>
  )
}
