import { useEffect, useRef, useState } from 'react'
import { Check, SlidersHorizontal, X } from 'lucide-react'
import { GATEWAY_EVENT_TYPE_LABELS } from '../../../constants/status'
import { ChoiceMenu, ToolbarSearch } from '../bookings/BookingToolbar'
import { PeriodPicker } from '../dashboard/PeriodPicker'
import { PaymentDrawer } from './PaymentDrawer'
import { defaultOptions, eventLabels, kindLabels, paymentLabels } from './paymentList'

const paymentFields = [
  ['status', 'Trạng thái', paymentLabels],
  ['kind', 'Khoản thu', kindLabels],
]
const eventFields = [
  ['status', 'Trạng thái', eventLabels],
  ['kind', 'Loại sự kiện', GATEWAY_EVENT_TYPE_LABELS],
]

function FilterMenu({ label, value, labels, onSelect }) {
  return (
    <ChoiceMenu className={'bk-sort' + (value !== 'ALL' ? ' selected' : '')}
      buttonClassName="ov-btn" label={label} selected={value} onSelect={onSelect}
      options={[['ALL', 'Tất cả ' + label.toLowerCase()], ...Object.entries(labels)]}>
      <span title={labels[value]}>{labels[value] || label}</span>
    </ChoiceMenu>
  )
}

function CompactFilters({ fields, events, filters, onChange, onClose }) {
  const [draft, setDraft] = useState(() => ({
    status: filters.status, kind: filters.kind, range: filters.range,
  }))
  return (
    <PaymentDrawer title="Bộ lọc" className="filters" onClose={onClose} footer={
      <>
        <button className="ov-btn" onClick={() => setDraft(defaultOptions)}>Đặt lại</button>
        <button className="ov-btn ov-primary" onClick={() => {
          onChange(draft)
          onClose()
        }}>Áp dụng</button>
      </>
    }>
      <h3>{events ? 'Ngày nhận' : 'Ngày tạo'}</h3>
      <PeriodPicker range={draft.range} onApply={range => setDraft({ ...draft, range })} />
      {fields.map(([key, label, labels]) => (
        <section key={key}>
          <h3>{label}</h3>
          {Object.entries({ ALL: 'Tất cả', ...labels }).map(([value, name]) => (
            <button className="ov-row" key={value} aria-pressed={draft[key] === value}
              onClick={() => setDraft({ ...draft, [key]: value })}>
              {name}{draft[key] === value && <Check size={18} />}
            </button>
          ))}
        </section>
      ))}
    </PaymentDrawer>
  )
}

function QuickFilters({ events, filters, onChange, quickFilter, onQuickFilter }) {
  if (events) {
    return (
      <>
        <label>
          <input type="checkbox" checked={filters.status === 'NEEDS_REVIEW'}
            onChange={e => onChange({ status: e.target.checked ? 'NEEDS_REVIEW' : 'ALL' })} />
          Cần kiểm tra
        </label>
        <label>
          <input type="checkbox" checked={filters.orphanOnly}
            onChange={e => onChange({ orphanOnly: e.target.checked })} />
          Chưa khớp giao dịch
        </label>
      </>
    )
  }
  return (
    <>
      <label>
        <input type="checkbox" checked={quickFilter === 'needsAttention'}
          onChange={e => onQuickFilter(e.target.checked ? 'needsAttention' : null)} />
        Cần kiểm tra
      </label>
      <label>
        <input type="checkbox" checked={quickFilter === 'pendingRefundObligation'}
          onChange={e => onQuickFilter(e.target.checked ? 'pendingRefundObligation' : null)} />
        Còn phải hoàn
      </label>
    </>
  )
}

export function PaymentToolbar({ events, filters, onChange, onSwitch, quickFilter, onQuickFilter, filtered, onReset }) {
  const [showFilters, setShowFilters] = useState(false)
  const fields = events ? eventFields : paymentFields
  const count = Number(filters.kind !== 'ALL') + Number(filters.status !== 'ALL') +
    Number(filters.range.preset !== 'ALL')
  return (
    <>
      <div className="topline">
        <div role="group" className="bk-tabs" aria-label="Loại danh sách">
          <button aria-pressed={!events} onClick={() => onSwitch(false)}>Thanh toán</button>
          <button aria-pressed={events} onClick={() => onSwitch(true)}>Sự kiện VNPay</button>
        </div>
        <div className="fast">
          <QuickFilters events={events} filters={filters} onChange={onChange}
            quickFilter={quickFilter} onQuickFilter={onQuickFilter} />
        </div>
      </div>
      <PaymentFilterBar fields={fields} filters={filters} onChange={onChange} count={count}
        filtered={filtered} onReset={onReset} onOpenFilters={() => setShowFilters(true)}
        hint={events ? 'Tìm tham chiếu, mã cổng, khóa sự kiện' : 'Tìm mã đơn, mã giao dịch, mã VNPay'}
        shortHint={events ? 'Tìm mã cổng, tham chiếu' : 'Tìm mã đơn, giao dịch'} />
      {showFilters && <CompactFilters fields={fields} events={events} filters={filters}
        onChange={onChange} onClose={() => setShowFilters(false)} />}
    </>
  )
}

export function PaymentFilterBar({
  fields, filters, onChange, count, filtered, onReset, onOpenFilters, hint, shortHint, children,
}) {
  const [draft, setDraft] = useState(null)
  const timer = useRef(null)
  const toolbar = useRef(null)
  const [compact, setCompact] = useState(false)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < 280))
    observer.observe(toolbar.current.querySelector('input'))
    return () => {
      observer.disconnect()
      clearTimeout(timer.current)
    }
  }, [])

  function search(value) {
    clearTimeout(timer.current)
    setDraft(null)
    const keyword = value.trim()
    if (keyword !== filters.keyword) onChange({ keyword })
  }

  function type(value) {
    clearTimeout(timer.current)
    setDraft(value)
    timer.current = setTimeout(() => search(value), 350)
  }

  return (
    <div className="bk-toolbar" ref={toolbar} onKeyDown={event => {
      if (event.key === 'Escape' && event.target.closest('.bk-search')) {
        search('')
        event.target.blur()
      }
    }}>
      <ToolbarSearch value={draft ?? filters.keyword} setValue={type} onSearch={search}
        placeholder={compact ? shortHint : hint} />
      <div className="wide">
        {fields.map(([key, name, labels]) => (
          <FilterMenu key={key} label={name} labels={labels} value={filters[key]}
            onSelect={value => onChange({ [key]: value })} />
        ))}
        <div className={filters.range.preset === 'ALL' ? '' : 'selected'}>
          <PeriodPicker range={filters.range} onApply={range => onChange({ range })} />
        </div>
        {children}
      </div>
      <button className={'ov-btn compact' + (count ? ' chosen' : '')} aria-haspopup="dialog"
        onClick={onOpenFilters}>
        <SlidersHorizontal size={16} /> Lọc {count > 0 && <b>{count}</b>}
      </button>
      {filtered && (
        <button className="ov-link reset" title="Xóa bộ lọc" aria-label="Xóa bộ lọc" onClick={() => {
          clearTimeout(timer.current)
          setDraft(null)
          onReset()
        }}>
          <X size={15} /><span>Xóa lọc</span>
        </button>
      )}
    </div>
  )
}
