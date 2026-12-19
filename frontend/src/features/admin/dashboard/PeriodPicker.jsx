import { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronDown, Check, X } from 'lucide-react'
import { DateInputVi } from '../../../components/ui/DateInputVi'
import { presets, presetRange, rangeLabel } from './dashboard'

export function PeriodPicker({ range, onApply }) {
  const picker = useRef(null)
  const [draft, setDraft] = useState(null)
  const [expanded, setExpanded] = useState(false)
  const open = expanded || !!draft
  const label = presets[range.preset] || rangeLabel(range)

  function close() {
    setDraft(null)
    setExpanded(false)
  }

  useEffect(() => {
    if (!open) return
    function dismiss(event) {
      if (!picker.current?.contains(event.target)) close()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])

  function select(next) {
    close()
    onApply(next)
  }

  return (
    <div ref={picker} className="ov-period" onKeyDown={event => {
      if (event.key === 'Escape' && !picker.current.querySelector('[role="dialog"]')) {
        close()
        picker.current.firstElementChild.focus()
      }
    }}>
      <button className="ov-btn" aria-label={label} title={label} aria-expanded={open}
        onClick={() => open ? close() : setExpanded(true)}>
        <CalendarDays size={17} />
        <span>{label}</span>
        <ChevronDown size={15} />
      </button>
      {expanded && (
        <div role="group" aria-label="Chọn kỳ báo cáo" className="ov-choices">
          {Object.entries(presets).map(([key, label]) => (
            <button key={key} aria-pressed={range.preset === key}
              onClick={() => select(presetRange(key))}>
              {label}{range.preset === key && <Check size={16} />}
            </button>
          ))}
          <button onClick={() => {
            setDraft({ from: range.from || '', to: range.to || '' })
            setExpanded(false)
          }}>Tùy chọn ngày <CalendarDays size={16} /></button>
        </div>
      )}
      {draft && (
        <form className="ov-dates" onSubmit={e => {
          e.preventDefault()
          if (draft.from && draft.to && draft.from > draft.to) return
          select(draft.from || draft.to ? { ...draft, preset: 'CUSTOM' } : presetRange('ALL'))
        }}>
          <div className="flex items-center justify-between">
            <strong>Khoảng thời gian</strong>
            <button type="button" autoFocus onClick={close} aria-label="Đóng bộ lọc"><X size={18} /></button>
          </div>
          <div>
            <label htmlFor="dashboard-from">Từ ngày</label>
            <DateInputVi id="dashboard-from" value={draft.from} max={draft.to} allowClear
              dialogLabel="Chọn ngày bắt đầu" onChange={from => setDraft({ ...draft, from })} />
          </div>
          <div>
            <label htmlFor="dashboard-to">Đến ngày</label>
            <DateInputVi id="dashboard-to" value={draft.to} min={draft.from} allowClear
              dialogLabel="Chọn ngày kết thúc" onChange={to => setDraft({ ...draft, to })} />
          </div>
          <button className="ov-btn ov-primary">Áp dụng</button>
        </form>
      )}
    </div>
  )
}
