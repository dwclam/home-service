import { useEffect, useState } from 'react'
import { Star, RefreshCw, AlertCircle } from 'lucide-react'

import {
  getProviderReviews,
  getProviderReviewSummary,
} from '../../features/review/providerReviewApi'
import { getMyServicesPage } from '../../features/catalog/api'
import { Button } from '../../components/ui/Button'
import { Select } from '../../components/ui/Select'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'

const PAGE_SIZE = 10

const RATING_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: '5', label: '5 sao' },
  { key: '4', label: '4 sao' },
  { key: '3', label: '3 sao' },
  { key: '2', label: '2 sao' },
  { key: '1', label: '1 sao' },
]

const formatDateTimeVi = (isoStr) => {
  if (!isoStr) return '—'
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(isoStr))
}

function StarRow({ rating }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} sao`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`w-4 h-4 ${
            star <= rating
              ? 'fill-amber-400 text-amber-400'
              : 'text-neutral-300'
          }`}
        />
      ))}
    </span>
  )
}

export const ProviderReviewsPage = () => {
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
  const totalReviews = Number(summary?.totalReviews || 0)

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="font-display text-2xl font-bold text-ink">
          Đánh giá từ khách hàng
        </h1>

        <Button
          type="button"
          variant="secondary"
          size="md"
          leftIcon={<RefreshCw className="w-4 h-4" />}
          onClick={triggerReload}
          disabled={isLoading}
        >
          Làm mới
        </Button>
      </div>

      {/* Thống kê tổng quan */}
      {summary && !errorMessage && (
        <section className="bg-white border border-neutral-200 rounded-md p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-4 text-center md:border-r md:border-neutral-200 md:pr-6 space-y-2">
            <p className="text-4xl font-display font-bold text-ink tabular-nums">
              {Number(summary.averageRating || 0).toFixed(1)}
            </p>
            <div className="flex justify-center">
              <StarRow rating={Math.round(Number(summary.averageRating || 0))} />
            </div>
            <p className="text-xs text-neutral-500 tabular-nums">
              {totalReviews} lượt đánh giá
            </p>
          </div>

          <div className="md:col-span-8 space-y-2">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = Number(
                summary.ratingCounts?.[star] ??
                  summary.ratingCounts?.[String(star)] ??
                  0
              )
              const percent =
                totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0
              return (
                <div key={star} className="flex items-center gap-3 text-xs">
                  <span className="w-12 text-neutral-600 font-medium tabular-nums shrink-0">
                    {star} sao
                  </span>
                  <div className="flex-1 h-2 bg-neutral-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400 rounded-full transition-all"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <span className="w-10 text-right text-neutral-500 tabular-nums shrink-0">
                    {count}
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* Bộ lọc */}
      <div className="bg-white border border-neutral-200 rounded-md p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0">
          {RATING_TABS.map((tab) => {
            const active = ratingFilter === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setIsLoading(true)
                  setRatingFilter(tab.key)
                  setCurrentPage(0)
                }}
                className={`h-9 px-3.5 rounded-md text-xs font-medium transition-colors duration-150 shrink-0 cursor-pointer ${
                  active
                    ? 'bg-primary-500 text-white'
                    : 'bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-50 hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        <div className="w-full lg:w-72 shrink-0">
          <Select
            value={selectedServiceId}
            onChange={(e) => {
              setIsLoading(true)
              setSelectedServiceId(e.target.value)
              setCurrentPage(0)
            }}
            aria-label="Lọc theo dịch vụ"
          >
            <option value="ALL">Tất cả gói dịch vụ</option>
            {services.map((svc) => (
              <option key={svc.id} value={svc.id}>
                {svc.title}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {errorMessage ? (
        <div className="bg-white border border-neutral-200 rounded-md p-8 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
          <p className="text-sm text-neutral-700">{errorMessage}</p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={triggerReload}
          >
            Thử lại
          </Button>
        </div>
      ) : isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 bg-white border border-neutral-200 rounded-md animate-pulse"
            />
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-md">
          <EmptyState
            title="Chưa có đánh giá nào"
            description="Đánh giá của khách hàng sau khi hoàn thành dịch vụ sẽ hiển thị tại đây."
          />
        </div>
      ) : (
        <div className="space-y-3">
          {reviews.map((review) => (
            <article
              key={review.id}
              className="bg-white border border-neutral-200 rounded-md p-5 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-semibold text-sm text-ink">
                      {review.customerName || 'Khách hàng'}
                    </span>
                    <StarRow rating={review.rating} />
                  </div>
                  <p className="text-xs text-neutral-500">
                    {review.serviceTitle}
                    {review.bookingCode ? ` · ${review.bookingCode}` : ''}
                  </p>
                </div>

                <span className="text-xs text-neutral-400 tabular-nums shrink-0">
                  {formatDateTimeVi(review.createdAt)}
                </span>
              </div>

              {review.comment && (
                <p className="text-sm text-neutral-700 leading-relaxed whitespace-pre-line">
                  {review.comment}
                </p>
              )}
            </article>
          ))}

          <div className="bg-white border border-neutral-200 rounded-md overflow-hidden">
            <Pagination
              page={pageData.page}
              size={pageData.size}
              totalElements={pageData.totalElements}
              totalPages={pageData.totalPages}
              onPageChange={(nextPage) => {
                setIsLoading(true)
                setCurrentPage(nextPage)
              }}
            />
          </div>
        </div>
      )}
    </div>
  )
}

export default ProviderReviewsPage
