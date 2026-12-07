import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, EyeOff, Loader2, Star } from 'lucide-react'
import toast from 'react-hot-toast'

import { createMyBookingReview, getMyBookingReview } from '../api'
import { createReviewSchema } from '../schemas'
import { Button } from '../../../components/ui/Button'
import { FormField } from '../../../components/ui/FormField'
import { StatusText } from '../../../components/ui/StatusText'

const RATING_LABELS = {
  1: 'Rất không hài lòng',
  2: 'Chưa hài lòng',
  3: 'Bình thường',
  4: 'Hài lòng',
  5: 'Rất hài lòng',
}

const formatDateTime = (isoString) => {
  if (!isoString) return '—'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour12: false,
  })
}

/**
 * Mục Đánh giá dịch vụ cho đơn đã hoàn thành trên trang Chi tiết đơn (UC12).
 * - Đã đánh giá: hiển thị số sao, nội dung, thời gian và trạng thái ẩn (nếu bị kiểm duyệt).
 * - Chưa đánh giá: hiển thị bộ chọn 1–5 sao tương tác + ô nhận xét tùy chọn.
 */
export const BookingReviewSection = ({ bookingId }) => {
  const [review, setReview] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [hoverRating, setHoverRating] = useState(0)

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createReviewSchema),
    mode: 'onTouched',
    defaultValues: {
      rating: 0,
      comment: '',
    },
  })

  const selectedRating = useWatch({ control, name: 'rating', defaultValue: 0 })
  const commentValue = useWatch({ control, name: 'comment', defaultValue: '' })

  useEffect(() => {
    if (!bookingId) return undefined
    let isMounted = true

    const fetchReview = async () => {
      try {
        const data = await getMyBookingReview(bookingId)
        if (!isMounted) return
        setReview(data)
        setLoadError('')
      } catch (error) {
        if (!isMounted) return
        setLoadError(
          error?.response?.data?.message ||
            'Không thể tải thông tin đánh giá cho đơn này.'
        )
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    fetchReview()
    return () => {
      isMounted = false
    }
  }, [bookingId, reloadTick])

  const onSubmit = async (values) => {
    try {
      const created = await createMyBookingReview(bookingId, values)
      setReview(created)
      toast.success('Đã gửi đánh giá dịch vụ.')
    } catch (error) {
      const errorData = error?.response?.data
      const fieldErrors = errorData?.fieldErrors
      if (fieldErrors && typeof fieldErrors === 'object') {
        Object.entries(fieldErrors).forEach(([field, msg]) => {
          if (field === 'rating' || field === 'comment') {
            setError(field, { type: 'server', message: String(msg) })
          }
        })
      }
      toast.error(
        errorData?.message || 'Không thể gửi đánh giá lúc này. Vui lòng thử lại.'
      )
    }
  }

  const displayedStars = hoverRating || selectedRating

  return (
    <section
      id="review"
      className="bg-white p-6 rounded-md border border-neutral-200 shadow-xs space-y-4 scroll-mt-24"
    >
      <div className="flex items-center justify-between gap-3 border-b border-neutral-100 pb-2">
        <h2 className="font-display font-bold text-base text-ink">
          Đánh giá dịch vụ
        </h2>
        {review?.status === 'HIDDEN' && (
          <StatusText
            icon={EyeOff}
            label="Đang được ẩn bởi quản trị viên"
            tone="neutral"
          />
        )}
      </div>

      {isLoading ? (
        <div className="py-6 flex items-center justify-center gap-2 text-sm text-neutral-500">
          <Loader2
            className="w-4 h-4 animate-spin text-primary-500"
            aria-hidden="true"
          />
          <span>Đang tải đánh giá...</span>
        </div>
      ) : loadError ? (
        <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm">
          <p className="text-neutral-600 flex items-center gap-2">
            <AlertCircle
              className="w-4 h-4 text-red-500 shrink-0"
              aria-hidden="true"
            />
            <span>{loadError}</span>
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setIsLoading(true)
              setLoadError('')
              setReloadTick((prev) => prev + 1)
            }}
          >
            Thử lại
          </Button>
        </div>
      ) : review ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className="flex items-center gap-0.5"
                aria-label={`Đánh giá ${review.rating} trên 5 sao`}
              >
                {[1, 2, 3, 4, 5].map((starValue) => {
                  const filled = starValue <= Number(review.rating || 0)
                  return (
                    <Star
                      key={starValue}
                      className={`w-5 h-5 ${
                        filled
                          ? 'text-accent-500 fill-accent-500'
                          : 'text-neutral-300'
                      }`}
                      aria-hidden="true"
                    />
                  )
                })}
              </div>
              <span className="text-sm font-semibold text-ink tabular-nums">
                {review.rating}/5
              </span>
              {RATING_LABELS[review.rating] && (
                <span className="text-sm text-neutral-600">
                  · {RATING_LABELS[review.rating]}
                </span>
              )}
            </div>

            <span className="text-xs text-neutral-500 tabular-nums">
              {formatDateTime(review.createdAt)}
            </span>
          </div>

          {review.comment ? (
            <p className="text-sm text-neutral-700 leading-relaxed whitespace-pre-wrap break-words">
              {review.comment}
            </p>
          ) : (
            <p className="text-sm text-neutral-500">
              Không có nhận xét kèm theo.
            </p>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="space-y-2">
            <span className="block text-sm font-medium text-ink">
              Mức độ hài lòng{' '}
              <span className="text-red-500 font-semibold" aria-hidden="true">
                *
              </span>
            </span>

            <div className="flex flex-wrap items-center gap-3">
              <div
                role="radiogroup"
                aria-label="Chọn số sao đánh giá"
                className="flex items-center gap-1"
                onMouseLeave={() => setHoverRating(0)}
              >
                {[1, 2, 3, 4, 5].map((starValue) => {
                  const isActive = starValue <= displayedStars
                  return (
                    <button
                      key={starValue}
                      type="button"
                      role="radio"
                      aria-checked={selectedRating === starValue}
                      aria-label={`${starValue} sao — ${RATING_LABELS[starValue]}`}
                      disabled={isSubmitting}
                      onMouseEnter={() => setHoverRating(starValue)}
                      onFocus={() => setHoverRating(starValue)}
                      onBlur={() => setHoverRating(0)}
                      onClick={() =>
                        setValue('rating', starValue, {
                          shouldValidate: true,
                          shouldDirty: true,
                        })
                      }
                      className="p-1 rounded-md cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 disabled:cursor-not-allowed"
                    >
                      <Star
                        className={`w-6 h-6 transition-colors duration-150 ${
                          isActive
                            ? 'text-accent-500 fill-accent-500'
                            : 'text-neutral-300 hover:text-accent-500/70'
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  )
                })}
              </div>

              {displayedStars > 0 && (
                <span className="text-sm font-medium text-ink">
                  {RATING_LABELS[displayedStars]}
                </span>
              )}
            </div>

            {errors.rating?.message && (
              <p
                role="alert"
                className="text-xs text-red-500 flex items-center gap-1.5"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{errors.rating.message}</span>
              </p>
            )}
          </div>

          <FormField
            label="Nhận xét về dịch vụ"
            htmlFor="bookingReviewComment"
            error={errors.comment?.message}
          >
            <textarea
              {...register('comment')}
              id="bookingReviewComment"
              rows={3}
              disabled={isSubmitting}
              placeholder="Chia sẻ trải nghiệm thực tế của bạn về chất lượng dịch vụ và thái độ phục vụ..."
              className={`w-full rounded-md border px-3.5 py-2.5 text-sm font-sans text-ink placeholder:text-neutral-400 bg-white outline-none transition-colors disabled:bg-neutral-50 disabled:text-neutral-400 ${
                errors.comment
                  ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
                  : 'border-neutral-200 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20'
              }`}
            />
          </FormField>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-neutral-100">
            <span className="text-xs text-neutral-500 tabular-nums">
              {commentValue.length > 800
                ? `${commentValue.length}/1000 ký tự`
                : 'Mỗi đơn hoàn thành chỉ gửi đánh giá một lần.'}
            </span>

            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={isSubmitting}
              disabled={isSubmitting}
            >
              Gửi đánh giá
            </Button>
          </div>
        </form>
      )}
    </section>
  )
}

export default BookingReviewSection
