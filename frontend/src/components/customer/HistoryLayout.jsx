import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react'
import './history.css'

export function HistoryHeader({ title, artwork, children }) {
  return (
    <header className="ph-hero">
      <div>
        <h1 className="font-display font-bold text-ink">
          {title}
          <svg viewBox="0 0 33 32" aria-hidden="true">
            <path d="M6 13 10 3M14 18l11-9M19 25l10-1" fill="none" stroke="#ffb629" strokeWidth="4.2" strokeLinecap="round" />
          </svg>
        </h1>
        {children}
      </div>
      <img src={artwork} alt="" width="240" height="146" />
    </header>
  )
}

export function HistoryFooter({ data, onPage, onRefresh, refreshing }) {
  const { items, page, size, totalElements, totalPages } = data
  const offset = page * size

  return (
    <footer className="ph-foot">
      <span aria-live="polite">{offset + 1}–{offset + items.length} trong {totalElements} đơn đặt</span>
      <button className="ph-icon-btn mr-auto" title="Làm mới" aria-label="Làm mới" disabled={refreshing} onClick={onRefresh}>
        <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
      </button>
      <button className="ph-icon-btn ph-page-btn" aria-label="Trang trước" disabled={page === 0} onClick={() => onPage(page - 1)}>
        <ChevronLeft size={16} />
      </button>
      <button className="ph-icon-btn ph-page-btn" aria-label="Trang sau" disabled={page + 1 >= totalPages} onClick={() => onPage(page + 1)}>
        <ChevronRight size={16} />
      </button>
    </footer>
  )
}
