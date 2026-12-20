import { AlertTriangle } from 'lucide-react'
import { GATEWAY_EVENT_TYPE_LABELS } from '../../../constants/status'
import { formatDateTimeVi } from '../../../lib/date'
import { money } from '../dashboard/dashboard'
import { PaymentDrawer } from '../payments/PaymentDrawer'
import { PaymentStatus } from '../payments/PaymentStatus'
import { extractReadableEvidence } from '../payments/gatewayEvidence'
import { canReprocess } from '../payments/paymentList'

export function GatewayEventPayloadModal({ event, onClose, onReprocess, blocked }) {
  const evidence = extractReadableEvidence(event.verifiedPayload)
  const source = event.eventKey?.match(/^src=([^|]+)/)?.[1]
  const fields = [
    ['Mã giao dịch', event.merchantReference],
    ['Mã VNPay', event.externalReference || evidence.txNo],
    ['Nguồn', source === 'QUERYDR' ? 'QueryDR' : source],
    ['Loại sự kiện', GATEWAY_EVENT_TYPE_LABELS[event.eventType] || event.eventType],
    ['Số tiền', evidence.amountVnd != null && money(evidence.amountVnd)],
    ['Ngân hàng / Thẻ', evidence.bankInfo],
    ['Mã phản hồi', evidence.responseCode],
    ['Mã trạng thái', evidence.transactionStatus],
    ['Kết quả', evidence.gatewayOutcome],
    ['Thời gian ghi nhận', formatDateTimeVi(event.processedAt || event.receivedAt)],
    ['Trạng thái xử lý', <PaymentStatus key="status" row={event} />],
  ]

  return (
    <PaymentDrawer centered title="Bằng chứng từ VNPay" onClose={onClose} footer={
      <>
        <button className="ov-btn" onClick={onClose}>Đóng</button>
        {canReprocess(event) && (
          <button className="ov-btn ov-primary" disabled={blocked} onClick={() => {
            onClose()
            onReprocess(event)
          }}>Xử lý lại</button>
        )}
      </>
    }>
      <dl>
        {fields.map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {event.processingError && <p className="pd-warning"><AlertTriangle size={16} />{event.processingError}</p>}
    </PaymentDrawer>
  )
}

export default GatewayEventPayloadModal
