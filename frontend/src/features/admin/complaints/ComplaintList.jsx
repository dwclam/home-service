import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ChevronLeft, ChevronRight, SlidersHorizontal, X } from 'lucide-react'
import { COMPLAINT_CATEGORY_LABELS, COMPLAINT_STATUS_CONFIG } from '../../../constants/status'
import { formatDateTimeVi, formatDateVi, formatTimeVi } from '../../../lib/date'
import { ChoiceMenu } from '../bookings/BookingToolbar'
import { ComplaintDialog } from './ComplaintDialog'
import { ComplaintStatus } from './ComplaintStatus'
import { pageSize } from './useComplaintList'

const tabs = [['ALL', 'Tất cả'], ...Object.entries(COMPLAINT_STATUS_CONFIG).map(([key, value]) => [key, value.label])]
const filters = [
  { key: 'category', label: 'Danh mục', options: { ALL: 'Tất cả danh mục', ...COMPLAINT_CATEGORY_LABELS } },
  { key: 'scope', label: 'Phụ trách', options: { ALL: 'Tất cả người phụ trách', UNASSIGNED: 'Chưa phân công', MINE: 'Tôi phụ trách' } },
]
const allFilters = { category: 'ALL', scope: 'ALL' }

function MobileFilters({ query, change, close }) {
  const [draft, setDraft] = useState({ category: query.category, scope: query.scope })
  return (
    <ComplaintDialog title="Bộ lọc" onClose={close}>
      <form onSubmit={event => {
        event.preventDefault()
        change(draft)
        close()
      }}>
        {filters.map(({ key, label, options }) => (
          <fieldset key={key}>
            <legend>{label}</legend>
            {Object.entries(options).map(([value, name]) => (
              <button type="button" key={value} onClick={() => setDraft({ ...draft, [key]: value })}
                aria-pressed={draft[key] === value}>
                {name}{draft[key] === value && <Check size={16} />}
              </button>
            ))}
          </fieldset>
        ))}
        <footer>
          <button type="button" className="ov-btn" onClick={() => setDraft(allFilters)}>Bỏ chọn</button>
          <button className="ov-btn ov-primary">Áp dụng</button>
        </footer>
      </form>
    </ComplaintDialog>
  )
}

export function ComplaintFilters({ query, change, compact }) {
  const [open, setOpen] = useState(false)
  const count = filters.filter(({ key }) => query[key] !== 'ALL').length
  return (
    <div className="cp-nav">
      <div className="bk-tabs" role="group" aria-label="Trạng thái yêu cầu">
        {(compact ? tabs.slice(0, 1) : tabs).map(([key, label]) => (
          <button key={key} aria-pressed={query.status === key} onClick={() => change({ status: key })}>
            {label}
          </button>
        ))}
        {compact && (
          <ChoiceMenu label="Trạng thái" className="bk-more cp-other" options={tabs.slice(1)}
            selected={query.status} onSelect={status => change({ status })}>
            {COMPLAINT_STATUS_CONFIG[query.status]?.label ?? 'Trạng thái'}
          </ChoiceMenu>
        )}
      </div>
      <div className="cp-filters">
        {filters.map(({ key, label, options }) => (
          <ChoiceMenu key={key} className={'cp-filter' + (query[key] !== 'ALL' ? ' has' : '')}
            buttonClassName="cp-trigger" label={label} options={Object.entries(options)}
            selected={query[key]} onSelect={value => change({ [key]: value })}>
            {query[key] === 'ALL' ? label : options[query[key]]}
          </ChoiceMenu>
        ))}
        {count > 0 && (
          <button className="cp-clear" onClick={() => change(allFilters)} aria-label="Xóa bộ lọc" title="Xóa bộ lọc">
            <X size={15} />
          </button>
        )}
      </div>
      <button className={'cp-popfilter' + (count ? ' has' : '')} aria-haspopup="dialog"
        onClick={() => setOpen(true)} aria-label="Bộ lọc">
        <SlidersHorizontal size={16} /><span>Bộ lọc</span>{count > 0 && <b>{count}</b>}
      </button>
      {open && <MobileFilters query={query} change={change} close={() => setOpen(false)} />}
    </div>
  )
}

function UpdatedAt({ item, full = false }) {
  const time = item.resolvedAt || item.lastMessageAt || item.updatedAt || item.createdAt
  const date = formatDateVi(time)
  const day = date.slice(0, 5)
  const clock = formatTimeVi(time)
  return (
    <time dateTime={time} title={formatDateTimeVi(time)}>
      {full ? day + ' · ' + clock : date === formatDateVi(new Date()) ? clock : day}
    </time>
  )
}

export function ComplaintTable({ items, accountId, choose }) {
  return (
    <div className="cp-table">
      <table aria-label="Danh sách khiếu nại">
        <thead>
          <tr>
            <th>Yêu cầu hỗ trợ</th><th>Khách hàng</th><th>Phụ trách</th>
            <th>Trạng thái</th><th>Cập nhật</th><th aria-label="Chi tiết" />
          </tr>
        </thead>
        <tbody>
          {items.map(item => (
            <tr key={item.id} onClick={() => choose(item.id)}>
              <td>
                <Link to={'/admin/complaints/' + item.id} onClick={e => e.stopPropagation()}>{item.subject}</Link>
                <small>{COMPLAINT_CATEGORY_LABELS[item.category]}{item.booking && ' · ' + item.booking.bookingCode}</small>
              </td>
              <td>{item.customer?.displayName || '—'}<small>{item.customer?.phone || item.customer?.email || '—'}</small></td>
              <td className={!item.assignedAdmin ? 'muted' : ''}>
                {item.assignedAdmin?.id === accountId ? 'Bạn' : item.assignedAdmin?.displayName || 'Chưa phân công'}
              </td>
              <td><ComplaintStatus status={item.status} /></td>
              <td><UpdatedAt item={item} full /></td>
              <td><ChevronRight size={16} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ComplaintQueue({ items, activeId }) {
  return (
    <div className="cp-entries">
      {items.map(item => (
        <Link className="cp-entry" key={item.id} to={'/admin/complaints/' + item.id}
          aria-current={String(item.id) === activeId ? 'true' : undefined}>
          <span><b title={item.subject}>{item.subject}</b><UpdatedAt item={item} /></span>
          <span><span className="cp-contact">{item.customer?.displayName || '—'}</span><ComplaintStatus status={item.status} /></span>
        </Link>
      ))}
    </div>
  )
}

export function ComplaintPager({ data, move }) {
  const first = data.page * pageSize
  return (
    <footer className="cp-pagebar">
      <span>{first + 1}–{first + data.items.length} trong {data.totalElements} yêu cầu</span>
      <button aria-label="Trang trước" disabled={!data.page} onClick={() => move(data.page - 1)}><ChevronLeft size={16} /></button>
      <button aria-label="Trang sau" disabled={data.page + 1 >= data.totalPages} onClick={() => move(data.page + 1)}><ChevronRight size={16} /></button>
    </footer>
  )
}
