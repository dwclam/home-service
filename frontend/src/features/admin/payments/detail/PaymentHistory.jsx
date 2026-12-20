import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, RotateCcw } from 'lucide-react'
import { GATEWAY_EVENT_TYPE_LABELS, REFUND_FAILURE_CODE_LABELS, getPaymentDisplayStatus } from '../../../../constants/status'
import { formatDateTimeVi } from '../../../../lib/date'
import { GatewayEventPayloadModal } from '../../components/GatewayEventPayloadModal'
import { money } from '../../dashboard/dashboard'
import { maskedAccount } from '../../refunds/refundList'
import { RefundStatus } from '../../refunds/RefundStatus'
import { PaymentStatus } from '../PaymentStatus'
import { canReprocess, paymentLabels } from '../paymentList'

const AUDIT_ACTION_LABELS = {
  ADMIN_SYNC_PAYMENT: 'Đồng bộ giao dịch từ cổng',
  ADMIN_RESOLVE_UNKNOWN_PAYMENT_FAILED: 'Đóng giao dịch chưa thu thành thất bại',
  ADMIN_REPROCESS_GATEWAY_EVENT: 'Xử lý lại sự kiện cổng',
}

const GATEWAY_OUTCOME_LABELS = {
  SUCCEEDED: 'Cổng xác nhận đã thu',
  PENDING: 'Đang chờ tại cổng',
  FAILED: 'Cổng báo thất bại',
  EXPIRED: 'Hết hạn tại cổng',
  NOT_FOUND: 'Không tìm thấy trên cổng',
  UNKNOWN: 'Chưa rõ kết quả',
}

const RECONCILIATION_STATUS_LABELS = {
  APPLIED: 'Đã áp dụng kết quả',
  ALREADY_CONFIRMED: 'Đã ghi nhận trước đó',
  ORDER_NOT_FOUND: 'Không khớp giao dịch',
  AMOUNT_MISMATCH_RECORDED: 'Ghi nhận sai lệch số tiền',
  AMOUNT_MISMATCH_UNAPPLIED: 'Sai lệch số tiền chưa áp dụng',
  UNKNOWN_OUTCOME_RECORDED: 'Ghi nhận kết quả chưa rõ',
  CONFLICT_NEEDS_REVIEW: 'Xung đột dữ liệu cần kiểm tra',
}

function displayStatus(state) {
  return paymentLabels[getPaymentDisplayStatus(state?.status, state?.allocationStatus)] || state?.status || '—'
}

function AuditEntry({ log }) {
  const { before, after, gatewayOutcome, reconciliationStatus, resolvedEventIds } = log.changes || {}
  return (
    <article className="pd-entry">
      <time>{formatDateTimeVi(log.createdAt)}</time>
      <div>
        <h3>{AUDIT_ACTION_LABELS[log.action] || log.action}</h3>
        <p>{log.adminDisplayName || 'Quản trị viên'}{log.reason && ' · ' + log.reason}</p>
        {(before?.status || after?.status) && <p>{displayStatus(before)} → {displayStatus(after)}</p>}
        {gatewayOutcome && <p>{GATEWAY_OUTCOME_LABELS[gatewayOutcome] || gatewayOutcome}</p>}
        {reconciliationStatus && <p>{RECONCILIATION_STATUS_LABELS[reconciliationStatus] || reconciliationStatus}</p>}
        {resolvedEventIds?.length > 0 && <p>Sự kiện đã đóng kèm: {resolvedEventIds.length}</p>}
      </div>
    </article>
  )
}

