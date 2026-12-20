import { ChevronLeft, ChevronRight } from 'lucide-react'
import './pagination.css'

export function ProviderPagination({ data, search, unit, label, onPageChange, scrollToTop = true }) {
  const { page, size, totalElements, totalPages, items } = data
  const firstPage = Math.max(0, Math.min(page - 2, totalPages - 5))
  const pages = Array.from({ length: Math.min(totalPages, 5) }, (_, i) => firstPage + i)
  let summary = totalElements + ' ' + unit
  if (search) {
    summary = items.length + ' kết quả' + (totalPages > 1 ? ' trên trang này' : '')
  } else if (totalPages > 1) {
    const first = page * size + 1
    const last = Math.min((page + 1) * size, totalElements)
    summary = first + '–' + last + ' trong ' + totalElements + ' ' + unit
  }

  function goTo(next) {
    onPageChange(next)
    if (scrollToTop && window.matchMedia('(max-width: 780px)').matches) window.scrollTo({ top: 0 })
  }
  return (
    <footer className="np-pagination">
      <span>{summary}</span>
      {totalPages > 1 && (
        <nav aria-label={label}>
          <button aria-label="Trang trước" disabled={!page} onClick={() => goTo(page - 1)}><ChevronLeft size={16} /></button>
          {pages.map(index => (
            <button key={index} aria-current={page === index ? 'page' : undefined} onClick={() => goTo(index)}>{index + 1}</button>
          ))}
          <button aria-label="Trang tiếp" disabled={page + 1 >= totalPages} onClick={() => goTo(page + 1)}><ChevronRight size={16} /></button>
        </nav>
      )}
    </footer>
  )
}
