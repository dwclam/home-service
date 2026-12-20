import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Check, Copy, FileText, RotateCcw } from 'lucide-react'
import toast from 'react-hot-toast'
import { GATEWAY_EVENT_TYPE_LABELS, REFUND_REASON_LABELS } from '../../../constants/status'
import { formatDateTimeVi } from '../../../lib/date'
import { money } from '../dashboard/dashboard'
import { PaymentDrawer } from './PaymentDrawer'
import { PaymentStatus } from './PaymentStatus'
import { canReprocess, kindLabels, refundInfo } from './paymentList'
import { extractReadableEvidence } from './gatewayEvidence'

export function CopyField({ value, label, children }) {
  const [copied, setCopied] = useState(false)
  if (value == null || value === '') return '—'
  const text = String(value)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      if (label) toast.success('Đã sao chép ' + label + '.')
    } catch {
      toast.error('Không thể sao chép tự động. Vui lòng chọn mã để sao chép.')
    }
  }
  return (
    <button className={text.length > 18 ? 'copy long-code' : 'copy'} title={copied ? 'Đã sao chép' : 'Sao chép'}
      aria-label={'Sao chép ' + (label || text)} aria-description={label ? text : undefined}
      onClick={copy} onBlur={() => setCopied(false)}>
      {children ?? value}{copied ? <Check size={15} /> : <Copy size={14} />}
    </button>
  )
}

export function Item({ label, children }) {
  return <div className="ov-row"><span>{label}</span><b>{children}</b></div>
}

function Summary({ row, label, amount }) {
  return (
    <div className="lead">
      <div><small>{label}</small><h3>{money(amount)}</h3></div>
      <PaymentStatus row={row} />
    </div>
  )
}

function PaymentDetails({ row, onViewEvents }) {
  const { remaining, note } = refundInfo(row)
  return (
    <>
      <Summary row={row} label="Thực thu" amount={row.receivedAmountVnd} />
      <Item label="Số tiền yêu cầu">{money(row.expectedAmountVnd)}</Item>
      <Item label="Khoản thu">{kindLabels[row.kind] || row.kind}</Item>
      <Item label="Mã đơn"><Link className="order" to={'/admin/bookings/' + row.bookingId}>{row.bookingCode}</Link></Item>
      <Item label="Khách hàng">{row.customerDisplayName || '—'}<small>{row.customerEmail}</small></Item>
      {(row.refundDueVnd > 0 || row.refundedAmountVnd > 0 || row.hasPendingRefund) && (
        <>
          <h3>Hoàn tiền</h3>
          {row.refundReason && <Item label="Lý do">{REFUND_REASON_LABELS[row.refundReason] || row.refundReason}</Item>}
          <Item label="Phải hoàn">{money(row.refundDueVnd)}</Item>
          <Item label="Đã hoàn">{money(row.refundedAmountVnd)}</Item>
          <Item label="Còn phải hoàn">{money(remaining)}{note && <small>{note}</small>}</Item>
        </>
      )}
      {row.status === 'SUCCEEDED' && row.refundDueVnd == null && (
        <p className="note">Chưa xác định được số tiền phải hoàn.</p>
      )}
      <h3>Đối chiếu giao dịch</h3>
      <Item label="Tham chiếu"><CopyField value={row.merchantReference} /></Item>
      <Item label="Mã VNPay"><CopyField value={row.externalTransactionId} /></Item>
      <Item label="Tạo lúc">{formatDateTimeVi(row.createdAt)}</Item>
      {row.merchantReference && (
        <button className="ov-link related" onClick={() => onViewEvents(row)}>
          <FileText /> Sự kiện VNPay liên quan <ArrowRight />
        </button>
      )}
    </>
  )
}

function EventDetails({ row, busy, onReprocess, detailState }) {
  const [error, setError] = useState('')
  const evidence = extractReadableEvidence(row.verifiedPayload)
  const { responseCode, transactionStatus, gatewayOutcome } = evidence

  async function retry() {
    setError('')
    const message = await onReprocess(row)
    if (message) setError(message)
  }

  return (
    <>
      <Summary row={row} label={GATEWAY_EVENT_TYPE_LABELS[row.eventType]} amount={evidence.amountVnd} />
      {row.processingError && <p className="note" role="status">{row.processingError}</p>}
      <Item label="Nhận lúc">{formatDateTimeVi(row.receivedAt)}</Item>
      {row.processedAt && <Item label="Xử lý lúc">{formatDateTimeVi(row.processedAt)}</Item>}
      <Item label="Giao dịch">
        {row.paymentTransactionId ? (
          <Link className="order" to={'/admin/payments/' + row.paymentTransactionId} state={detailState}>#{row.paymentTransactionId}</Link>
        ) : row.refundId ? 'Phiếu hoàn tiền #' + row.refundId : 'Chưa khớp'}
      </Item>
      <h3>Bằng chứng từ VNPay</h3>
      <Item label="Tham chiếu"><CopyField value={row.merchantReference} /></Item>
      <Item label="Mã VNPay"><CopyField value={row.externalReference || evidence.txNo} /></Item>
      {evidence.bankInfo && <Item label="Ngân hàng / Thẻ">{evidence.bankInfo}</Item>}
      {responseCode && <Item label="Mã phản hồi">{responseCode}</Item>}
      {transactionStatus && <Item label="Mã trạng thái">{transactionStatus}</Item>}
      {gatewayOutcome && <Item label="Kết quả">{gatewayOutcome}</Item>}
      <details>
        <summary>Dữ liệu sự kiện</summary>
        <pre>{JSON.stringify({ eventKey: row.eventKey, verifiedPayload: evidence.payload ?? row.verifiedPayload }, null, 2)}</pre>
      </details>
      {canReprocess(row) && (
        <div className="retry">
          <button className="ov-btn" disabled={busy} onClick={retry}>
            <RotateCcw size={15} className={busy ? 'animate-spin' : ''} />
            {busy ? 'Đang xử lý…' : 'Xử lý lại'}
          </button>
          {error && <p role="alert" className="ov-red mt-2">{error}</p>}
        </div>
      )}
    </>
  )
}

export function PaymentPreview({ row, events, onClose, onViewEvents, onReprocess, busy, detailState }) {
  const paymentId = events ? row.paymentTransactionId : row.id
  return (
    <PaymentDrawer title={events ? 'Sự kiện VNPay' : 'Xem nhanh giao dịch'} onClose={onClose} busy={busy}
      footer={
        <>
          <button className="ov-btn" disabled={busy} onClick={onClose}>Đóng</button>
          {paymentId && (
            <Link className="ov-btn ov-primary" to={'/admin/payments/' + paymentId} state={detailState}>
              {events ? 'Xem giao dịch' : 'Mở chi tiết'}<ArrowRight size={16} />
            </Link>
          )}
        </>
      }>
      {events
        ? <EventDetails row={row} busy={busy} onReprocess={onReprocess} detailState={detailState} />
        : <PaymentDetails row={row} onViewEvents={onViewEvents} />}
    </PaymentDrawer>
  )
}
