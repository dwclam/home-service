import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Check, ChevronDown, MessageSquare, Star } from 'lucide-react'
import { getMyServicesPage } from '../../features/catalog/api'
import { ProviderPageHeading } from '../../features/provider/components/ProviderPageHeading'
import { ProviderPagination } from '../../features/provider/components/ProviderPagination'
import { useMenu } from '../../features/provider/components/useMenu'
import {
  getProviderReviews,
  getProviderReviewSummary,
} from '../../features/review/providerReviewApi'
import { formatDateTimeVi } from '../../lib/date'
import '../../features/provider/reviews.css'

const PAGE_SIZE = 10
const RATINGS = [5, 4, 3, 2, 1]
const RATING_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  ...RATINGS.map(star => ({ key: String(star), label: star + ' sao' })),
]

function ServiceFilter({ services, value, onChange }) {
  const menu = useMenu()
  const options = [
    { id: 'ALL', title: 'Tất cả gói dịch vụ' },
    ...services.map(service => ({ id: String(service.id), title: service.title })),
  ]
  const selected = options.find(option => option.id === value) ?? options[0]

  function navigate(event) {
    const items = event.currentTarget.children
    const index = Array.from(items).indexOf(event.target)
    const next = {
      ArrowDown: (index + 1) % items.length,
      ArrowUp: (index + items.length - 1) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key]
    if (next == null) return
    event.preventDefault()
    items[next].focus()
  }

  return (
    <div className="prv-filter" {...menu.root}>
      <button type="button" {...menu.trigger} aria-haspopup="listbox"
        aria-label={'Lọc theo dịch vụ, ' + selected.title} title={selected.title}
        onKeyDown={event => {
          if (!menu.open && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
            event.preventDefault()
            menu.trigger.onClick()
          }
        }}>
        <span className="truncate">{selected.title}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {menu.open && (
        <div role="listbox" aria-label="Gói dịch vụ" onKeyDown={navigate}>
          {options.map(({ id, title }) => (
            <button type="button" key={id} role="option" tabIndex={-1} title={title}
              autoFocus={id === value} aria-selected={id === value}
              onClick={() => {
                menu.close()
                if (id !== value) onChange(id)
              }}>
              <span className="truncate">{title}</span>
              {id === value && <Check size={16} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function StarRow({ rating }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={rating + ' sao'}>
      {[1, 2, 3, 4, 5].map(star => (
        <Star key={star} size={16} aria-hidden="true"
          className={star <= rating ? 'fill-amber-400 text-amber-400' : 'text-neutral-300'} />
      ))}
    </span>
  )
}

function RatingSummary({ summary }) {
  const total = Number(summary?.totalReviews || 0)
  const average = Number(summary?.averageRating || 0)

  return (
    <section className="np-box prv-summary" aria-label="Tổng hợp đánh giá" aria-busy={!summary}>
      {summary ? (
        <>
          <div className="prv-score">
            <strong className="font-display text-4xl text-ink">{average.toFixed(1)}</strong>
            <StarRow rating={Math.round(average)} />
            <p>{total} lượt đánh giá</p>
          </div>
          <div className="prv-distribution">
            {RATINGS.map(star => {
              const count = Number(summary.ratingCounts?.[star] ?? 0)
              const percent = total > 0 ? Math.round((count / total) * 100) : 0
              return (
                <div className="contents" key={star}>
                  <span className="font-medium">{star} sao</span>
                  <div className="h-2 rounded-full bg-[#edf4ff] overflow-hidden" aria-hidden="true">
                    <div className="h-full rounded-full bg-primary-600" style={{ width: percent + '%' }} />
                  </div>
                  <span className="text-right">{count}</span>
                </div>
              )
            })}
          </div>
        </>
      ) : (
        <div className="prv-placeholder col-span-full animate-pulse rounded-lg bg-[#f5f9fe]" />
      )}
    </section>
  )
}

function ReviewItem({ review }) {
  const service = useRef(null)
  const comment = useRef(null)
  const [expanded, setExpanded] = useState(false)
  const [truncated, setTruncated] = useState(false)

  useEffect(() => {
    if (expanded) return
    const title = service.current
    const message = comment.current
    const observer = new ResizeObserver(() => {
      setTruncated(title.scrollWidth > title.clientWidth ||
        (message !== null && message.scrollHeight > message.clientHeight))
    })
    observer.observe(title)
    if (message) observer.observe(message)
    return () => observer.disconnect()
  }, [expanded, review.serviceTitle, review.comment])

  return (
    <article className="prv-entry">
      <header className="flex items-start justify-between gap-2">
        <div className="flex items-center flex-wrap gap-x-3 gap-y-1 min-w-0">
          <h2 className="font-semibold text-ink">{review.customerName || 'Khách hàng'}</h2>
          <StarRow rating={review.rating} />
        </div>
        <time dateTime={review.createdAt}>{formatDateTimeVi(review.createdAt)}</time>
      </header>
      <p className="prv-service">
        <span ref={service} className={expanded ? '' : 'truncate'} title={review.serviceTitle}>
          {review.serviceTitle}
        </span>
        {review.bookingCode && <span className="prv-code">{review.bookingCode}</span>}
      </p>
      {review.comment && (
        <p ref={comment} className={`mt-1.5 leading-relaxed whitespace-pre-line ${expanded ? '' : 'line-clamp-3'}`}>
          {review.comment}
        </p>
      )}
      {truncated && (
        <button type="button" className="np-link mt-1" aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Thu gọn' : 'Xem thêm'}
        </button>
      )}
    </article>
  )
}

export const ProviderReviewsPage = () => {
  const [now, setNow] = useState(() => new Date())
  const [services, setServices] = useState([])
  const [selectedServiceId, setSelectedServiceId] = useState('ALL')
  const [ratingFilter, setRatingFilter] = useState('ALL')
  const [currentPage, setCurrentPage] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)

  const [summary, setSummary] = useState(null)
  const [pageData, setPageData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 1,
  })
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const triggerReload = () => {
    setIsLoading(true)
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    let isMounted = true
    getMyServicesPage({ page: 0, size: 50 })
      .then((res) => {
        if (isMounted) setServices(res?.pageData?.items || [])
      })
      .catch(() => {
        // Dropdown lọc dịch vụ là tùy chọn
      })
    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    let isMounted = true
    const fetchAll = async () => {
      try {
        const [sumRes, listRes] = await Promise.all([
          getProviderReviewSummary({ serviceId: selectedServiceId }),
          getProviderReviews({
            serviceId: selectedServiceId,
            rating: ratingFilter,
            page: currentPage,
            size: PAGE_SIZE,
          }),
        ])
        if (!isMounted) return
        setSummary(sumRes)
        setPageData(listRes.pageData)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted) return
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải danh sách đánh giá.'
        )
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    fetchAll()
    return () => {
      isMounted = false
    }
  }, [selectedServiceId, ratingFilter, currentPage, reloadTick])

  const reviews = pageData.items || []

  const changeRating = (rating) => {
    if (rating === ratingFilter && currentPage === 0) return
    setIsLoading(true)
    setRatingFilter(rating)
    setCurrentPage(0)
  }

  const changePage = (page) => {
    if (page === currentPage) return
    setIsLoading(true)
    setCurrentPage(page)
  }

  return (
    <main className="np-main prv-page">
      <ProviderPageHeading title="Đánh giá" now={now}>
        <ServiceFilter services={services} value={selectedServiceId} onChange={id => {
          setIsLoading(true)
          setSummary(null)
          setSelectedServiceId(id)
          setCurrentPage(0)
        }} />
      </ProviderPageHeading>

      {!errorMessage && <RatingSummary summary={summary} />}

      <section className="np-box prv-reviews" aria-label="Đánh giá từ khách hàng">
        <div className="prv-tabs" role="group" aria-label="Lọc theo số sao">
          {RATING_TABS.map(tab => (
            <button key={tab.key} type="button" aria-pressed={ratingFilter === tab.key}
              onClick={() => changeRating(tab.key)}>
              {tab.label}
            </button>
          ))}
        </div>

        <div className="prv-list" role="region" aria-label="Danh sách đánh giá" tabIndex={0} aria-busy={isLoading}>
          {isLoading ? (
            <div className="np-empty" role="status">Đang tải đánh giá…</div>
          ) : errorMessage ? (
            <div className="np-empty" role="alert">
              <AlertCircle className="text-red-500" />
              {errorMessage}
              <button className="np-link" onClick={triggerReload}>Thử lại</button>
            </div>
          ) : reviews.length === 0 ? (
            <div className="np-empty" role="status">
              <MessageSquare />
              {ratingFilter === 'ALL' ? 'Chưa có đánh giá nào' : 'Không có đánh giá ' + ratingFilter + ' sao'}
            </div>
          ) : (
            reviews.map(review => <ReviewItem key={review.id} review={review} />)
          )}
        </div>

        {!isLoading && !errorMessage && reviews.length > 0 && (
          <ProviderPagination data={pageData} unit="đánh giá" label="Phân trang đánh giá"
            onPageChange={changePage} scrollToTop={false} />
        )}
      </section>
    </main>
  )
}

export default ProviderReviewsPage
