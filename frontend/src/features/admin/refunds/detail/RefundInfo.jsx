import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowUpRight, ChevronDown } from 'lucide-react'
import { REFUND_REASON_LABELS } from '../../../../constants/status'
import { formatDateTimeVi } from '../../../../lib/date'
import { money } from '../../dashboard/dashboard'
import { CopyField } from '../../payments/PaymentPreview'
import { refundCustomer } from '../refundList'
import { RefundActivity } from './RefundActivity'

function Reconciliation({ refund }) {
  const [expanded, setExpanded] = useState(false)
  const { paymentMerchantReference, paymentReceivedAmountVnd, paymentRefundDueVnd, processedByAdminEmail } = refund
  return (
    <>
      <button className="rd-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Thu gọn thông tin' : 'Thông tin đối soát'}
        <ChevronDown size={14} className={expanded ? 'rotate-180' : ''} />
      </button>
      {expanded && (
        <dl className="rd-extra">
          <div>
            <dt>Mã giao dịch</dt>
            <dd>{paymentMerchantReference
              ? <CopyField value={paymentMerchantReference} label="mã giao dịch" />
              : '#' + refund.paymentTransactionId}</dd>
          </div>
          <div><dt>Đã thu</dt><dd>{money(paymentReceivedAmountVnd)}</dd></div>
          <div><dt>Tổng phải hoàn</dt><dd>{money(paymentRefundDueVnd)}</dd></div>
          <div><dt>Số tiền theo lệnh</dt><dd>{money(refund.amountVnd)}</dd></div>
          <div><dt>Thời điểm lập lệnh</dt><dd>{formatDateTimeVi(refund.requestedAt)}</dd></div>
          {processedByAdminEmail && <div><dt>Người xử lý</dt><dd>{processedByAdminEmail}</dd></div>}
        </dl>
      )}
    </>
  )
}

export function RefundInfo({ refund, paymentLink }) {
  const { state } = useLocation()
  const { name, email } = refundCustomer(refund)
  const initial = name.trim().split(/\s+/).at(-1).charAt(0).toUpperCase()
  return (
    <section className="rd-info" aria-label="Thông tin lệnh">
      <h2>Thông tin lệnh</h2>
      <div className="rd-reference">
        <CopyField value={refund.merchantRefundReference} label="mã lệnh hoàn" />
      </div>
      <div className="rd-person">
        <span aria-hidden="true">{initial}</span>
        <div><strong>{name}</strong>{email && <p>{email}</p>}</div>
      </div>
      <dl>
        <div>
          <dt>Đơn đặt lịch</dt>
          <dd>
            <Link className="pd-link" to={'/admin/bookings/' + refund.bookingId}
              state={{ fromRefundId: refund.id, returnState: state }}>
              {refund.bookingCode}<ArrowUpRight size={14} />
            </Link>
          </dd>
        </div>
        <div>
          <dt>Lý do hoàn</dt>
          <dd>{REFUND_REASON_LABELS[refund.paymentRefundReason] || refund.paymentRefundReason || '—'}</dd>
        </div>
        {refund.status !== 'FAILED' && (
          <div>
            <dt>Giao dịch thu</dt>
            <dd>
              <Link className="pd-link" aria-label="Mở chi tiết giao dịch thu" {...paymentLink}>
                Mở chi tiết <ArrowUpRight size={14} />
              </Link>
            </dd>
          </div>
        )}
      </dl>
      <Reconciliation refund={refund} />
      {refund.auditLogs?.length > 0 && <RefundActivity refund={refund} />}
    </section>
  )
}
