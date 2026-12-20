import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { FormField } from '../../../components/ui/FormField'
import { Input } from '../../../components/ui/Input'
import { adminConfirmRefundSchema } from '../refundApi'
import { RefundActionDialog } from '../refunds/detail/RefundActionDialog'

export function AdminConfirmRefundModal({ refund, onClose, onConfirm, error }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(adminConfirmRefundSchema),
    defaultValues: { externalRefundId: '', processingFeeVnd: '', note: '' },
  })

  return (
    <RefundActionDialog refund={refund} onClose={onClose} onSubmit={handleSubmit(onConfirm)}
      busy={isSubmitting} error={error}>
      <div className="rd-receipt-fields">
        <FormField label="Mã chuyển khoản" htmlFor="confirm-refund-external-id" required
          error={errors.externalRefundId?.message}>
          <Input autoComplete="off" placeholder="Mã trên biên lai" {...register('externalRefundId')} />
        </FormField>
        <FormField label="Phí (đ) (tùy chọn)" htmlFor="confirm-refund-fee" error={errors.processingFeeVnd?.message}>
          <Input type="number" inputMode="numeric" min="0" step="1" placeholder="0" {...register('processingFeeVnd')} />
        </FormField>
      </div>
      <FormField label="Ghi chú biên lai (tùy chọn)" htmlFor="confirm-refund-note" error={errors.note?.message}>
        <textarea rows={2} {...register('note')} placeholder="Ghi chú cho lần chuyển này" />
      </FormField>
    </RefundActionDialog>
  )
}

export default AdminConfirmRefundModal
