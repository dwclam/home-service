import { useMemo } from 'react'
import { X, Copy, Check } from 'lucide-react'
import { useState } from 'react'
import toast from 'react-hot-toast'

import {
  GATEWAY_EVENT_STATUS_CONFIG,
  GATEWAY_EVENT_TYPE_LABELS,
} from '../../../constants/status'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { Button } from '../../../components/ui/Button'
import { formatDateTimeVi } from '../../../lib/date'

/**
 * Hộp thoại xem dữ liệu bằng chứng đã xác minh (verifiedPayload) từ cổng thanh toán.
 * Luôn render bằng văn bản thuần (<pre>), không chèn HTML.
 */
export const GatewayEventPayloadModal = ({ event, onClose }) => {
  const [copied, setCopied] = useState(false)

  const formattedPayload = useMemo(() => {
    if (!event?.verifiedPayload) return ''
    try {
      const parsed = JSON.parse(event.verifiedPayload)
      return JSON.stringify(parsed, null, 2)
    } catch {
      return String(event.verifiedPayload)
    }
  }, [event])

  if (!event) return null

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedPayload || '')
      setCopied(true)
      toast.success('Đã sao chép dữ liệu bằng chứng.')
      setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('Không thể sao chép dữ liệu.')
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gateway-event-payload-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-4">
          <h3
            id="gateway-event-payload-title"
            className="text-[17px] font-semibold text-ink"
          >
            Dữ liệu sự kiện từ cổng thanh toán
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 cursor-pointer"
            aria-label="Đóng hộp thoại"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-neutral-50 border border-neutral-200 rounded-md p-4">
            <div>
              <dt className="text-xs text-neutral-500">Loại sự kiện</dt>
              <dd className="font-medium text-ink mt-0.5">
                {GATEWAY_EVENT_TYPE_LABELS[event.eventType] || event.eventType || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500">Trạng thái xử lý</dt>
              <dd className="mt-1">
                <StatusBadge
                  status={event.processingStatus}
                  configMap={GATEWAY_EVENT_STATUS_CONFIG}
                />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500">Mã tham chiếu hệ thống</dt>
              <dd className="font-mono text-xs font-medium text-ink mt-0.5 break-all">
                {event.merchantReference || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500">Mã giao dịch phía cổng</dt>
              <dd className="font-mono text-xs font-medium text-ink mt-0.5 break-all">
                {event.externalReference || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500">Thời điểm nhận</dt>
              <dd className="font-medium text-ink tabular-nums mt-0.5">
                {formatDateTimeVi(event.receivedAt)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500">Thời điểm xử lý</dt>
              <dd className="font-medium text-ink tabular-nums mt-0.5">
                {formatDateTimeVi(event.processedAt)}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-neutral-500">Khóa sự kiện</dt>
              <dd className="font-mono text-xs text-neutral-700 mt-0.5 break-all">
                {event.eventKey || '—'}
              </dd>
            </div>
            {event.processingError && (
              <div className="sm:col-span-2 pt-2 border-t border-neutral-200">
                <dt className="text-xs text-neutral-500">Ghi chú xử lý</dt>
                <dd className="text-sm text-amber-800 font-medium mt-0.5">
                  {event.processingError}
                </dd>
              </div>
            )}
          </dl>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-neutral-700 uppercase tracking-wider">
                Nội dung bằng chứng đã lọc
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={
                  copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )
                }
                onClick={handleCopy}
              >
                {copied ? 'Đã sao chép' : 'Sao chép'}
              </Button>
            </div>

            <pre className="p-4 rounded-md bg-neutral-50 border border-neutral-200 text-xs font-mono text-ink overflow-x-auto whitespace-pre-wrap break-all leading-relaxed">
              {formattedPayload || 'Không có dữ liệu.'}
            </pre>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-neutral-200 flex justify-end">
          <Button type="button" variant="secondary" size="md" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </div>
    </div>
  )
}

export default GatewayEventPayloadModal
