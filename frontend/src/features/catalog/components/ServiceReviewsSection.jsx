import { useEffect, useState } from 'react'
import {
  Star,
  CheckCircle2,
  MessageSquareText,
  ChevronLeft,
  ChevronRight,
  BadgeCheck,
} from 'lucide-react'

import { getPublicServiceReviews } from '../customerCatalogApi'
import { SpotlightCard } from '../../../components/motion/MotionPrimitives'
import { Button } from '../../../components/ui/Button'
import { formatDateTimeVi } from '../../../lib/date'

const REVIEWS_PAGE_SIZE = 5
const STAR_LEVELS = [5, 4, 3, 2, 1]

function StarRow({ value, size = 'sm' }) {
  const numeric = Math.round(Number(value || 0))
  const iconClass = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5'
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={`${numeric} trên 5 sao`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`${iconClass} ${
            star <= numeric
              ? 'fill-amber-400 text-amber-400'
              : 'fill-neutral-100 text-neutral-300'
          }`}
          aria-hidden="true"
        />
      ))}
    </div>
  )
}

/**
 * Khối đánh giá công khai từ khách hàng nhúng trực tiếp vào trang chi tiết dịch vụ (/services/:id).
 */
export function ServiceReviewsSection({
  serviceId,
  averageRating,
  reviewCount = 0,
  completedBookingCount = 0,
  ratingBreakdown = {},
}) {
  const [selectedStar, setSelectedStar] = useState(null)
  const [page, setPage] = useState(0)
  const [reviewsData, setReviewsData] = useState({
    items: [],
    page: 0,
    size: REVIEWS_PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  })
  const [loadedQueryKey, setLoadedQueryKey] = useState('')

  const totalReviews = Number(reviewCount || 0)
  const completedCount = Number(completedBookingCount || 0)
  const avgDisplay =
    averageRating != null && Number.isFinite(Number(averageRating))
      ? Number(averageRating).toFixed(1)
      : null

  const queryKey = `${serviceId}|${selectedStar ?? 'all'}|${page}`
  const isLoading = Boolean(serviceId) && loadedQueryKey !== queryKey

  useEffect(() => {
    if (!serviceId) return undefined
    let isMounted = true

    getPublicServiceReviews(serviceId, {
      rating: selectedStar ?? undefined,
      page,
      size: REVIEWS_PAGE_SIZE,
    })
      .then((res) => {
        if (!isMounted) return
        setReviewsData(res)
        setLoadedQueryKey(queryKey)
      })
      .catch(() => {
        if (!isMounted) return
        setReviewsData({
          items: [],
          page: 0,
          size: REVIEWS_PAGE_SIZE,
          totalElements: 0,
          totalPages: 0,
        })
        setLoadedQueryKey(queryKey)
      })

    return () => {
      isMounted = false
    }
  }, [serviceId, selectedStar, page, queryKey])

  const handleSelectStar = (star) => {
    setSelectedStar((prev) => (prev === star ? null : star))
    setPage(0)
  }

  return (
    <SpotlightCard
      id="service-reviews"
      interactive={false}
      topAccent
      className="p-6 sm:p-7 space-y-5 scroll-mt-24"
    >
      {/* Tiêu đề */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#edf3fc] pb-3.5">
        <h3 className="font-display font-bold text-base text-ink flex items-center gap-2.5">
          <span className="nestify-icon-tile flex h-8 w-8 items-center justify-center">
            <MessageSquareText className="w-4 h-4 shrink-0" />
          </span>
          <span>Đánh giá từ khách hàng</span>
          {totalReviews > 0 && (
            <span className="text-xs font-semibold text-neutral-500 tabular-nums">
              ({totalReviews})
            </span>
          )}
        </h3>

        {completedCount > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 tabular-nums">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{completedCount} đơn đã hoàn thành</span>
          </span>
        )}
      </div>

      {totalReviews === 0 ? (
        <div className="rounded-xl border border-dashed border-[#d9e7fb] bg-[#f8fbff] px-5 py-8 text-center space-y-2">
          <Star className="w-7 h-7 text-amber-300 mx-auto" />
          <p className="text-sm font-semibold text-ink">
            Chưa có đánh giá nào cho gói dịch vụ này
          </p>
          <p className="text-xs text-neutral-500 max-w-sm mx-auto leading-relaxed">
            Đánh giá thật từ khách hàng đã hoàn thành đơn sẽ được hiển thị minh bạch tại đây.
          </p>
        </div>
      ) : (
        <>
          {/* Khối tổng quan điểm số + biểu đồ 5 mức sao */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 rounded-xl border border-[#e1ebf7] bg-[#f8fbff] p-4 sm:p-5 items-center">
            <div className="sm:col-span-4 flex flex-col items-center justify-center text-center sm:border-r sm:border-[#dce7f5] sm:pr-4 space-y-1.5">
              <div className="flex items-baseline gap-1">
                <span className="font-display text-4xl font-bold text-ink tabular-nums leading-none">
                  {avgDisplay}
                </span>
                <span className="text-xs font-semibold text-neutral-400">/ 5</span>
              </div>
              <StarRow value={Number(avgDisplay)} size="md" />
              <p className="text-xs text-neutral-500 tabular-nums">
                Dựa trên <strong className="text-ink">{totalReviews}</strong> đánh giá
              </p>
            </div>

            <div className="sm:col-span-8 space-y-1.5">
              {STAR_LEVELS.map((star) => {
                const count = Number(ratingBreakdown?.[star] ?? ratingBreakdown?.[String(star)] ?? 0)
                const pct = totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0
                const isSelected = selectedStar === star
                return (
                  <button
                    key={star}
                    type="button"
                    onClick={() => handleSelectStar(star)}
                    className={`w-full flex items-center gap-2.5 rounded-md px-2 py-1 text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-primary-50 ring-1 ring-primary-300'
                        : 'hover:bg-white/80'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 w-10 shrink-0 font-semibold text-neutral-700 tabular-nums">
                      <span>{star}</span>
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                    </span>
                    <div className="flex-1 h-2 rounded-full bg-[#e6eef9] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-amber-400 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-9 text-right text-[11px] font-medium text-neutral-500 tabular-nums shrink-0">
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Nút lọc nhanh theo số sao */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedStar(null)
                setPage(0)
              }}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                selectedStar === null
                  ? 'bg-primary-600 text-white shadow-xs'
                  : 'bg-[#f4f8ff] border border-[#dce7f5] text-neutral-700 hover:bg-[#e8f1ff]'
              }`}
            >
              Tất cả ({totalReviews})
            </button>
            {STAR_LEVELS.map((star) => {
              const count = Number(ratingBreakdown?.[star] ?? ratingBreakdown?.[String(star)] ?? 0)
              const active = selectedStar === star
              return (
                <button
                  key={star}
                  type="button"
                  onClick={() => handleSelectStar(star)}
                  className={`inline-flex items-center gap-1 h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                    active
                      ? 'bg-primary-600 text-white shadow-xs'
                      : 'bg-white border border-[#dce7f5] text-neutral-700 hover:bg-[#f4f8ff]'
                  }`}
                >
                  <span>{star} sao</span>
                  <span className={active ? 'text-white/80' : 'text-neutral-400'}>
                    ({count})
                  </span>
                </button>
              )
            })}
          </div>

          {/* Danh sách nhận xét */}
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="rounded-xl border border-[#edf3fc] p-4 space-y-2 animate-pulse"
                >
                  <div className="h-3.5 w-36 rounded bg-[#eef4fd]" />
                  <div className="h-4 w-full rounded bg-[#eef4fd]" />
                  <div className="h-4 w-2/3 rounded bg-[#eef4fd]" />
                </div>
              ))}
            </div>
          ) : reviewsData.items.length === 0 ? (
            <div className="rounded-xl border border-[#edf3fc] bg-[#fafcff] p-6 text-center text-xs text-neutral-500">
              Không có đánh giá {selectedStar} sao nào cho dịch vụ này.
            </div>
          ) : (
            <div className="divide-y divide-[#edf3fc]">
              {reviewsData.items.map((review) => {
                const initial = (review.customerName || 'K')
                  .trim()
                  .charAt(0)
                  .toUpperCase()
                return (
                  <article key={review.id} className="py-4 first:pt-1 last:pb-1 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-primary-50 border border-primary-200/80 text-primary-700 font-bold text-xs flex items-center justify-center shrink-0">
                          {initial}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-xs font-bold text-ink truncate">
                              {review.customerName || 'Khách hàng'}
                            </p>
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                              <BadgeCheck className="w-3 h-3 shrink-0" />
                              <span>Đã sử dụng</span>
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5">
                            <StarRow value={review.rating} />
                            <span className="text-[11px] text-neutral-400 tabular-nums">
                              {formatDateTimeVi(review.createdAt)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {review.comment && (
                      <p className="text-sm text-neutral-700 leading-relaxed whitespace-pre-line pl-[42px]">
                        {review.comment}
                      </p>
                    )}
                  </article>
                )
              })}
            </div>
          )}

          {/* Phân trang đánh giá */}
          {reviewsData.totalPages > 1 && (
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#edf3fc]">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={page <= 0 || isLoading}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                leftIcon={<ChevronLeft className="w-3.5 h-3.5" />}
              >
                Trước
              </Button>
              <span className="text-xs font-semibold text-neutral-600 tabular-nums px-1">
                {page + 1} / {reviewsData.totalPages}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={page + 1 >= reviewsData.totalPages || isLoading}
                onClick={() => setPage((p) => p + 1)}
                rightIcon={<ChevronRight className="w-3.5 h-3.5" />}
              >
                Sau
              </Button>
            </div>
          )}
        </>
      )}
    </SpotlightCard>
  )
}
