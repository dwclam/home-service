import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { AlertTriangle } from 'lucide-react'
import { FormField } from '../../../components/ui/FormField'
import { money } from '../dashboard/dashboard'
import { adminResolveUnknownPaymentSchema } from '../paymentReconciliationApi'
import { PaymentDrawer } from '../payments/PaymentDrawer'

export function AdminResolveUnknownPaymentModal({ payment, onClose, onConfirm }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(adminResolveUnknownPaymentSchema),
    defaultValues: { reason: '' },
  })

  return (
    <PaymentDrawer centered title="Xác nhận chưa thu tiền" busy={isSubmitting} onClose={onClose} footer={
      <>
        <button className="ov-btn" onClick={onClose} disabled={isSubmitting}>Hủy</button>
        <button className="ov-btn pd-danger" form="resolve-payment" disabled={isSubmitting}>
          {isSubmitting ? 'Đang xác nhận…' : 'Xác nhận chưa thu'}
        </button>
      </>
    }>
      <dl>
        <div><dt>Mã giao dịch</dt><dd>{payment.merchantReference}</dd></div>
        <div><dt>Đơn đặt lịch</dt><dd>{payment.bookingCode}</dd></div>
        <div><dt>Số tiền yêu cầu</dt><dd>{money(payment.expectedAmountVnd)}</dd></div>
      </dl>
      <p className="pd-warning">
        <AlertTriangle size={17} />
        Chỉ chuyển giao dịch sang Thất bại sau khi đối chiếu với cổng và xác nhận khách chưa bị trừ tiền.
        Nếu có bằng chứng thu tiền hợp lệ sau đó, hệ thống vẫn tiếp tục ghi nhận.
      </p>
      <form id="resolve-payment" onSubmit={handleSubmit(onConfirm)}>
        <FormField label="Lý do đối soát" htmlFor="resolve-payment-reason" required error={errors.reason?.message}>
          <textarea id="resolve-payment-reason" rows={3} {...register('reason')}
            placeholder="Nhập kết quả kiểm tra với VNPay" />
        </FormField>
      </form>
    </PaymentDrawer>
  )
}

export default AdminResolveUnknownPaymentModal
