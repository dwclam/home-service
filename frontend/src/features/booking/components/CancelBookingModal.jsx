import { useEffect, useLayoutEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { X, AlertTriangle, ShieldAlert, Ban } from 'lucide-react'

import { cancelBookingSchema } from '../schemas'
import { evaluateCancellationPolicy } from '../api'
import { FormField } from '../../../components/ui/FormField'
import { Button } from '../../../components/ui/Button'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { formatDateTimeVi } from '../../../lib/date'

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

export const CancelBookingModal = ({
  isOpen,
  booking,
  onClose,
  onConfirmCancel,
}) => {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(cancelBookingSchema),
    defaultValues: {
      version: 0,
      reason: '',
    },
  })

  // Reset before the first paint so a fast keystroke cannot be cleared after opening.
  useLayoutEffect(() => {
    if (isOpen && booking) {
      reset({
        version: booking.version ?? 0,
        reason: '',
      })
    }
  }, [isOpen, booking, reset])

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose?.()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isSubmitting, onClose])

  if (!isOpen || !booking) return null

  const evaluation = evaluateCancellationPolicy(booking, new Date())

  const onFormSubmit = async (values) => {
    if (!evaluation.canCancel) return
    await onConfirmCancel(booking.id, {
      version: Number(values.version),
      reason: values.reason,
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-xs font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-booking-modal-title"
    >
      <div className="nestify-modal-pop bg-white border border-[#dce7f5] rounded-[8px] shadow-2xl w-full max-w-lg overflow-hidden transition-colors duration-200">
        <div className="px-6 py-4 border-b border-[#edf3fc] flex items-center justify-between">
          <h3
            id="cancel-booking-modal-title"
            className="text-[17px] font-bold text-ink"
          >
            Hủy đơn {booking.bookingCode}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 cursor-pointer"
            aria-label="Đóng hộp thoại"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit(onFormSubmit)}
          className="p-6 space-y-5"
          noValidate
        >
          <input type="hidden" {...register('version')} />

          <div className="nestify-note p-4 space-y-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-ink">{booking.serviceTitle}</span>
              <StatusBadge status={booking.status} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600 pt-1.5 border-t border-[#d9e7fb]">
              <span>Giờ hẹn: {formatDateTimeVi(booking.startsAt)}</span>
              <span>
                Tiền cọc:{' '}
                <strong className="text-ink">
                  {formatVnd(booking.depositAmountVnd)}
                </strong>
              </span>
            </div>
          </div>

          {evaluation.canCancel ? (
            <div
              className={`p-4 rounded-md border flex items-start gap-3 ${
                evaluation.tier === 'LATE_CANCEL'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : evaluation.tier === 'FULL_REFUND_CANCEL' ||
                      evaluation.tier === 'FREE_BEFORE_DEPOSIT'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}
            >
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <p className="font-semibold text-sm mb-1">
                  {evaluation.headline}
                </p>
                <p>{evaluation.description}</p>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-md bg-red-50 border border-red-200 text-red-700 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <p className="font-semibold text-sm mb-1">
                  Không thể tự hủy đơn
                </p>
                <p>{evaluation.reasonBlocked}</p>
              </div>
            </div>
          )}

          {evaluation.canCancel && (
            <FormField
              label="Lý do hủy đơn"
              htmlFor="cancel-reason"
              error={errors.reason?.message}
            >
              <textarea
                id="cancel-reason"
                rows={3}
                placeholder="Nhập lý do hủy đơn..."
                className={`w-full rounded-md border px-3 py-2.5 text-[15px] font-sans text-ink bg-white outline-none transition-colors duration-150 placeholder:text-neutral-400 ${
                  errors.reason
                    ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
                    : 'border-neutral-200 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20'
                }`}
                {...register('reason')}
              />
            </FormField>
          )}

          <div className="pt-3 border-t border-neutral-200 flex items-center justify-end gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Giữ lại đơn
            </Button>

            {evaluation.canCancel && (
              <Button
                type="submit"
                variant="danger"
                isLoading={isSubmitting}
                leftIcon={<Ban className="w-4 h-4" />}
              >
                Xác nhận hủy đơn
              </Button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}

export default CancelBookingModal
