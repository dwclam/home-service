import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Info,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { formatDateTimeVi } from '../../../lib/date'
import { hideReviewSchema } from '../reviewModerationApi'
import { ReviewStatus, StarRow } from './ReviewSummary'

export function ReviewPreviewDrawer({
  data,
  index,
  move,
  onClose,
  onRequestHide,
  onUnhide,
  unhidingId,
  onFilterProvider,
}) {
  const ref = useRef(null)
  const row = data.items[index]
  const position = data.page * data.size + index + 1
  const isHidden = row.status === 'HIDDEN'

  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={ref}
      className="ov-dialog ov-drawer bk-drawer rv-drawer"
      aria-labelledby="rv-drawer-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose()
      }}
    >
      <div>
        <div className="ov-cap">
          <h2 id="rv-drawer-title">Chi tiết đánh giá</h2>
          <button type="button" aria-label="Đóng" onClick={onClose}>
            <X size={19} aria-hidden="true" />
          </button>
        </div>

        <div className="ov-details" key={row.id}>
          <div className="rv-drawer-top">
            <div className="rv-rating-badge">
              <StarRow rating={row.rating} size={15} />
              <strong>{Number(row.rating || 0)}.0</strong>
            </div>
            <ReviewStatus status={row.status} />
          </div>

          <div
            className={
              'rv-comment-box' +
              (isHidden ? ' is-hidden' : '') +
              (!row.comment ? ' is-empty' : '')
            }
          >
            {row.comment || 'Khách hàng chỉ chấm sao, không để lại nhận xét.'}
          </div>

          {isHidden && (
            <div className="rv-hidden-box">
              <div className="rv-hidden-head">
                <strong>Lý do ẩn</strong>
                {row.hiddenAt && <span>{formatDateTimeVi(row.hiddenAt)}</span>}
              </div>
              <p>{row.hiddenReason || '—'}</p>
            </div>
          )}

          <h3>Thông tin đơn hàng</h3>
          <div className="ov-row">
            <span>Dịch vụ</span>
            <b>{row.serviceTitle || '—'}</b>
          </div>
          <div className="ov-row">
            <span>Nhà cung cấp</span>
            <b>
              {row.providerId ? (
                <button
                  type="button"
                  className="rv-provider-link"
                  title="Lọc đánh giá của đối tác này"
                  onClick={() => {
                    onClose()
                    onFilterProvider(row.providerId, row.providerName)
                  }}
                >
                  {row.providerName || `NCC #${row.providerId}`}
                  <SlidersHorizontal size={12} aria-hidden="true" />
                </button>
              ) : (
                row.providerName || '—'
              )}
            </b>
          </div>
          {row.bookingId && (
            <div className="ov-row">
              <span>Mã đơn hàng</span>
              <b>
                <Link className="rv-order-link" to={'/admin/bookings/' + row.bookingId}>
                  {row.bookingCode || `#${row.bookingId}`}
                  <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              </b>
            </div>
          )}

          <h3>Khách hàng</h3>
          <div className="ov-row">
            <span>Họ tên</span>
            <b>{row.customerName || '—'}</b>
          </div>
          <div className="ov-row">
            <span>Email</span>
            <b>{row.customerEmail || '—'}</b>
          </div>
          <div className="ov-row">
            <span>Thời gian gửi</span>
            <b>{formatDateTimeVi(row.createdAt)}</b>
          </div>

          <div className="mt-5">
            {isHidden ? (
              <button
                type="button"
                className="ov-btn ov-primary w-full"
                disabled={unhidingId === row.id}
                onClick={() => onUnhide(row)}
              >
                <Eye size={16} aria-hidden="true" />
                {unhidingId === row.id ? 'Đang xử lý…' : 'Hiện lại đánh giá'}
              </button>
            ) : (
              <button
                type="button"
                className="ov-btn rv-decline w-full"
                onClick={() => onRequestHide(row)}
              >
                <EyeOff size={16} aria-hidden="true" />
                Ẩn đánh giá
              </button>
            )}
          </div>
        </div>

        <footer>
          <button
            type="button"
            className="ov-btn"
            disabled={position <= 1}
            onClick={() => move(index - 1)}
          >
            <ChevronLeft size={15} aria-hidden="true" />
            Đánh giá trước
          </button>
          <span aria-live="polite">
            {position} / {data.totalElements}
          </span>
          <button
            type="button"
            className="ov-btn"
            disabled={position >= data.totalElements}
            onClick={() => move(index + 1)}
          >
            Đánh giá sau
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </footer>
      </div>
    </dialog>
  )
}

export function HideReviewDialog({ review, onClose, onConfirm }) {
  const ref = useRef(null)
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(hideReviewSchema),
    defaultValues: { reason: '' },
  })
  const reasonVal = useWatch({ control, name: 'reason' }) || ''

  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  async function submit(values) {
    try {
      await onConfirm(values)
    } catch (error) {
      setError('root', {
        message: error?.response?.data?.message || 'Không thể ẩn đánh giá lúc này.',
      })
    }
  }

  return (
    <dialog
      ref={ref}
      className="ov-dialog rv-modal"
      aria-labelledby="rv-hide-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!isSubmitting) onClose()
      }}
      onClick={(event) => {
        if (event.target === ref.current && !isSubmitting) onClose()
      }}
    >
      <form className="rv-form" onSubmit={handleSubmit(submit)} noValidate>
        <div className="ov-cap">
          <h2 id="rv-hide-title">Ẩn đánh giá khách hàng</h2>
          <button
            type="button"
            disabled={isSubmitting}
            aria-label="Đóng"
            onClick={onClose}
          >
            <X size={19} aria-hidden="true" />
          </button>
        </div>

        <div className="rv-modal-body">
          <div className="rv-case">
            <div className="rv-case-head">
              <strong>{review.customerName || 'Khách hàng'}</strong>
              <StarRow rating={review.rating} size={13} />
            </div>
            <p className={review.comment ? '' : 'rv-comment-empty'}>
              {review.comment || 'Khách hàng chỉ chấm sao, không để lại nhận xét.'}
            </p>
            <small>
              {review.serviceTitle || 'Dịch vụ'}
              {review.bookingCode ? ' · ' + review.bookingCode : ''}
            </small>
          </div>

          <label htmlFor="hide-review-reason">
            Lý do ẩn đánh giá <em>*</em>
          </label>
          <textarea
            id="hide-review-reason"
            autoFocus
            rows={4}
            maxLength={500}
            {...register('reason')}
            aria-required="true"
            aria-invalid={Boolean(errors.reason)}
            readOnly={isSubmitting}
            placeholder="Ví dụ: Ngôn từ không phù hợp hoặc nội dung spam…"
          />
          <div className="rv-counter">
            <span role="alert">{errors.reason?.message || errors.root?.message}</span>
            <small>{reasonVal.length} / 500</small>
          </div>

          <p className="rv-hint">
            <Info size={16} aria-hidden="true" />
            <span>
              Đánh giá bị ẩn sẽ không còn hiển thị công khai trên trang dịch vụ và nhà cung cấp.
            </span>
          </p>
        </div>

        <footer className="rv-modal-footer">
          <button
            type="button"
            className="ov-btn"
            disabled={isSubmitting}
            onClick={onClose}
          >
            Hủy
          </button>
          <button
            type="submit"
            className="ov-btn rv-red"
            disabled={isSubmitting}
          >
            <EyeOff size={15} aria-hidden="true" />
            {isSubmitting ? 'Đang ẩn…' : 'Xác nhận ẩn'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
