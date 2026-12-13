import { useEffect } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { X, AlertTriangle } from 'lucide-react'

import { adminResolveUnknownPaymentSchema } from '../paymentReconciliationApi'
import { Button } from '../../../components/ui/Button'
import { FormField } from '../../../components/ui/FormField'

const formatVnd = (amount) =>
  amount === null || amount === undefined
    ? 'Chưa xác định'
    : `${new Intl.NumberFormat('vi-VN').format(Number(amount))} đ`

/**
 * Hộp thoại xác nhận đóng giao dịch ở trạng thái chưa rõ kết quả sang thất bại sau khi đã đối soát.
 */
export const AdminResolveUnknownPaymentModal = ({
  isOpen,
  payment,
  onClose,
  onConfirm,
}) => {
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(adminResolveUnknownPaymentSchema),
    defaultValues: { reason: '' },
  })

  const reasonValue = useWatch({ control, name: 'reason' }) || ''

  useEffect(() => {
    if (isOpen) {
      reset({ reason: '' })
    }
  }, [isOpen, payment?.id, reset])

  if (!isOpen || !payment) return null

  const onSubmit = async (values) => {
    await onConfirm({ reason: values.reason })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resolve-unknown-payment-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <h3
            id="resolve-unknown-payment-title"
            className="text-[17px] font-semibold text-ink"
          >
            Đóng giao dịch chưa thu tiền
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 cursor-pointer disabled:opacity-50"
            aria-label="Đóng hộp thoại"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-4">
          <div className="p-3.5 rounded-md bg-neutral-50 border border-neutral-200 text-sm space-y-1">
            <p className="font-mono text-xs font-semibold text-ink break-all">
              {payment.merchantReference}
            </p>
            <p className="text-xs text-neutral-600 tabular-nums">
              Mã đơn: <strong className="text-ink">{payment.bookingCode}</strong> · Số tiền yêu cầu:{' '}
              <strong className="text-ink">{formatVnd(payment.expectedAmountVnd)}</strong>
            </p>
          </div>

          <div className="p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2.5 leading-relaxed">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <div className="space-y-1">
              <p className="font-semibold">
                Chuyển trạng thái từ Chờ đối soát cổng sang Thất bại
              </p>
              <p>
                Chỉ xác nhận sau khi bạn đã kiểm tra cổng thanh toán hoặc chứng từ và chắc chắn khách hàng chưa bị trừ tiền. Nếu sau này cổng gửi về bằng chứng thu tiền hợp lệ, hệ thống vẫn tiếp tục ghi nhận tự động.
              </p>
            </div>
          </div>

          <FormField
            label="Lý do đối soát"
            htmlFor="resolve-payment-reason"
            required
            error={errors.reason?.message}
          >
            <textarea
              id="resolve-payment-reason"
              rows={3}
              {...register('reason')}
              placeholder="Ghi rõ kết quả đối soát với cổng thanh toán..."
              className="w-full rounded-md border border-neutral-200 px-3.5 py-2.5 text-sm text-ink placeholder:text-neutral-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
            />
            <div className="mt-1 flex justify-end text-[11px] text-neutral-400 tabular-nums">
              {reasonValue.trim().length}/500
            </div>
          </FormField>

          <div className="pt-2 flex items-center justify-end gap-3">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="danger"
              size="md"
              isLoading={isSubmitting}
            >
              Xác nhận đóng thất bại
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default AdminResolveUnknownPaymentModal
