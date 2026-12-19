import { useState } from 'react'
import { Check, SlidersHorizontal } from 'lucide-react'
import { PeriodPicker } from '../dashboard/PeriodPicker'
import { PaymentDrawer } from '../payments/PaymentDrawer'
import { PaymentFilterBar } from '../payments/PaymentToolbar'
import { accountLabels, emptyOptions, refundLabels } from './refundList'

const statusField = ['status', 'Trạng thái', refundLabels]
const accountField = ['status', 'Tài khoản nhận', accountLabels]

function FilterDrawer({ queue, filters, onClose, onChange }) {
  const { range, status, bookingId, paymentTransactionId } = filters
  const [draft, setDraft] = useState({ range, status, bookingId, paymentTransactionId })
  const [, label, labels] = queue ? accountField : statusField
  const idFields = [['bookingId', 'ID đơn đặt lịch']]
  if (!queue) idFields.push(['paymentTransactionId', 'ID giao dịch thu'])

  function apply(event) {
    event.preventDefault()
    onChange(draft)
    onClose()
  }

  return (
    <PaymentDrawer title="Bộ lọc" className="filters" onClose={onClose} footer={
      <>
        <button className="ov-btn" onClick={() => setDraft(emptyOptions)}>Đặt lại</button>
        <button className="ov-btn ov-primary" form="refund-ids" type="submit">Áp dụng</button>
      </>
    }>
      <h3>{queue ? 'Ngày tạo giao dịch' : 'Ngày lập lệnh'}</h3>
      <PeriodPicker range={draft.range} onApply={range => setDraft({ ...draft, range })} />
      <h3>{label}</h3>
      {Object.entries({ ALL: 'Tất cả', ...labels }).map(([key, name]) => (
        <button className="ov-row" key={key} aria-pressed={draft.status === key}
          onClick={() => setDraft({ ...draft, status: key })}>
          {name}{draft.status === key && <Check size={18} />}
        </button>
      ))}
      <form id="refund-ids" onSubmit={apply}>
        <h3>Tra cứu theo ID</h3>
        {idFields.map(([field, name]) => (
          <label key={field}>{name}
            <input inputMode="numeric" pattern="[1-9][0-9]*" title="ID phải là số nguyên dương"
              value={draft[field]} onChange={e => setDraft({ ...draft, [field]: e.target.value.trim() })} />
          </label>
        ))}
      </form>
    </PaymentDrawer>
  )
}

export function RefundToolbar({ queue, onSwitch, filters, onChange, onReset }) {
  const [showFilters, setShowFilters] = useState(false)
  const openFilters = () => setShowFilters(true)
  const extra = Number(!!filters.bookingId) + Number(!!filters.paymentTransactionId)
  const count = extra + Number(filters.status !== 'ALL') + Number(filters.range.preset !== 'ALL')
  return (
    <>
      <div className="topline">
        <div className="bk-tabs" role="group" aria-label="Loại danh sách">
          <button aria-pressed={!queue} onClick={() => onSwitch(false)}>Lệnh hoàn tiền</button>
          <button aria-pressed={queue} onClick={() => onSwitch(true)}>Chờ lập lệnh</button>
        </div>
      </div>
      <PaymentFilterBar fields={[queue ? accountField : statusField]} filters={filters}
        count={count} filtered={Boolean(count || filters.keyword)} onOpenFilters={openFilters}
        onChange={onChange} onReset={onReset}
        hint={queue ? 'Tìm email, mã đơn, giao dịch, mã VNPay' : 'Tìm email, mã đơn, lệnh hoàn, mã chuyển khoản'}
        shortHint="Tìm email hoặc mã">
        <button className={'ov-btn' + (extra ? ' chosen' : '')} aria-haspopup="dialog" onClick={openFilters}>
          <SlidersHorizontal size={16} />Lọc thêm{extra > 0 && ' (' + extra + ')'}
        </button>
      </PaymentFilterBar>
      {showFilters && <FilterDrawer queue={queue} filters={filters} onChange={onChange}
        onClose={() => setShowFilters(false)} />}
    </>
  )
}
