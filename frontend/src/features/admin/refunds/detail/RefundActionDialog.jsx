import { AlertTriangle, Info } from 'lucide-react'
import { money } from '../../dashboard/dashboard'
import { PaymentDrawer } from '../../payments/PaymentDrawer'
import { maskedAccount, refundCustomer } from '../refundList'

export function RefundActionDialog({ refund, failure = false, busy, error, onClose, onSubmit, children }) {
  const customer = refundCustomer(refund)
  const title = failure ? 'Đánh dấu thất bại' : 'Xác nhận đã chuyển tiền'
  const submitLabel = failure ? 'Xác nhận thất bại' : 'Xác nhận thành công'
  return (
    <PaymentDrawer centered title={title} busy={busy} onClose={onClose} footer={
      <>
        <button className="ov-btn" onClick={onClose} disabled={busy}>Hủy</button>
        <button className={failure ? 'ov-btn pd-danger' : 'ov-btn ov-primary'} form="refund-action" disabled={busy}>
          {busy ? 'Đang ghi nhận…' : submitLabel}
        </button>
      </>
    }>
      <dl>
        <div><dt>Khách hàng</dt><dd>{customer.name}{customer.email && <p>{customer.email}</p>}</dd></div>
        <div><dt>Đơn đặt lịch</dt><dd>{refund.bookingCode || '—'}</dd></div>
        <div>
          <dt>Tài khoản nhận</dt>
          <dd>{refund.bankNameSnapshot} {maskedAccount(refund.maskedAccountNumberSnapshot)}</dd>
        </div>
        <div><dt>Chủ tài khoản</dt><dd>{refund.accountHolderNameSnapshot || '—'}</dd></div>
        <div className="pd-total"><dt>Số tiền hoàn</dt><dd>{money(refund.amountVnd)}</dd></div>
      </dl>
      {failure ? (
        <p className="pd-warning">
          <AlertTriangle size={16} />
          Chỉ đánh dấu khi chắc chắn tiền chưa chuyển. Lệnh này sẽ đóng, số còn phải hoàn được giữ nguyên.
        </p>
      ) : (
        <p className="pd-hint">
          <Info size={16} />
          Nestify chỉ ghi nhận kết quả. Hãy đối chiếu với biên lai ngân hàng trước khi xác nhận.
        </p>
      )}
      <form id="refund-action" onSubmit={onSubmit}>
        <fieldset disabled={busy}>{children}</fieldset>
        {error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}
      </form>
    </PaymentDrawer>
  )
}
