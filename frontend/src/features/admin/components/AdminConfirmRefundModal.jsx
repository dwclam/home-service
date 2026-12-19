import { useEffect } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { X, CheckCircle2 } from 'lucide-react'

import { adminConfirmRefundSchema } from '../refundApi'
import { maskedAccount, refundCustomer } from '../refunds/refundList'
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

  const customer = refundCustomer(refund)

  const onSubmit = async (values) => {
    await onConfirm({
      externalRefundId: values.externalRefundId,
      processingFeeVnd: values.processingFeeVnd,
      note: values.note || '',
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 !m-0 flex items-center justify-center p-4 bg-ink/40 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-confirm-refund-title"
    >
      <form
        onSubmit={handleSubmit(onSubmit)}
        className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-lg max-h-full flex flex-col overflow-hidden"
      >
        <div className="px-4 sm:px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-3">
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
            className="w-8 h-8 shrink-0 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 cursor-pointer disabled:opacity-50"
            aria-label="Đóng hộp thoại"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:px-6 space-y-4 min-h-0 overflow-y-auto">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs text-neutral-600
            [&>dd]:text-right [&>dd]:text-ink [&>dd]:font-medium [&>dd]:[overflow-wrap:anywhere]">
            <dt>Số tiền hoàn</dt>
            <dd><strong className="text-base tabular-nums">{formatVnd(refund.amountVnd)}</strong></dd>
            <dt>Đơn đặt lịch</dt>
            <dd>{refund.bookingCode || '—'}</dd>
            <dt>Khách hàng</dt>
            <dd>
              {customer.name}
              {customer.email && (
                <span className="block mt-0.5 font-normal text-neutral-600">{customer.email}</span>
              )}
            </dd>
            <dt>Mã lệnh</dt>
            <dd className="font-mono">{refund.merchantRefundReference}</dd>
            <dt>Tài khoản nhận</dt>
            <dd>{refund.bankNameSnapshot} {maskedAccount(refund.maskedAccountNumberSnapshot)}</dd>
            <dt>Chủ tài khoản</dt>
            <dd>{refund.accountHolderNameSnapshot || '—'}</dd>
          </dl>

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
              placeholder="Mã giao dịch trên biên lai"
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
              placeholder="Số tiền phí (đ), nếu có"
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
        </div>

        <div className="border-t border-neutral-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="secondary" size="md" onClick={onClose} disabled={isSubmitting}>
            Hủy
          </Button>
          <Button type="submit" variant="primary" size="md" isLoading={isSubmitting}>
            Xác nhận thành công
          </Button>
        </div>
      </form>
    </div>
  )
}

export default AdminConfirmRefundModal
