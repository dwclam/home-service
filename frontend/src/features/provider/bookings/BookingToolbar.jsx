import { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronDown, LayoutList, Search, Table2, X } from 'lucide-react'
import { DateInputVi } from '../../../components/ui/DateInputVi'
import { BOOKING_STATUS_CONFIG } from '../../../constants/status'
import { formatDateVi } from '../../../lib/date'
import { useMenu } from '../components/useMenu'
import { preset, statuses } from './bookingList'

function StatusTabs({ status, counts, selectStatus }) {
  const bar = useRef(null)
  const menu = useMenu()
  const [limit, setLimit] = useState(6)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width
      setLimit(1 + [296, 470, 618, 795, 962].filter(min => width >= min).length)
    })
    observer.observe(bar.current)
    return () => observer.disconnect()
  }, [])

  const more = statuses.slice(limit)
  const showSelected = more.includes(status)
  function tab(key) {
    return (
      <button key={key} aria-pressed={status === key}
        onClick={() => { if (menu.open) menu.close(); selectStatus(key) }}>
        {key === 'ALL' ? 'Tất cả' : BOOKING_STATUS_CONFIG[key].label}
        {key in counts && <span title={String(counts[key] ?? '')}>{counts[key] ?? '–'}</span>}
      </button>
    )
  }
  return (
    <div ref={bar} role="group" aria-label="Trạng thái đơn" className="pbk-tabs">
      {statuses.slice(0, limit).map(tab)}
      <div className="pbk-more" {...menu.root}>
        <button {...menu.trigger} aria-pressed={showSelected}>
          {showSelected ? BOOKING_STATUS_CONFIG[status].label : 'Khác'} <ChevronDown size={15} />
        </button>
        {menu.open && <div className="pbk-pop" role="group" aria-label="Trạng thái khác">{more.map(tab)}</div>}
      </div>
    </div>
  )
}

function DateForm({ range, apply }) {
  const [from, setFrom] = useState(range.from)
  const [to, setTo] = useState(range.to)
  const [error, setError] = useState('')
  function submit(event) {
    event.preventDefault()
    if (!from && !to) return apply(preset('ALL'))
    if (!from || !to) return setError('Chọn đủ ngày bắt đầu và ngày kết thúc.')
    if (from > to) return setError('Ngày bắt đầu phải trước hoặc trùng ngày kết thúc.')
    const label = from === to ? formatDateVi(from) : formatDateVi(from) + ' – ' + formatDateVi(to)
    apply({ key: 'CUSTOM', label, from, to })
  }

  return (
    <form className="pbk-pop pbk-date-form" onSubmit={submit} aria-label="Lọc theo lịch hẹn">
      <div className="pbk-presets">
        {['TODAY', 'THIS_WEEK', 'THIS_MONTH'].map(key => (
          <button type="button" key={key} aria-pressed={range.key === key}
            onClick={() => apply(preset(key))}>{preset(key).label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="provider-bookings-from">Từ ngày</label>
          <DateInputVi id="provider-bookings-from" size="sm" allowClear max={to} value={from}
            onChange={value => { setError(''); setFrom(value) }} />
        </div>
        <div>
          <label htmlFor="provider-bookings-to">Đến ngày</label>
          <DateInputVi id="provider-bookings-to" size="sm" allowClear min={from} value={to} popoverAlign="right"
            onChange={value => { setError(''); setTo(value) }} />
        </div>
      </div>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex justify-between items-center">
        <button type="button" className="np-link" onClick={() => apply(preset('ALL'))}>Xóa lọc</button>
        <button className="pbk-action pbk-primary">Áp dụng</button>
      </div>
    </form>
  )
}

function DateFilter({ range, selectRange }) {
  const menu = useMenu()
  const filtered = range.key !== 'ALL'
  function apply(next) {
    menu.close()
    selectRange(next)
  }
  return (
    <div className="pbk-dates" {...menu.root}>
      <button {...menu.trigger} className="pbk-date-trigger" aria-pressed={filtered}>
        <CalendarDays size={16} />
        {filtered ? range.label : 'Lọc ngày'}
        <ChevronDown size={15} />
      </button>
      {filtered && (
        <button aria-label="Xóa lọc ngày" onClick={() => apply(preset('ALL'))}><X size={15} /></button>
      )}
      {menu.open && <DateForm range={range} apply={apply} />}
    </div>
  )
}

export function BookingToolbar({ filters, table, setTable }) {
  const { keyword, setKeyword, range, selectRange, status, counts, selectStatus, list } = filters
  return (
    <>
      <StatusTabs status={status} counts={counts} selectStatus={selectStatus} />
      <div className="pbk-controls">
        <div className="pbk-search">
          <Search size={18} />
          <input value={keyword} onChange={event => setKeyword(event.target.value)}
            aria-label="Tìm đơn đặt lịch" title="Tìm theo mã đơn, dịch vụ, người nhận, số điện thoại hoặc địa chỉ"
            placeholder={list.data?.totalPages > 1 ? 'Tìm đơn trong trang này…' : 'Tìm mã đơn, dịch vụ, người nhận…'} />
          {keyword && <button aria-label="Xóa từ khóa tìm kiếm" onClick={() => setKeyword('')}><X size={16} /></button>}
        </div>
        <DateFilter range={range} selectRange={selectRange} />
        <div className="pbk-views" role="group" aria-label="Chế độ hiển thị danh sách đơn">
          <button aria-label="Hiển thị dạng thẻ" title="Hiển thị dạng thẻ" aria-pressed={!table} onClick={() => setTable(false)}>
            <LayoutList size={17} /><span>Thẻ</span>
          </button>
          <button aria-label="Hiển thị dạng bảng" title="Hiển thị dạng bảng" aria-pressed={table} onClick={() => setTable(true)}>
            <Table2 size={17} /><span>Bảng</span>
          </button>
        </div>
      </div>
    </>
  )
}
