import { useEffect, useRef, useState } from 'react'
import { Check, Search, SlidersHorizontal, X } from 'lucide-react'
import { BOOKING_STATUS_CONFIG } from '../../../constants/status'

const tabs = { ALL: 'Tất cả', UPCOMING: 'Sắp tới', ENDED: 'Đã kết thúc' }

function StatusFilter({ status, onSelect }) {
  const [open, setOpen] = useState(false)
  const panel = useRef(null)
  const trigger = useRef(null)

  useEffect(() => {
    if (!open) return
    function dismiss(event) {
      if (!panel.current?.contains(event.target) && !trigger.current?.contains(event.target)) setOpen(false)
    }
    function escape(event) {
      if (event.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return (
    <>
      <button ref={trigger} className="ph-btn" aria-label="Bộ lọc" aria-expanded={open}
        aria-controls="booking-status-filter" onClick={() => setOpen(!open)}>
        <SlidersHorizontal size={17} /><span>Bộ lọc</span>
      </button>
      {open && (
        <div className="ph-filter agenda-filter" id="booking-status-filter" role="group" aria-label="Trạng thái đơn" ref={panel}>
          {Object.entries({ '': { label: 'Tất cả trạng thái' }, ...BOOKING_STATUS_CONFIG }).map(([value, item]) => (
            <button key={value} aria-pressed={status === value} onClick={() => {
              onSelect(value)
              setOpen(false)
              trigger.current.focus()
            }}>
              {item.label}{status === value && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
    </>
  )
}

export function AgendaToolbar({ agenda }) {
  const { filters: { view, status }, select, reset, search, setSearch } = agenda
  const applied = view === 'DUE' ? 'Cần thanh toán' : BOOKING_STATUS_CONFIG[status]?.label
  return (
    <>
      <div className="ph-tools agenda-tools">
        <div className="agenda-tabs" role="group" aria-label="Lọc theo lịch hẹn">
          {Object.entries(tabs).map(([value, label]) => (
            <button key={value} aria-pressed={view === value || (view === 'DUE' && value === 'ALL')}
              onClick={() => select(value)}>{label}</button>
          ))}
        </div>
        <label className="ph-search">
          <Search size={17} className="shrink-0" />
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} maxLength={200}
            aria-label="Tìm dịch vụ, mã đơn, đối tác hoặc địa chỉ" placeholder="Tìm dịch vụ, mã đơn, đối tác" />
        </label>
        <StatusFilter status={status} onSelect={next => select('ALL', next)} />
      </div>
      {applied && (
        <div className="ph-applied">
          <button className="ph-link inline-flex items-center gap-2" onClick={() => select('ALL')}>
            {applied}<X size={15} />
          </button>
          <button className="ml-auto ph-link" onClick={() => reset()}>Đặt lại</button>
        </div>
      )}
    </>
  )
}
