import { useMemo } from 'react'
import { X, AlertTriangle } from 'lucide-react'

import {
  GATEWAY_EVENT_STATUS_CONFIG,
  GATEWAY_EVENT_TYPE_LABELS,
} from '../../../constants/status'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { Button } from '../../../components/ui/Button'
import { formatDateTimeVi } from '../../../lib/date'
import { extractReadableEvidence } from '../payments/gatewayEvidence'

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

export const GatewayEventPayloadModal = ({ event, onClose }) => {
  const evidence = useMemo(
    () => extractReadableEvidence(event?.verifiedPayload),
    [event?.verifiedPayload]
  )

  if (!event) return null

  const externalRef = event.externalReference || evidence.txNo || ''
  const eventTypeLabel =
    GATEWAY_EVENT_TYPE_LABELS[event.eventType] || 'Giao dịch'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gateway-event-payload-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between gap-3">
          <h3
            id="gateway-event-payload-title"
            className="text-base font-semibold text-ink"
          >
            Dữ liệu sự kiện từ cổng thanh toán
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 cursor-pointer"
            aria-label="Đóng hộp thoại"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm">
          {event.processingError && (
            <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{event.processingError}</span>
            </div>
          )}

          <dl className="divide-y divide-neutral-100">
            <div className="py-2.5 first:pt-0 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Phân loại & Trạng thái</dt>
              <dd className="flex items-center gap-2">
                <span className="text-xs font-medium text-neutral-600">
                  {eventTypeLabel}
                </span>
                <span className="text-neutral-300">·</span>
                <StatusBadge
                  status={event.processingStatus}
                  configMap={GATEWAY_EVENT_STATUS_CONFIG}
                />
              </dd>
            </div>

            {evidence.gatewayOutcome && (
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-neutral-500">Kết quả cổng báo</dt>
                <dd className="font-medium text-ink text-right">
                  {evidence.gatewayOutcome}
                </dd>
              </div>
            )}

            {evidence.amountVnd != null && (
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-neutral-500">Số tiền ghi nhận</dt>
                <dd className="font-semibold text-emerald-700 tabular-nums">
                  {formatVnd(evidence.amountVnd)}
                </dd>
              </div>
            )}

            {evidence.bankInfo && (
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-neutral-500">Ngân hàng / Thẻ</dt>
                <dd className="font-medium text-ink">{evidence.bankInfo}</dd>
              </div>
            )}

            {event.merchantReference && (
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-neutral-500 shrink-0">Mã tham chiếu</dt>
                <dd className="font-mono text-xs font-medium text-ink text-right break-all">
                  {event.merchantReference}
                </dd>
              </div>
            )}

            {externalRef && (
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-neutral-500 shrink-0">Mã giao dịch cổng</dt>
                <dd className="font-mono text-xs font-medium text-ink text-right break-all">
                  {externalRef}
                </dd>
              </div>
            )}

            <div className="py-2.5 last:pb-0 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Thời gian ghi nhận</dt>
              <dd className="text-ink tabular-nums">
                {formatDateTimeVi(event.processedAt || event.receivedAt)}
              </dd>
            </div>
          </dl>
        </div>

        <div className="px-5 py-3.5 border-t border-neutral-200 bg-neutral-50 flex justify-end">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </div>
    </div>
  )
}

export default GatewayEventPayloadModal
