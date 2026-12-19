import { ChevronDown, ChevronLeft, ChevronRight, Clock3, MailWarning } from 'lucide-react'
import { formatDateTimeVi } from '../../../lib/date'
import { canReissue, PAGE_SIZE, statusLabels, submittedAt } from './applications'

export function ApplicationTabs({ status, total, pending, change }) {
  const counts = { PENDING_REVIEW: pending, [status]: total }
  const options = Object.entries(statusLabels)
  return (
    <div className="bk-tabs" role="group" aria-label="Trạng thái hồ sơ">
      {options.map(([key, label]) => (
        <button key={key} aria-pressed={key === status} onClick={() => change(key)}>
          {label}{counts[key] != null && <span>{counts[key]}</span>}
        </button>
      ))}
      <label className="bk-pick" data-selected={status !== 'PENDING_REVIEW'}>
        {status === 'PENDING_REVIEW' ? 'Trạng thái khác' : statusLabels[status]}
        <ChevronDown size={16} />
        <select aria-label="Trạng thái hồ sơ" value={status} onChange={e => change(e.target.value)}>
          {options.map(([key, label]) => (
            <option value={key} key={key}>{label}{counts[key] != null && ' (' + counts[key] + ')'}</option>
          ))}
        </select>
      </label>
    </div>
  )
}

function Summary({ item }) {
  if (canReissue(item)) {
    const failed = item.credentialsEmailStatus === 'FAILED'
    return (
      <span className={'pa-issue ' + item.credentialsEmailStatus}>
        {failed ? <MailWarning size={15} /> : <Clock3 size={14} />}
        {failed ? 'Gửi mật khẩu thất bại' : 'Chưa xác nhận gửi thư'}
      </span>
    )
  }
  return <span>{item.applicantName}{item.city && <><i>·</i>{item.city}</>}</span>
}

export function ApplicationList({ data, selectedId, select, changePage, move }) {
  const { items, page, totalElements, totalPages } = data
  const start = page * PAGE_SIZE
  return (
    <section className="pa-list" aria-label="Danh sách hồ sơ">
      <div className="pa-rows" data-full={items.length === PAGE_SIZE}>
        {items.map((item, index) => (
          <button key={item.id} className="pa-entry" onClick={() => select(index)}
            onKeyDown={event => {
              if (event.altKey || event.ctrlKey || event.metaKey) return
              if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
              event.preventDefault()
              move(event.key === 'ArrowUp' ? -1 : 1, index, true)
            }}
            aria-current={item.id === selectedId ? 'true' : undefined}>
            <span className="pa-item-name">
              <b title={item.businessName}>{item.businessName}</b>
              <time dateTime={item.createdAt} title={formatDateTimeVi(item.createdAt)}>
                {submittedAt(item.createdAt)}
              </time>
            </span>
            <span className="pa-item-info"><Summary item={item} /></span>
          </button>
        ))}
      </div>
      <div className="bk-pages">
        <span>{start + 1}–{start + items.length} trong {totalElements} hồ sơ</span>
        <button aria-label="Trang trước" disabled={page === 0} onClick={() => changePage(page - 1)}>
          <ChevronLeft size={16} />
        </button>
        <button aria-label="Trang sau" disabled={page + 1 >= totalPages} onClick={() => changePage(page + 1)}>
          <ChevronRight size={16} />
        </button>
      </div>
    </section>
  )
}
