import { useEffect, useRef, useState } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { DateInputVi } from '../../../components/ui/DateInputVi'
import { Select } from '../../../components/ui/Select'
import { PAYMENT_KIND_LABELS, PAYMENT_STATUS_CONFIG } from '../../../constants/status'
import { formatDateVi } from '../../../lib/date'

function HistorySearch({ keyword, onChange }) {
  const input = useRef(null)
  const timer = useRef(null)

  useEffect(() => {
    input.current.value = keyword
    return () => clearTimeout(timer.current)
  }, [keyword])

  function submit() {
    clearTimeout(timer.current)
    onChange({ keyword: input.current.value.trim(), bookingId: '' })
  }

  return (
    <form role="search" className="ph-search" onSubmit={event => { event.preventDefault(); submit() }}>
      <button type="submit" aria-label="Tìm kiếm"><Search size={16} /></button>
      <input
        ref={input}
        type="search"
        maxLength={100}
        autoComplete="off"
        defaultValue={keyword}
        placeholder="Tìm dịch vụ, mã đơn, mã giao dịch"
        aria-label="Tìm theo dịch vụ, mã đơn, mã giao dịch"
        onChange={() => {
          clearTimeout(timer.current)
          timer.current = setTimeout(submit, 350)
        }}
      />
    </form>
  )
}

function FilterForm({ filters, summary, onApply, onReset, onClose }) {
  const [draft, setDraft] = useState(filters)
  const invalid = Boolean(draft.fromDate && draft.toDate && draft.fromDate > draft.toDate)
  const set = (key, value) => setDraft(current => ({ ...current, [key]: value }))

  return (
    <form
      className="ph-filter nestify-modal-pop"
      id="payment-secondary-filters"
      aria-label="Bộ lọc thanh toán"
      onSubmit={event => {
        event.preventDefault()
        if (!invalid) {
          const { kind, status, fromDate, toDate } = draft
          onApply({ kind, status, fromDate, toDate })
        }
      }}
    >
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-[15px]">Bộ lọc thanh toán</h3>
        <button type="button" className="ph-icon-btn" aria-label="Đóng bộ lọc" onClick={onClose}><X size={17} /></button>
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="filter-payment-kind">Loại thanh toán</label>
        <Select id="filter-payment-kind" value={draft.kind} onChange={event => set('kind', event.target.value)}>
          <option value="">Tất cả loại thanh toán</option>
          {Object.entries(PAYMENT_KIND_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Select>
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="filter-payment-status">Trạng thái giao dịch</label>
        <Select id="filter-payment-status" value={draft.status} onChange={event => set('status', event.target.value)}>
          <option value="">Tất cả trạng thái</option>
          {Object.entries(PAYMENT_STATUS_CONFIG).map(([key, state]) => <option key={key} value={key}>{state.label}</option>)}
        </Select>
      </div>
      <div className="grid min-[370px]:grid-cols-2 gap-2.5">
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="filter-from-date">Từ ngày</label>
          <DateInputVi id="filter-from-date" value={draft.fromDate} onChange={date => set('fromDate', date)} allowClear hasError={invalid} />
        </div>
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor="filter-to-date">Đến ngày</label>
          <DateInputVi id="filter-to-date" value={draft.toDate} onChange={date => set('toDate', date)} popoverAlign="right" allowClear hasError={invalid} />
        </div>
      </div>
      {invalid && <p role="alert" className="text-red-600">Ngày bắt đầu không được sau ngày kết thúc.</p>}
      {summary && (summary.pendingPaymentCount > 0 || summary.pendingRefundCount > 0) && (
        <div className="grid justify-items-start gap-1 text-neutral-600">
          {summary.pendingPaymentCount > 0 && (
            <button type="button" className="ph-link" onClick={() => onApply({ status: 'PENDING', bookingId: '' })}>
              Xem giao dịch chờ thanh toán
            </button>
          )}
          <span>{summary.pendingPaymentCount} giao dịch đang mở · {summary.pendingRefundCount} khoản đang hoàn</span>
        </div>
      )}
      <div className="flex items-center justify-between">
        <button type="button" className="ph-link" onClick={onReset}>Xóa bộ lọc</button>
        <button type="submit" className="ph-btn ph-primary" disabled={invalid}>Áp dụng</button>
      </div>
    </form>
  )
}

export function HistoryToolbar({ filters, bookingCode, summary, error, onChange, onReset }) {
  const [open, setOpen] = useState(false)
  const panel = useRef(null)
  const trigger = useRef(null)
  const labels = [
    PAYMENT_KIND_LABELS[filters.kind],
    PAYMENT_STATUS_CONFIG[filters.status]?.label,
    filters.fromDate && 'Từ ' + formatDateVi(filters.fromDate),
    filters.toDate && 'Đến ' + formatDateVi(filters.toDate),
  ].filter(Boolean)

  function close() {
    setOpen(false)
    trigger.current.focus()
  }

  useEffect(() => {
    if (!open) return
    function dismiss(event) {
      if (!panel.current?.contains(event.target)) setOpen(false)
    }
    function onKey(event) {
      if (event.key === 'Escape' && !panel.current.querySelector('[role="dialog"]')) close()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <>
      <div className="ph-tools">
        <h2 className="font-semibold text-ink">Đơn đặt của tôi</h2>
        <HistorySearch keyword={filters.keyword} onChange={onChange} />
        <div ref={panel}>
          <button
            type="button" className="ph-btn" aria-label="Bộ lọc"
            ref={trigger} aria-expanded={open} aria-controls={open ? 'payment-secondary-filters' : undefined}
            onClick={() => setOpen(!open)}
          >
            <SlidersHorizontal size={16} />
            <span className="hidden sm:inline">Bộ lọc{labels.length > 0 && ' (' + labels.length + ')'}</span>
          </button>
          {open && (
            <FilterForm
              filters={filters} summary={summary} onClose={close}
              onApply={updates => { close(); onChange(updates) }}
              onReset={() => { close(); onReset() }}
            />
          )}
        </div>
      </div>
      {(bookingCode || labels.length > 0 || filters.keyword || error) && (
        <div className="ph-applied">
          {bookingCode && (
            <button className="ph-link inline-flex items-center gap-1" aria-label="Bỏ lọc theo đơn" onClick={() => onChange({ bookingId: '' })}>
              {bookingCode} <X size={14} />
            </button>
          )}
          {labels.length > 0 && <span>{labels.join(' · ')}</span>}
          <button className="ph-link ml-auto" onClick={onReset}>Xóa bộ lọc và từ khóa</button>
        </div>
      )}
    </>
  )
}
