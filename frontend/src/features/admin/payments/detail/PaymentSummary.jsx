import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AlertTriangle, ArrowUpRight, ChevronDown, CircleCheck, CircleX, Clock3, Info } from 'lucide-react'
import { PAYMENT_KIND_LABELS, REFUND_REASON_LABELS } from '../../../../constants/status'
import { formatDateTimeVi } from '../../../../lib/date'
import { money, statusLabel } from '../../dashboard/dashboard'
import { RefundStatus } from '../../refunds/RefundStatus'
import { maskedAccount, refundCustomer } from '../../refunds/refundList'
import { PaymentStatus } from '../PaymentStatus'
import { CopyField } from '../PaymentPreview'

function Field({ label, children, className }) {
  return <div className={className}><dt>{label}</dt><dd>{children}</dd></div>
}

function Receipt({ payment }) {
  const { state } = useLocation()
  const [expanded, setExpanded] = useState(false)
  const customer = refundCustomer(payment)
  const { receivedAmountVnd: received, expectedAmountVnd: expected, processor } = payment
  const kind = PAYMENT_KIND_LABELS[payment.kind] || payment.kind
  const gateway = processor === 'VNPAY' ? 'VNPay' : processor
  return (
    <section className="pd-card" aria-label="Thông tin giao dịch">
      <div className="pd-identity">
        <div>
          <div className="pd-amount">
            <strong>{money(received ?? expected)}</strong>
            <PaymentStatus row={payment} collectionOnly />
          </div>
          <p>{received == null ? 'Yêu cầu thu' : kind} · {gateway}</p>
          {received != null && received !== expected && <p className="pd-alert">Yêu cầu {money(expected)}</p>}
        </div>
        <div>
          <span>Khách hàng</span>
          <h2>{customer.name}</h2>
          {customer.email && <p>{customer.email}</p>}
        </div>
        <div>
          <span>Đơn đặt lịch</span>
          <Link className="pd-link" to={'/admin/bookings/' + payment.bookingId}
            state={{ fromPaymentId: payment.id, returnState: state }}>
            {payment.bookingCode}<ArrowUpRight size={15} />
          </Link>
          <p>{statusLabel(payment.bookingStatus)}</p>
        </div>
      </div>
      <div className="pd-references">
        <div>Mã giao dịch <CopyField value={payment.merchantReference} /></div>
        {payment.externalTransactionId && (
          <div>Mã {gateway} <CopyField value={payment.externalTransactionId} /></div>
        )}
        <button className="pd-link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Thu gọn' : <><span>Thông tin thêm</span><span>Mã giao dịch và thời gian</span></>}
          <ChevronDown size={15} className={expanded ? 'rotate-180' : ''} />
        </button>
      </div>
      {expanded && (
        <dl className="pd-details">
          <Field label="Thời gian tạo">{formatDateTimeVi(payment.createdAt)}</Field>
          <Field label="Loại khoản thu">{kind}</Field>
          <Field label="Số tiền yêu cầu">{money(expected)}</Field>
          <Field label="Thực thu">{received == null ? 'Chưa xác định' : money(received)}</Field>
          {payment.succeededAt && <Field label="Thu thành công">{formatDateTimeVi(payment.succeededAt)}</Field>}
          {payment.processingFeeVnd > 0 && <Field label="Phí xử lý cổng">{money(payment.processingFeeVnd)}</Field>}
        </dl>
      )}
    </section>
  )
}

function RefundProgress({ refund, account }) {
  if (refund.open) return <RefundStatus row={refund.open} />
  if (refund.settled) return <span className="status good"><CircleCheck size={15} />Đã hoàn đủ</span>
  let label = 'Cần kiểm tra'
  if (refund.pending) label = 'Đang xử lý'
  else if (refund.canCreate) label = 'Chưa lập lệnh'
  else if (!refund.unresolved && !account) label = 'Chờ tài khoản'
  return <span className="status warn"><Clock3 size={15} />{label}</span>
}

