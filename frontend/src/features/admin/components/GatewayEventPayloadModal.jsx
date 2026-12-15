import { useMemo } from 'react'
import { X, AlertTriangle } from 'lucide-react'

import {
  GATEWAY_EVENT_STATUS_CONFIG,
  GATEWAY_EVENT_TYPE_LABELS,
} from '../../../constants/status'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { Button } from '../../../components/ui/Button'
import { formatDateTimeVi } from '../../../lib/date'

const VNPAY_RESPONSE_LABELS = {
  '00': 'Giao dịch thành công',
  '07': 'Giao dịch bị nghi ngờ bất thường',
  '09': 'Thẻ / tài khoản chưa đăng ký Internet Banking',
  '10': 'Xác thực thông tin thẻ không đúng quá 3 lần',
  '11': 'Đã hết hạn chờ thanh toán',
  '12': 'Thẻ / tài khoản bị khóa',
  '13': 'Nhập sai mật khẩu xác thực giao dịch (OTP)',
  '24': 'Khách hàng hủy giao dịch',
  '51': 'Tài khoản không đủ số dư',
  '65': 'Vượt quá hạn mức giao dịch trong ngày',
  '75': 'Ngân hàng thanh toán đang bảo trì',
  '79': 'Nhập sai mật khẩu thanh toán quá số lần quy định',
  '91': 'Không tìm thấy giao dịch trên cổng thanh toán',
}

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

const extractReadableEvidence = (verifiedPayload) => {
  if (!verifiedPayload) return {}
  try {
    const parsed =
      typeof verifiedPayload === 'object'
        ? verifiedPayload
        : JSON.parse(verifiedPayload)
    if (!parsed || typeof parsed !== 'object') return {}

    let amountVnd = null
    if (parsed.vnp_Amount != null && /^\d+$/.test(String(parsed.vnp_Amount))) {
      const raw = Number(parsed.vnp_Amount)
      if (raw > 0) amountVnd = Math.round(raw / 100)
    } else if (parsed.amountVnd != null && Number(parsed.amountVnd) > 0) {
      amountVnd = Number(parsed.amountVnd)
    }

    const bankInfo = [parsed.vnp_BankCode, parsed.vnp_CardType]
      .map((item) => (item ? String(item).trim() : ''))
      .filter(Boolean)
      .join(' · ')

    const rc = parsed.vnp_ResponseCode ? String(parsed.vnp_ResponseCode).trim() : ''
    const ts = parsed.vnp_TransactionStatus
      ? String(parsed.vnp_TransactionStatus).trim()
      : ''

    let gatewayOutcome = ''
    if (rc === '00' && (!ts || ts === '00')) {
      gatewayOutcome = VNPAY_RESPONSE_LABELS['00']
    } else if (rc && VNPAY_RESPONSE_LABELS[rc]) {
      gatewayOutcome = VNPAY_RESPONSE_LABELS[rc]
    } else if (ts && VNPAY_RESPONSE_LABELS[ts]) {
      gatewayOutcome = VNPAY_RESPONSE_LABELS[ts]
    } else if (rc || ts) {
      gatewayOutcome = `Giao dịch không thành công (mã ${rc || ts})`
    }

    const txNo =
      parsed.vnp_TransactionNo && String(parsed.vnp_TransactionNo).trim() !== '0'
        ? String(parsed.vnp_TransactionNo).trim()
        : ''

    return { amountVnd, bankInfo, gatewayOutcome, txNo }
  } catch {
    return {}
  }
}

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
