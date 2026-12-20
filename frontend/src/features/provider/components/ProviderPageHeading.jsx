import { CalendarDays } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatDateVi, formatTimeVi } from '../../../lib/date'

const weekdays = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy']

export function ProviderPageHeading({ title, now, linkLabel, children }) {
  return (
    <header className="flex items-center justify-between gap-2">
      <div>
        <h1 aria-label={title + ' Đối tác'}
          className="relative w-fit font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-ink">
          {title}
          <svg className="absolute -top-[7px] -right-[23px] w-[23px]" aria-hidden="true" viewBox="0 0 33 32">
            <path d="M6 13 10 3M14 18l11-9M19 25l10-1" stroke="#ffb629" strokeWidth="4.2" strokeLinecap="round" />
          </svg>
        </h1>
        <p className="mt-1 text-xs sm:text-[13px] text-[#586e8a]">
          {weekdays[now.getDay()]}, {formatDateVi(now)} <span className="mx-1">·</span> {formatTimeVi(now)}
        </p>
      </div>
      {linkLabel && (
        <Link className="np-button border-[#cddff6] bg-white hover:border-blue-300 hover:text-blue-700"
          to="/provider/availability" aria-label={linkLabel}>
          <CalendarDays size={16} /><span>{linkLabel}</span>
        </Link>
      )}
      {children}
    </header>
  )
}
