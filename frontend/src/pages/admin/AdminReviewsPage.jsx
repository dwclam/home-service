import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  Star,
  RefreshCw,
  AlertCircle,
  EyeOff,
  Eye,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getAdminReviews,
  hideAdminReview,
  unhideAdminReview,
  hideReviewSchema,
} from '../../features/admin/reviewModerationApi'
import { REVIEW_STATUS_CONFIG } from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { Select } from '../../components/ui/Select'
import { FormField } from '../../components/ui/FormField'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import { formatDateTimeVi } from '../../lib/date'

const PAGE_SIZE = 10

const STATUS_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'VISIBLE', label: 'Đang hiển thị' },
  { key: 'HIDDEN', label: 'Đã ẩn' },
]

const StarRow = ({ rating }) => (
  <span
    className="inline-flex items-center gap-0.5"
    aria-label={`${rating} sao`}
  >
    {[1, 2, 3, 4, 5].map((star) => (
      <Star
        key={star}
        className={`w-3.5 h-3.5 ${
          star <= rating ? 'fill-amber-400 text-amber-400' : 'text-neutral-300'
        }`}
      />
    ))}
  </span>
)

const HideReviewModal = ({ review, onClose, onConfirm }) => {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(hideReviewSchema),
    defaultValues: { reason: '' },
  })

  const reasonVal = useWatch({ control, name: 'reason' }) || ''

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hide-review-modal-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <h3
            id="hide-review-modal-title"
            className="text-base font-semibold text-ink"
          >
            Ẩn đánh giá khách hàng
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 cursor-pointer disabled:opacity-50"
            aria-label="Đóng hộp thoại"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit(onConfirm)} className="p-5 space-y-4">
          <div className="p-3 rounded-md bg-neutral-50 border border-neutral-200 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-ink">
                {review.customerName || 'Khách hàng'}
              </span>
              <StarRow rating={review.rating} />
            </div>
            {review.comment && (
              <p className="text-neutral-600 line-clamp-2">{review.comment}</p>
            )}
          </div>

          <FormField
            label="Lý do ẩn đánh giá"
            htmlFor="hide-review-reason"
            required
            error={errors.reason?.message}
          >
            <textarea
              id="hide-review-reason"
              rows={3}
              {...register('reason')}
              placeholder="Ví dụ: Ngôn từ không phù hợp hoặc nội dung spam..."
              className="w-full rounded-md border border-neutral-200 px-3.5 py-2.5 text-sm text-ink placeholder:text-neutral-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
            />
            <div className="mt-1 flex justify-end text-[11px] text-neutral-400 tabular-nums">
              {reasonVal.trim().length}/500
            </div>
          </FormField>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="danger"
              size="sm"
              isLoading={isSubmitting}
            >
              Xác nhận ẩn
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

