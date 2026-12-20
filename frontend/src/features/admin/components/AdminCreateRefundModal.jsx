import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Info } from 'lucide-react'
import { FormField } from '../../../components/ui/FormField'
import { money } from '../dashboard/dashboard'
import { PaymentDrawer } from '../payments/PaymentDrawer'
import { adminCreateRefundSchema } from '../refundApi'
import { maskedAccount, refundCustomer } from '../refunds/refundList'

export function AdminCreateRefundModal({ payment, onClose, onConfirm }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(adminCreateRefundSchema),
    defaultValues: { note: '' },
  })
  const bank = payment.customerRefundBankAccount
  const customer = refundCustomer(payment)

  return (
    <PaymentDrawer centered title="Tạo lệnh hoàn tiền" busy={isSubmitting} onClose={onClose} footer={
      <>
        <button className="ov-btn" onClick={onClose} disabled={isSubmitting}>Hủy</button>
        <button className="ov-btn ov-primary" form="create-refund" disabled={isSubmitting}>
          {isSubmitting ? 'Đang tạo…' : 'Tạo lệnh'}
        </button>
      </>
    }>
      <dl>
        <div>
          <dt>Khách hàng</dt>
          <dd>{customer.name}{customer.email && <p>{customer.email}</p>}</dd>
        </div>
        <div><dt>Đơn đặt lịch</dt><dd>{payment.bookingCode}</dd></div>
        <div><dt>Ngân hàng</dt><dd>{bank.bankName}</dd></div>
        <div><dt>Số tài khoản</dt><dd>{maskedAccount(bank.maskedAccountNumber)}</dd></div>
        <div><dt>Chủ tài khoản</dt><dd>{bank.accountHolderName}</dd></div>
        <div className="pd-total"><dt>Số tiền hoàn</dt><dd>{money(payment.remainingRefundVnd)}</dd></div>
      </dl>
      <p className="pd-hint">
        <Info size={16} />
        Lệnh mới sẽ dùng tài khoản hiện tại của khách. Bước này chỉ lập lệnh, tiền chưa được chuyển.
      </p>
      <form id="create-refund" onSubmit={handleSubmit(onConfirm)}>
        <FormField label="Ghi chú (không bắt buộc)" htmlFor="create-refund-note" error={errors.note?.message}>
          <textarea id="create-refund-note" rows={2} {...register('note')} placeholder="Ghi chú cho lần hoàn này" />
        </FormField>
      </form>
    </PaymentDrawer>
  )
}

export default AdminCreateRefundModal
