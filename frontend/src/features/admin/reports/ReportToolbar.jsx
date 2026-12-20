import { useState } from 'react'
import { CalendarDays, CircleHelp } from 'lucide-react'
import { DateInputVi } from '../../../components/ui/DateInputVi'
import { ChoiceMenu } from '../bookings/BookingToolbar'
import { presets, rangeLabel } from '../dashboard/dashboard'
import { PaymentDrawer } from '../payments/PaymentDrawer'
import { ProviderFilter } from './ProviderFilter'
import { bookings, cash, reportRange } from './reports'

const periods = [
  ['MONTH', presets.MONTH], ['TODAY', presets.TODAY], ['7D', presets['7D']],
  ['LAST_MONTH', 'Tháng trước'], ['ALL', presets.ALL], ['CUSTOM', 'Tùy chọn ngày…'],
]

function DateRangeDialog({ range, basis, onApply, onClose }) {
  const [from, setFrom] = useState(range.from || '')
  const [to, setTo] = useState(range.to || '')
  const invalid = Boolean(from && to && from > to)

  function apply(event) {
    event.preventDefault()
    if (!invalid) onApply(from || to ? { preset: 'CUSTOM', from, to } : reportRange('ALL'))
  }

  return (
    <PaymentDrawer centered title="Chọn khoảng ngày" onClose={onClose} footer={<>
      <button className="ov-btn" onClick={onClose}>Hủy</button>
      <button className="ov-btn ov-primary" type="submit" form="report-dates" disabled={invalid}>Áp dụng</button>
    </>}>
      <p className="text-neutral-500">{basis} (giờ Việt Nam)</p>
      <form id="report-dates" onSubmit={apply} className="grid grid-cols-1 min-[440px]:grid-cols-2 gap-3"
        onKeyDown={e => {
          if (e.key === 'Escape' && e.currentTarget.querySelector('[role="dialog"]')) e.preventDefault()
        }}>
        <div>
          <label htmlFor="report-from">Từ ngày</label>
          <DateInputVi id="report-from" value={from} onChange={setFrom} allowClear dialogLabel="Chọn ngày bắt đầu" />
        </div>
        <div>
          <label htmlFor="report-to">Đến ngày</label>
          <DateInputVi id="report-to" value={to} onChange={setTo} allowClear dialogLabel="Chọn ngày kết thúc" />
        </div>
        {invalid && <p className="col-span-full text-red-700" role="alert">Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.</p>}
      </form>
    </PaymentDrawer>
  )
}

export function ReportToolbar({ report, filters, onChange, onSwitch, onHelp, onReset }) {
  const [custom, setCustom] = useState(false)
  const { range, provider } = filters
  const field = report === bookings ? 'settlementStatus' : 'type'
  const selected = filters[field]
  const changed = selected !== 'ALL' || range.preset !== 'MONTH' || (report === bookings && provider)

  return (
    <>
      <div className="topline">
        <div className="bk-tabs" role="group" aria-label="Loại báo cáo">
          {[bookings, cash].map(tab => (
            <button key={tab.key} aria-pressed={tab === report} onClick={() => onSwitch(tab)}>{tab.label}</button>
          ))}
        </div>
        <button className="report-help" aria-label="Cách tính" aria-haspopup="dialog" onClick={onHelp}>
          <CircleHelp size={16} /><span>Cách tính</span>
        </button>
      </div>
      <div className="bk-toolbar">
        <ChoiceMenu className="bk-sort report-range" buttonClassName="ov-btn" label="Thời gian"
          selected={range.preset === 'CUSTOM' ? null : range.preset} options={periods}
          onSelect={preset => preset === 'CUSTOM' ? setCustom(true) : onChange({ range: reportRange(preset) })}>
          <CalendarDays size={16} /><span>{rangeLabel(range)}</span>
        </ChoiceMenu>
        <ChoiceMenu key={field} className={'bk-sort' + (selected !== 'ALL' ? ' selected' : '')}
          buttonClassName="ov-btn" label={report.filter} selected={selected} options={Object.entries(report.options)}
          onSelect={value => onChange({ [field]: value })}>
          <span className="truncate">{report.options[selected]}</span>
        </ChoiceMenu>
        {report === bookings && <ProviderFilter selected={provider} onChange={onChange} />}
        {changed && <button className="ov-link report-reset" onClick={onReset}>Đặt lại</button>}
      </div>
      {custom && (
        <DateRangeDialog range={range} basis={report.basis} onClose={() => setCustom(false)}
          onApply={next => { setCustom(false); onChange({ range: next }) }} />
      )}
    </>
  )
}