export const AdminReviewsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const providerIdParam = searchParams.get('providerId') || ''

  const [statusFilter, setStatusFilter] = useState('ALL')
  const [ratingFilter, setRatingFilter] = useState('ALL')
  const [currentPage, setCurrentPage] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)

  const [pageData, setPageData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  })
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  const [hidingReview, setHidingReview] = useState(null)
  const [unhidingId, setUnhidingId] = useState(null)

  const triggerReload = () => {
    setIsLoading(true)
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    const controller = new AbortController()
    let isMounted = true

    const fetchReviews = async () => {
      setIsLoading(true)
      try {
        const data = await getAdminReviews(
          {
            status: statusFilter,
            rating: ratingFilter,
            providerId: providerIdParam || undefined,
            page: currentPage,
            size: PAGE_SIZE,
          },
          { signal: controller.signal }
        )
        if (!isMounted || controller.signal.aborted) return
        setPageData(data)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted || controller.signal.aborted || error?.code === 'ERR_CANCELED') {
          return
        }
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải danh sách đánh giá lúc này.'
        )
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setIsLoading(false)
        }
      }
    }

    fetchReviews()
    return () => {
      isMounted = false
      controller.abort()
    }
  }, [statusFilter, ratingFilter, providerIdParam, currentPage, reloadTick])

  const handleConfirmHide = async (values) => {
    if (!hidingReview?.id) return
    try {
      const res = await hideAdminReview(hidingReview.id, {
        reason: values.reason,
      })
      toast.success(res.message)
      setHidingReview(null)
      if (statusFilter === 'VISIBLE') {
        triggerReload()
      } else if (res.data) {
        setPageData((prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item.id === res.data.id ? res.data : item
          ),
        }))
      }
    } catch (error) {
      toast.error(
        error?.response?.data?.message || 'Không thể ẩn đánh giá lúc này.'
      )
      setHidingReview(null)
      triggerReload()
    }
  }

  const handleUnhide = async (review) => {
    if (!review?.id) return
    setUnhidingId(review.id)
    try {
      const res = await unhideAdminReview(review.id)
      toast.success(res.message)
      if (statusFilter === 'HIDDEN') {
        triggerReload()
      } else if (res.data) {
        setPageData((prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item.id === res.data.id ? res.data : item
          ),
        }))
      }
    } catch (error) {
      toast.error(
        error?.response?.data?.message || 'Không thể hiện lại đánh giá lúc này.'
      )
      triggerReload()
    } finally {
      setUnhidingId(null)
    }
  }

  const clearProviderFilter = () => {
    const next = new URLSearchParams(searchParams)
    next.delete('providerId')
    setCurrentPage(0)
    setSearchParams(next)
  }

  const filterByProvider = (providerId) => {
    if (!providerId) return
    const next = new URLSearchParams(searchParams)
    next.set('providerId', String(providerId))
    setCurrentPage(0)
    setSearchParams(next)
  }

  const reviews = pageData.items || []

  return (
    <div className="space-y-5 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="font-display text-2xl font-bold text-ink">
          Kiểm duyệt đánh giá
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

      {/* Bộ lọc tối giản */}
      <div className="bg-white border border-neutral-200 rounded-md p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.key)
                  setCurrentPage(0)
                }}
                className={`h-9 px-3.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  statusFilter === tab.key
                    ? 'bg-primary-600 text-white font-semibold'
                    : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="w-full sm:w-48 shrink-0">
            <Select
              value={ratingFilter}
              onChange={(e) => {
                setRatingFilter(e.target.value)
                setCurrentPage(0)
              }}
              aria-label="Lọc theo mức sao"
            >
              <option value="ALL">Tất cả mức sao</option>
              <option value="5">5 sao</option>
              <option value="4">4 sao</option>
              <option value="3">3 sao</option>
              <option value="2">2 sao</option>
              <option value="1">1 sao</option>
            </Select>
          </div>
        </div>

        {providerIdParam && (
          <div className="flex items-center justify-between gap-2 text-xs bg-neutral-50 border border-neutral-200 rounded-md px-3 py-2 text-neutral-700">
            <span>
              Đang lọc đánh giá của một đối tác
              {reviews[0]?.providerName ? `: ${reviews[0].providerName}` : ''}.
            </span>
            <button
              type="button"
              onClick={clearProviderFilter}
              className="font-semibold text-primary-600 hover:underline cursor-pointer"
            >
              Xem tất cả đối tác
            </button>
          </div>
        )}
      </div>

      {errorMessage ? (
        <div className="bg-white border border-neutral-200 rounded-md p-8 text-center space-y-3">
          <AlertCircle className="w-7 h-7 text-red-500 mx-auto" />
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
              className="h-32 bg-white border border-neutral-200 rounded-md animate-pulse"
            />
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-md">
          <EmptyState
            title="Chưa có đánh giá phù hợp"
            description="Các đánh giá dịch vụ từ khách hàng sẽ hiển thị tại đây để kiểm duyệt khi cần."
          />
        </div>
      ) : (
        <div className="space-y-3">
          {reviews.map((review) => {
            const isHidden = review.status === 'HIDDEN'
            return (
              <article
                key={review.id}
                className="bg-white border border-neutral-200 rounded-md p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-sm font-semibold text-ink">
                        {review.customerName || 'Khách hàng'}
                      </span>
                      <StarRow rating={review.rating} />
                      <StatusBadge
                        status={review.status}
                        configMap={REVIEW_STATUS_CONFIG}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500">
                      <span className="font-medium text-neutral-700">
                        {review.serviceTitle || 'Dịch vụ'}
                      </span>
                      <span>·</span>
                      <button
                        type="button"
                        onClick={() => filterByProvider(review.providerId)}
                        className="hover:text-primary-600 hover:underline cursor-pointer"
                        title="Lọc đánh giá của đối tác này"
                      >
                        {review.providerName || 'Nhà cung cấp'}
                      </button>
                      {review.bookingId && (
                        <>
                          <span>·</span>
                          <Link
                            to={`/admin/bookings/${review.bookingId}`}
                            className="font-semibold text-primary-600 hover:underline tabular-nums"
                          >
                            {review.bookingCode}
                          </Link>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs text-neutral-400 tabular-nums">
                      {formatDateTimeVi(review.createdAt)}
                    </span>

                    {isHidden ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leftIcon={<Eye className="w-3.5 h-3.5" />}
                        isLoading={unhidingId === review.id}
                        onClick={() => handleUnhide(review)}
                      >
                        Hiện lại
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        leftIcon={<EyeOff className="w-3.5 h-3.5" />}
                        onClick={() => setHidingReview(review)}
                      >
                        Ẩn đánh giá
                      </Button>
                    )}
                  </div>
                </div>

                {review.comment ? (
                  <p
                    className={`text-sm leading-relaxed whitespace-pre-line ${
                      isHidden ? 'text-neutral-500' : 'text-ink'
                    }`}
                  >
                    {review.comment}
                  </p>
                ) : (
                  <p className="text-xs text-neutral-400 italic">
                    Khách hàng chỉ chấm sao, không để lại nhận xét.
                  </p>
                )}

                {isHidden && review.hiddenReason && (
                  <div className="px-3.5 py-2.5 rounded-md bg-neutral-50 border border-neutral-200 text-xs text-neutral-600 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong className="text-ink">Lý do ẩn:</strong>{' '}
                      {review.hiddenReason}
                    </span>
                    {review.hiddenAt && (
                      <span className="text-neutral-400 tabular-nums">
                        {formatDateTimeVi(review.hiddenAt)}
                      </span>
                    )}
                  </div>
                )}
              </article>
            )
          })}

          {pageData.totalPages > 1 && (
            <div className="bg-white border border-neutral-200 rounded-md overflow-hidden">
              <Pagination
                page={pageData.page}
                size={pageData.size}
                totalElements={pageData.totalElements}
                totalPages={pageData.totalPages}
                onPageChange={(nextPage) => setCurrentPage(nextPage)}
              />
            </div>
          )}
        </div>
      )}

      {hidingReview && (
        <HideReviewModal
          key={hidingReview.id}
          review={hidingReview}
          onClose={() => setHidingReview(null)}
          onConfirm={handleConfirmHide}
        />
      )}
    </div>
  )
}

export default AdminReviewsPage