function RefundEntry({ row, refundState }) {
  const failure = REFUND_FAILURE_CODE_LABELS[row.failureCode] || row.failureCode
  const amount = row.status === 'SUCCEEDED' ? row.settledAmountVnd : row.amountVnd
  return (
    <article className="pd-entry">
      <RefundStatus row={row} />
      <div>
        <h3>{money(amount)} · {row.bankNameSnapshot || '—'} {maskedAccount(row.maskedAccountNumberSnapshot)}</h3>
        <p>{formatDateTimeVi(row.settledAt || row.updatedAt || row.requestedAt)}{failure && ' · ' + failure}</p>
        <details>
          <summary>{row.merchantRefundReference}</summary>
          <p>Lập lúc {formatDateTimeVi(row.requestedAt)} · Yêu cầu {money(row.amountVnd)}</p>
          {row.accountHolderNameSnapshot && <p>Chủ tài khoản: {row.accountHolderNameSnapshot}</p>}
          {row.externalRefundId && <p>Mã chuyển khoản: {row.externalRefundId}</p>}
          {row.processingFeeVnd != null && <p>Phí chuyển khoản: {money(row.processingFeeVnd)}</p>}
          {row.processedByAdminEmail && <p>Người xử lý: {row.processedByAdminEmail}</p>}
          {row.failureReason && <p className="pd-alert">{row.failureReason}</p>}
        </details>
      </div>
      <Link className="pd-link" to={'/admin/refunds/' + row.id} state={refundState}>
        Xem lệnh <ChevronRight size={15} />
      </Link>
    </article>
  )
}

function GatewayEntry({ event, onView, onReprocess, blocked, processing }) {
  return (
    <article className="pd-entry">
      <PaymentStatus row={event} />
      <div>
        <h3>{GATEWAY_EVENT_TYPE_LABELS[event.eventType] || event.eventType} · {event.merchantReference || '—'}</h3>
        <p>Nhận {formatDateTimeVi(event.receivedAt)}{event.processedAt && ' · Xử lý ' + formatDateTimeVi(event.processedAt)}</p>
        {event.externalReference && <p>Mã cổng: {event.externalReference}</p>}
        {!event.paymentTransactionId && <p>Khớp theo mã tham chiếu</p>}
        {event.processingError && <p className="pd-alert">{event.processingError}</p>}
      </div>
      <div className="pd-actions">
        <button className="pd-link" onClick={() => onView(event.id)}>Bằng chứng <ChevronRight size={15} /></button>
        {canReprocess(event) && (
          <button className="ov-btn" disabled={blocked} onClick={() => onReprocess(event)}>
            <RotateCcw size={14} className={processing ? 'animate-spin' : ''} />Xử lý lại
          </button>
        )}
      </div>
    </article>
  )
}

export function PaymentHistory({ payment, showRefunds, blocked, action, onReprocess, refundState }) {
  const [tab, setTab] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const refunds = payment.refunds ?? []
  const events = payment.gatewayEvents ?? []
  const selected = events.find(event => event.id === selectedId)
  const logs = payment.auditLogs ?? []
  const tabs = [
    { key: 'refunds', label: 'Lịch sử hoàn tiền', short: 'Lệnh hoàn', count: refunds.length },
    { key: 'events', label: 'Sự kiện VNPay', short: 'VNPay', count: events.length },
    { key: 'logs', label: 'Nhật ký quản trị', short: 'Nhật ký', count: logs.length },
  ].filter(item => item.count || (item.key === 'refunds' && showRefunds))
  if (!tabs.length) return null
  const needsReview = events.some(event => event.processingStatus !== 'APPLIED')
  const active = tabs.find(item => item.key === tab)?.key ?? (needsReview ? 'events' : tabs[0].key)

  return (
    <section className="pd-card">
      <div className="pd-tabs" role="group" aria-label="Lịch sử giao dịch">
        {tabs.map(item => (
          <button key={item.key} aria-pressed={active === item.key} onClick={() => setTab(item.key)}
            aria-label={item.label} className={needsReview && item.key === 'events' ? 'pd-review' : ''}>
            <span>{item.label}</span><span>{item.short}</span><b>{item.count}</b>
          </button>
        ))}
      </div>
      <div className="pd-list">
        {active === 'refunds' && (refunds.length
          ? refunds.slice().reverse().map(row => <RefundEntry key={row.id} row={row} refundState={refundState} />)
          : <p className="pd-note">Chưa lập lệnh hoàn tiền cho giao dịch này.</p>)}
        {active === 'events' && events.map(event => (
          <GatewayEntry key={event.id} event={event} onView={setSelectedId} onReprocess={onReprocess}
            blocked={blocked} processing={action === event.id} />
        ))}
        {active === 'logs' && logs.map(log => <AuditEntry key={log.id} log={log} />)}
      </div>
      {selected && (
        <GatewayEventPayloadModal event={selected} onClose={() => setSelectedId(null)}
          blocked={blocked} onReprocess={onReprocess} />
      )}
    </section>
  )
}
