import { useEffect } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { X, CheckCircle2 } from 'lucide-react'

import { adminConfirmRefundSchema } from '../refundApi'
import { Button } from '../../../components/ui/Button'
import { FormField } from '../../../components/ui/FormField'
import { Input } from '../../../components/ui/Input'

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

export const AdminConfirmRefundModal = ({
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
    resolver: zodResolver(adminConfirmRefundSchema),
    defaultValues: {
      externalRefundId: '',
      processingFeeVnd: '',
      note: '',
    },
  })

  const noteValue = useWatch({ control, name: 'note' }) || ''

  useEffect(() => {
    if (isOpen) {
      reset({
        externalRefundId: '',
        processingFeeVnd: '',
        note: '',
      })
    }
  }, [isOpen, refund?.id, reset])

  if (!isOpen || !refund) return null

  const onSubmit = async (values) => {
    await onConfirm({
      externalRefundId: values.externalRefundId,
      processingFeeVnd: values.processingFeeVnd,
      note: values.note || '',
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-confirm-refund-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <h3
            id="admin-confirm-refund-title"
            className="text-[17px] font-semibold text-ink"
          >
            Xác nhận đã chuyển hoàn thành công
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
              <strong className="text-emerald-700">
                {formatVnd(refund.amountVnd)}
              </strong>{' '}
              · {refund.bankNameSnapshot || '—'}{' '}
              {refund.maskedAccountNumberSnapshot || ''}
            </p>
          </div>

          <div className="p-3.5 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5 leading-relaxed">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>
              Chỉ xác nhận sau khi ngân hàng đã báo chuyển khoản thành công. Nhập đúng mã giao dịch trên biên lai và không đưa số tài khoản nhận hoàn vào ô mã giao dịch.
            </span>
          </div>

          <FormField
            label="Mã giao dịch chuyển khoản"
            htmlFor="confirm-refund-external-id"
            required
            error={errors.externalRefundId?.message}
          >
            <Input
              id="confirm-refund-external-id"
              placeholder="Nhập mã giao dịch từ biên lai ngân hàng"
              error={Boolean(errors.externalRefundId)}
              {...register('externalRefundId')}
            />
          </FormField>

          <FormField
            label="Phí chuyển khoản"
            htmlFor="confirm-refund-fee"
            error={errors.processingFeeVnd?.message}
          >
            <Input
              id="confirm-refund-fee"
              type="number"
              min="0"
              step="1"
              placeholder="Nhập phí chuyển khoản bằng VND nếu có"
              error={Boolean(errors.processingFeeVnd)}
              {...register('processingFeeVnd')}
            />
          </FormField>

          <FormField
            label="Ghi chú biên lai"
            htmlFor="confirm-refund-note"
            error={errors.note?.message}
          >
            <textarea
              id="confirm-refund-note"
              rows={2}
              {...register('note')}
              placeholder="Ghi chú đối chiếu biên lai chuyển khoản..."
              className="w-full rounded-md border border-neutral-200 px-3.5 py-2.5 text-sm text-ink placeholder:text-neutral-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
            />
            <div className="mt-1 flex justify-end text-[11px] text-neutral-400 tabular-nums">
              {noteValue.trim().length}/500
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
              variant="primary"
              size="md"
              isLoading={isSubmitting}
            >
              Xác nhận thành công
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default AdminConfirmRefundModal