function Recipient({ account, refund }) {
  const { snapshot, previous, settled, open } = refund
  const updated = snapshot ? 'Theo lệnh hoàn' : account?.updatedAt && 'Cập nhật ' + formatDateTimeVi(account.updatedAt)
  return (
    <section>
      <div className="pd-heading"><h2>Tài khoản nhận</h2><small>{updated}</small></div>
      {snapshot || account ? (
        <dl>
          <Field label="Ngân hàng">{(snapshot ? snapshot.bankNameSnapshot : account.bankName) || '—'}</Field>
          <Field label="Số tài khoản">
            {snapshot ? maskedAccount(snapshot.maskedAccountNumberSnapshot)
              : account.accountNumber ? <CopyField value={account.accountNumber} /> : maskedAccount(account.maskedAccountNumber)}
          </Field>
          <Field label="Chủ tài khoản">{(snapshot ? snapshot.accountHolderNameSnapshot : account.accountHolderName) || '—'}</Field>
        </dl>
      ) : (
        <p className="pd-note">Khách chưa gửi thông tin nhận hoàn. Khi khách bổ sung, bạn có thể lập lệnh tại đây.</p>
      )}
      {previous && (
        <p className="pd-hint"><Info size={16} />
          Khách đã đổi tài khoản. Lần chuyển tới {previous.bankNameSnapshot} {maskedAccount(previous.maskedAccountNumberSnapshot)} đã thất bại.
        </p>
      )}
      {refund.canCreate && !previous && (
        <p className="pd-hint"><Info size={16} />Kiểm tra thông tin người nhận trước khi tạo lệnh hoàn tiền.</p>
      )}
      {open && <p className="pd-hint"><Info size={16} />Mở lệnh hoàn để đối chiếu tài khoản đã lưu khi lập lệnh.</p>}
      {settled && snapshot && <p className="pd-hint"><Info size={16} />Đã hoàn đủ. Đây là tài khoản của lần hoàn thành công gần nhất.</p>}
    </section>
  )
}

function RefundSummary({ payment, refund }) {
  const { refundDueVnd: due, remainingRefundVnd: remaining, refundReason, customerRefundBankAccount: account } = payment
  const over = remaining < 0
  return (
    <section className="pd-card pd-refund">
      <section>
        <div className="pd-heading">
          <h2>Hoàn tiền</h2>
          {over ? <span className="status bad"><AlertTriangle size={15} />Hoàn vượt nghĩa vụ</span>
            : <RefundProgress refund={refund} account={account} />}
        </div>
        <dl>
          {refundReason && <Field label="Lý do">{REFUND_REASON_LABELS[refundReason] || refundReason}</Field>}
          <Field label="Số tiền cần hoàn">{due == null ? 'Chưa xác định' : money(due)}</Field>
          <Field label="Đã hoàn">{money(payment.refundedAmountVnd ?? 0)}</Field>
          <Field label={over ? 'Số tiền hoàn vượt' : 'Còn phải hoàn'}
            className={'pd-total' + (over ? ' pd-alert' : refund.settled ? ' pd-settled' : '')}>
            {remaining == null ? 'Chưa xác định' : money(Math.abs(remaining))}
          </Field>
        </dl>
      </section>
      <Recipient account={account} refund={refund} />
    </section>
  )
}

function Reconciliation({ payment, refund }) {
  const { status, failureReason, auditLogs } = payment
  const unknown = status === 'UNKNOWN'
  const needsReview = unknown || (status === 'SUCCEEDED' && refund.unresolved)
  const closed = status === 'FAILED' && auditLogs?.some(log => log.action === 'ADMIN_RESOLVE_UNKNOWN_PAYMENT_FAILED')
  const applied = status === 'SUCCEEDED' && !refund.visible && !needsReview

  if (!needsReview && !closed && !applied) {
    return failureReason && (
      <div className="pd-warning" role="status">
        <AlertTriangle size={18} /><div>{failureReason}</div>
      </div>
    )
  }

  return (
    <section className="pd-card pd-reconciliation">
      <div className="pd-heading">
        <h2>Đối soát giao dịch</h2>
        {needsReview && <span className="status warn"><AlertTriangle size={15} />Cần kiểm tra</span>}
        {closed && <span className="status muted"><CircleX size={15} />Đã đóng</span>}
        {applied && <span className="status good"><CircleCheck size={15} />Đã ghi nhận</span>}
      </div>
      <p className="pd-note">
        {unknown && 'VNPay chưa xác nhận đã thu tiền. Đồng bộ và kiểm tra bằng chứng trước khi xác nhận chưa thu.'}
        {needsReview && !unknown && 'Cần đối soát khoản thu trước khi xác định số tiền phải hoàn.'}
        {closed && 'Quản trị viên đã xác nhận giao dịch chưa thu tiền.'}
        {applied && 'Khoản thu đã được ghi nhận cho đơn đặt lịch. Không có khoản cần hoàn.'}
      </p>
      {failureReason && (
        <details className="pd-note mt-2">
          <summary>Ghi nhận từ cổng hoặc đối soát</summary>
          {failureReason}
        </details>
      )}
    </section>
  )
}

export function PaymentSummary({ payment, refund }) {
  return (
    <>
      <Receipt payment={payment} />
      <Reconciliation payment={payment} refund={refund} />
      {refund.visible && <RefundSummary payment={payment} refund={refund} />}
    </>
  )
}
