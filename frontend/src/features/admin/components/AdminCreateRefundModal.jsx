import { useEffect } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { X, Landmark } from 'lucide-react'

import { adminCreateRefundSchema } from '../refundApi'
import { Button } from '../../../components/ui/Button'
import { FormField } from '../../../components/ui/FormField'

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

export const AdminCreateRefundModal = ({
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
    resolver: zodResolver(adminCreateRefundSchema),
    defaultValues: { note: '' },
  })

  const noteValue = useWatch({ control, name: 'note' }) || ''

  useEffect(() => {
    if (isOpen) {
      reset({ note: '' })
    }
  }, [isOpen, payment?.id, reset])

  if (!isOpen || !payment) return null

  const bank = payment.customerRefundBankAccount

  const onSubmit = async (values) => {
    await onConfirm({ note: values.note || '' })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-create-refund-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <h3
            id="admin-create-refund-title"
            className="text-[17px] font-semibold text-ink"
          >
            Tạo lệnh hoàn tiền thủ công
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
          <div className="p-3.5 rounded-md bg-neutral-50 border border-neutral-200 text-sm space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-neutral-500">Đơn hàng</span>
              <span className="font-semibold text-ink tabular-nums">
                {payment.bookingCode}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-neutral-500">Số tiền hoàn dự kiến</span>
              <span className="font-bold text-primary-600 tabular-nums">
                {formatVnd(payment.remainingRefundVnd)}
              </span>
            </div>
          </div>

          {bank && (
            <div className="p-3.5 rounded-md bg-sky-50 border border-sky-200 text-xs text-sky-900 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-sky-600" />
                <span>Tài khoản nhận hoàn sẽ được chụp vào lệnh</span>
              </p>
              <p>
                Ngân hàng: <strong className="text-ink">{bank.bankName}</strong>
              </p>
              <p className="tabular-nums">
                Số tài khoản:{' '}
                <strong className="font-mono text-ink">
                  {bank.accountNumber || bank.maskedAccountNumber}
                </strong>
              </p>
              <p>
                Chủ tài khoản:{' '}
                <strong className="text-ink">{bank.accountHolderName}</strong>
              </p>
            </div>
          )}

          <FormField
            label="Ghi chú nội bộ"
            htmlFor="create-refund-note"
            error={errors.note?.message}
          >
            <textarea
              id="create-refund-note"
              rows={3}
              {...register('note')}
              placeholder="Ghi chú đối soát trước khi lập lệnh hoàn tiền..."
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
              Tạo lệnh hoàn tiền
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default AdminCreateRefundModal
