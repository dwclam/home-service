import { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, X } from 'lucide-react'
import { BOOKING_STATUS_CONFIG, PAYMENT_ALLOCATION_CONFIG, REFUND_STATUS_CONFIG } from '../../../constants/status'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { formatDateTimeVi } from '../../../lib/date'
import { REFUND_REASON_LABELS } from '../customerPaymentApi'
import { hasRefundInfo, money, paymentKind, paymentState } from './paymentDisplay'
import { PaymentState } from './PaymentState'
import { ServiceIcon } from '../../../components/customer/ServiceIcon'

function Detail({ label, children }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>
}

function RefundDetails({ payment }) {
  const { refundReason, refundDueVnd, refundedAmountVnd, remainingRefundVnd, refunds = [] } = payment
  return (
    <>
      <dl>
        {refundReason && <Detail label="Lý do hoàn">{REFUND_REASON_LABELS[refundReason] ?? refundReason}</Detail>}
        <Detail label="Số tiền được hoàn">{money(refundDueVnd)}</Detail>
        <Detail label="Đã nhận hoàn">{money(refundedAmountVnd)}</Detail>
        {remainingRefundVnd !== 0 && (
          <Detail label="Còn chờ hoàn">
            {remainingRefundVnd < 0
              ? <span className="text-red-600">{money(remainingRefundVnd)} · Hoàn vượt nghĩa vụ</span>
              : money(remainingRefundVnd)}
          </Detail>
        )}
      </dl>
      {refunds.map((refund, index) => {
        const account = [refund.bankNameSnapshot, refund.maskedAccountNumberSnapshot].filter(Boolean).join(' · ')
        return (
          <div key={refund.id}>
            <dl>
              <Detail label={'Lần hoàn ' + (index + 1)}>
                <StatusBadge status={refund.status} configMap={REFUND_STATUS_CONFIG} />
              </Detail>
              {refunds.length > 1 && <Detail label="Thực hoàn">{money(refund.settledAmountVnd)}</Detail>}
              {account && <Detail label="Tài khoản nhận">{account}</Detail>}
              {refund.settledAt && <Detail label="Đã chuyển lúc">{formatDateTimeVi(refund.settledAt)}</Detail>}
              {refund.externalRefundId && <Detail label="Mã chuyển khoản">{refund.externalRefundId}</Detail>}
              {refund.failureReason && <Detail label="Thông tin hoàn">{refund.failureReason}</Detail>}
            </dl>
            <details className="mt-2.5">
              <summary className="ph-link">Chi tiết lần hoàn</summary>
              <dl>
                <Detail label="Mã hoàn tiền">{refund.merchantRefundReference}</Detail>
                <Detail label="Yêu cầu lúc">{formatDateTimeVi(refund.requestedAt)}</Detail>
                <Detail label="Số tiền yêu cầu">{money(refund.amountVnd)}</Detail>
                {refunds.length === 1 && <Detail label="Thực hoàn">{money(refund.settledAmountVnd)}</Detail>}
                {refund.accountHolderNameSnapshot && <Detail label="Chủ tài khoản">{refund.accountHolderNameSnapshot}</Detail>}
              </dl>
            </details>
          </div>
        )
      })}
    </>
  )
}

const hints = {
  PENDING: 'Nestify chưa ghi nhận khoản thanh toán này. Nếu đã bị trừ tiền, hãy kiểm tra kết quả trước khi thanh toán lại.',
  UNKNOWN: 'Giao dịch đang được xác minh. Hãy kiểm tra kết quả trước khi thanh toán lại.',
  EXPIRED: 'Lượt thanh toán đã hết hạn.',
  FAILED: 'Thanh toán không thành công.',
}

export function TransactionDialog({ order, payment, onClose, onShowBooking }) {
  const dialog = useRef(null)
  useLayoutEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  const hint = payment.failureReason || hints[payment.status]
  const state = paymentState(payment)
  return (
    <dialog
      ref={dialog} className="ph-dialog" aria-labelledby="ph-dialog-title"
      onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose() }}
    >
      <div>
        <header>
          <h2 id="ph-dialog-title" className="font-semibold">Chi tiết giao dịch</h2>
          <button className="ph-icon-btn" aria-label="Đóng chi tiết" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="ph-receipt">
          <div className="grid justify-items-center gap-1.5 text-center">
            <ServiceIcon title={order.serviceTitle} />
            <h3 className="text-sm font-medium">{order.serviceTitle}</h3>
            <strong className="font-display text-[28px] leading-tight text-ink">
              {money(payment.receivedAmountVnd ?? payment.expectedAmountVnd)}
            </strong>
            <PaymentState state={state} />
          </div>
          <dl>
            <Detail label="Khoản thanh toán">{paymentKind(payment.kind)}</Detail>
            <Detail label="Thời gian tạo">{formatDateTimeVi(payment.createdAt)}</Detail>
            <Detail label="Mã đơn"><Link className="ph-link" to={'/customer/bookings/' + order.bookingId}>{order.bookingCode}</Link></Detail>
            <Detail label="Trạng thái đơn">{BOOKING_STATUS_CONFIG[order.bookingStatus]?.label ?? order.bookingStatus}</Detail>
            <Detail label="Phương thức">{payment.processor === 'VNPAY' ? 'VNPay' : payment.processor}</Detail>
            <Detail label="Mã giao dịch">{payment.merchantReference}</Detail>
            {payment.expectedAmountVnd !== payment.receivedAmountVnd && (
              <Detail label="Số tiền yêu cầu">{money(payment.expectedAmountVnd)}</Detail>
            )}
            <Detail label="Thực thu">{money(payment.receivedAmountVnd)}</Detail>
            {payment.allocationStatus && payment.allocationStatus !== 'APPLIED' && (
              <Detail label="Ghi nhận vào đơn">{PAYMENT_ALLOCATION_CONFIG[payment.allocationStatus]?.label}</Detail>
            )}
          </dl>
          {hint && <p className="rounded-lg bg-slate-50 p-3">{hint}</p>}
          {hasRefundInfo(payment) && <RefundDetails payment={payment} />}
          <div className="grid gap-3 text-center">
            {onShowBooking && <button className="ph-btn" onClick={onShowBooking}>Tài khoản nhận hoàn</button>}
            <Link className="ph-btn" to={'/payments/result?paymentId=' + payment.id}>
              Xem kết quả thanh toán <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </dialog>
  )
}
