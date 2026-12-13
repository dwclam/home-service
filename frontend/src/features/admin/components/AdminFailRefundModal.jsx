import { useEffect } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { X, AlertTriangle } from 'lucide-react'

import { adminFailRefundSchema, REFUND_FAILURE_CODES } from '../refundApi'
import { REFUND_FAILURE_CODE_LABELS } from '../../../constants/status'
import { Button } from '../../../components/ui/Button'
import { FormField } from '../../../components/ui/FormField'
import { Select } from '../../../components/ui/Select'

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

export const AdminFailRefundModal = ({
  isOpen,
  refund,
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
    resolver: zodResolver(adminFailRefundSchema),
    defaultValues: {
      failureCode: '',
      reason: '',
    },
  })

  const reasonValue = useWatch({ control, name: 'reason' }) || ''

  useEffect(() => {
    if (isOpen) {
      reset({
        failureCode: '',
        reason: '',
      })
    }
  }, [isOpen, refund?.id, reset])

  if (!isOpen || !refund) return null

  const onSubmit = async (values) => {
    await onConfirm({
      failureCode: values.failureCode,
      reason: values.reason,
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-fail-refund-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <h3
            id="admin-fail-refund-title"
            className="text-[17px] font-semibold text-ink"
          >
            Đánh dấu lệnh hoàn tiền thất bại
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
          <div className="p-3.5 rounded-md bg-neutral-50 border border-neutral-200 text-xs space-y-1">
            <p className="font-mono font-semibold text-ink break-all">
              {refund.merchantRefundReference}
            </p>
            <p className="text-neutral-600 tabular-nums">
              Số tiền hoàn:{' '}
              <strong className="text-ink">{formatVnd(refund.amountVnd)}</strong>
            </p>
          </div>

          <div className="p-3.5 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5 leading-relaxed">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              Sau khi đánh dấu thất bại, số tiền còn phải hoàn của giao dịch được giữ nguyên để khách hàng cập nhật lại tài khoản và thực hiện lần hoàn mới.
            </span>
          </div>

          <FormField
            label="Mã lý do thất bại"
            htmlFor="fail-refund-code"
            required
            error={errors.failureCode?.message}
          >
            <Select
              id="fail-refund-code"
              error={Boolean(errors.failureCode)}
              {...register('failureCode')}
            >
              <option value="" disabled hidden />
              {REFUND_FAILURE_CODES.map((code) => (
                <option key={code} value={code}>
                  {REFUND_FAILURE_CODE_LABELS[code] || code}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField
            label="Lý do chi tiết"
            htmlFor="fail-refund-reason"
            required
            error={errors.reason?.message}
          >
            <textarea
              id="fail-refund-reason"
              rows={3}
              {...register('reason')}
              placeholder="Ghi rõ lý do ngân hàng từ chối hoặc nguyên nhân cần đối soát..."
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
              Xác nhận thất bại
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default AdminFailRefundModal
