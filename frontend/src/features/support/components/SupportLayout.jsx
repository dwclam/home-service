import { ArrowLeft, ChevronDown, CreditCard, Headset, Phone, Wrench } from 'lucide-react'
import supportCat from '../../../assets/support-cat.svg'
import { HistoryHeader } from '../../../components/customer/HistoryLayout'
import { COMPLAINT_CATEGORY_LABELS } from '../../../constants/status'
import '../support.css'

const icons = { SERVICE: Wrench, PAYMENT: CreditCard, OTHER: Headset }

export function CategoryIcon({ category, size = 17 }) {
  const Icon = icons[category] || Headset
  return <Icon size={size} strokeWidth={size > 24 ? 1.5 : 1.8} aria-hidden="true" />
}

export function CategoryOptions() {
  return Object.entries(COMPLAINT_CATEGORY_LABELS).map(([key, label]) =>
    <option key={key} value={key}>{label}</option>)
}

export function SupportSelect({ icon, children, className = '', ...props }) {
  return (
    <div className={'support-select ' + className}>
      {icon}
      <select {...props}>
        <button type="button"><selectedcontent /></button>
        {children}
      </select>
      <ChevronDown size={16} aria-hidden="true" />
    </div>
  )
}

export function SupportLayout({ title, onBack, backDisabled = false, children }) {
  return (
    <div className="ph-history support-page nestify-section-enter">
      <HistoryHeader title={title} artwork={supportCat}>
        {onBack ? (
          <button type="button" className="support-back" onClick={onBack} disabled={backDisabled}>
            <ArrowLeft size={16} /> Hỗ trợ và khiếu nại
          </button>
        ) : (
          <div className="flex items-center gap-2 text-[13px] text-slate-600">
            <Phone size={15} aria-hidden="true" />
            <a href="tel:19006886" className="font-medium hover:text-primary-600">1900 6886</a>
            <span aria-hidden="true">·</span> 07:30 – 21:30
          </div>
        )}
      </HistoryHeader>
      {children}
    </div>
  )
}
