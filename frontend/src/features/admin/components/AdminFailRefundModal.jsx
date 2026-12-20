import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { FormField } from '../../../components/ui/FormField'
import { REFUND_FAILURE_CODE_LABELS } from '../../../constants/status'
import { adminFailRefundSchema, REFUND_FAILURE_CODES } from '../refundApi'
import { RefundActionDialog } from '../refunds/detail/RefundActionDialog'

export function AdminFailRefundModal({ refund, onClose, onConfirm, error }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(adminFailRefundSchema),
    defaultValues: { failureCode: '', reason: '' },
  })

  return (
    <RefundActionDialog failure refund={refund} onClose={onClose} onSubmit={handleSubmit(onConfirm)}
      busy={isSubmitting} error={error}>
      <fieldset className="rd-reasons" aria-describedby={errors.failureCode && 'refund-code-error'}>
        <legend>Lý do thất bại <span className="text-red-500" aria-hidden="true">*</span></legend>
        {REFUND_FAILURE_CODES.map(code => (
          <label key={code}>
            <input type="radio" value={code} {...register('failureCode')} />
            {REFUND_FAILURE_CODE_LABELS[code] || code}
          </label>
        ))}
        {errors.failureCode && (
          <p className="text-xs text-red-500" role="alert" id="refund-code-error">{errors.failureCode.message}</p>
        )}
      </fieldset>
      <FormField label="Lý do chi tiết" htmlFor="fail-refund-reason" required error={errors.reason?.message}>
        <textarea rows={3} {...register('reason')} placeholder="Ghi rõ kết quả từ ngân hàng, ít nhất 10 ký tự" />
      </FormField>
    </RefundActionDialog>
  )
}

export default AdminFailRefundModal
