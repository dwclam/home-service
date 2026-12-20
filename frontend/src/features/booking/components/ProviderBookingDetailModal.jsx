import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  X,
  Calendar,
  Clock,
  MapPin,
  Phone,
  User,
  Wallet,
  FileText,
  Check,
  XCircle,
  Play,
  CheckCircle2,
  Ban,
  History,
  Loader2,
  AlertCircle,
  Timer,
} from 'lucide-react'

import { getProviderBookingDetail } from '../api'
import {
  BOOKING_STATUS,
  BOOKING_STATUS_CONFIG,
  SETTLEMENT_STATUS_CONFIG,
  ACTOR_TYPE_LABELS,
  TERMINATION_REASON_LABELS,
} from '../../../constants/status'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { Button } from '../../../components/ui/Button'
import { formatDateTimeVi } from '../../../lib/date'

const HISTORY_STATUS_LABELS = {
  FINALIZE_SETTLEMENT: 'Đã chốt đối soát',
  REOPEN_SETTLEMENT: 'Thu hồi về chờ đối soát',
  HOLD_SETTLEMENT: 'Tạm giữ đối soát',
  RELEASE_SETTLEMENT: 'Mở lại đối soát',
}

const getHistoryLabel = (code) =>
  BOOKING_STATUS_CONFIG[code]?.label ||
  SETTLEMENT_STATUS_CONFIG[code]?.label ||
  HISTORY_STATUS_LABELS[code] ||
  'Cập nhật trạng thái'

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

const formatCountdownText = (targetIso, nowMs, activeSuffix, expiredLabel) => {
  if (!targetIso || !nowMs) return null
  const dueMs = new Date(targetIso).getTime()
  if (Number.isNaN(dueMs)) return null
  const diffSec = Math.floor((dueMs - nowMs) / 1000)
  if (diffSec <= 0) {
    return { expired: true, urgent: true, text: expiredLabel }
  }
  const mins = Math.floor(diffSec / 60)
  const secs = diffSec % 60
  return {
    expired: false,
    urgent: diffSec <= 180,
    text: `Còn ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} ${activeSuffix}`,
  }
}

export const ProviderBookingDetailModal = ({
  isOpen,
  booking,
  nowMs,
  onClose,
  onAccept,
  onOpenReject,
  onOpenCancel,
  onOpenStart,
  onOpenComplete,
}) => {
  const [detailState, setDetailState] = useState({
    bookingId: null,
    version: null,
    data: null,
    error: '',
  })

  const bookingId = booking?.id ?? null
  const bookingVersion = booking?.version ?? null

  useEffect(() => {
    if (!isOpen || !bookingId) return

    let isMounted = true

    getProviderBookingDetail(bookingId)
      .then((res) => {
        if (isMounted) {
          setDetailState({
            bookingId,
            version: bookingVersion,
            data: res?.data || null,
            error: '',
          })
        }
      })
      .catch((error) => {
        if (isMounted) {
          setDetailState({
            bookingId,
            version: bookingVersion,
            data: null,
            error:
              error?.response?.data?.message ||
              'Không thể tải đầy đủ chi tiết đơn hàng.',
          })
        }
      })

    return () => {
      isMounted = false
    }
  }, [isOpen, bookingId, bookingVersion])

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen || !booking) return null

  const isCurrentDetailLoaded =
    detailState.bookingId === bookingId &&
    detailState.version === bookingVersion
  const isLoadingDetail = !isCurrentDetailLoaded
  const detail = isCurrentDetailLoaded ? detailState.data : null
  const detailError = isCurrentDetailLoaded ? detailState.error : ''

  const current = detail ? { ...booking, ...detail } : booking

  const isExpiredRequest =
    current.status === BOOKING_STATUS.PENDING_PROVIDER &&
    current.requestExpiresAt &&
    new Date(current.requestExpiresAt).getTime() <= nowMs

  const depositCountdown =
    current.status === BOOKING_STATUS.PENDING_DEPOSIT
      ? formatCountdownText(
          current.depositDueAt,
          nowMs,
          'để khách hoàn tất đặt cọc',
          'Đã hết thời hạn đặt cọc'
        )
      : null

  const isTooEarlyToStart =
    current.status === BOOKING_STATUS.CONFIRMED &&
    current.startsAt &&
    nowMs < new Date(current.startsAt).getTime()

  const canProviderCancel =
    current.status === BOOKING_STATUS.PENDING_DEPOSIT ||
    current.status === BOOKING_STATUS.CONFIRMED

  const addressParts = [current.addressLine, current.ward, current.city].filter(Boolean)

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-xs font-sans overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="provider-booking-detail-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      <div className="nestify-modal-pop bg-white border border-[#dce7f5] rounded-[8px] shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden overscroll-contain">
        <div className="px-6 py-4 border-b border-[#edf3fc] flex items-center justify-between shrink-0">
          <h3
            id="provider-booking-detail-title"
            className="text-[17px] font-semibold text-ink tabular-nums"
          >
            Chi tiết đơn {current.bookingCode}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-[6px] flex items-center justify-center text-neutral-500 hover:bg-neutral-100 hover:text-ink cursor-pointer transition-colors"
            aria-label="Đóng chi tiết đơn"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 divide-y divide-[#edf3fc] overflow-y-auto text-sm">
          {isLoadingDetail && (
            <div className="pb-4 flex items-center gap-2 text-xs text-neutral-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-primary-600" />
              <span>Đang tải đầy đủ thông tin đơn hàng...</span>
            </div>
          )}

          {detailError && (
            <div className="pb-4">
              <div className="p-3 rounded-[6px] bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>{detailError}</span>
              </div>
            </div>
          )}

          <div className="pb-5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-neutral-500">
                Gói dịch vụ
              </span>
              <StatusBadge status={current.status} />
            </div>
            <p className="text-base font-bold text-ink">{current.serviceTitle}</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-neutral-600 pt-1 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-neutral-400" />
                <span className="text-neutral-500">Bắt đầu:</span>
                <strong className="text-ink">{formatDateTimeVi(current.startsAt)}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-neutral-400" />
                <span className="text-neutral-500">Kết thúc:</span>
                <strong className="text-ink">{formatDateTimeVi(current.endsAt)}</strong>
              </span>
            </div>

            {depositCountdown && (
              <div
                className={`mt-2.5 px-3 py-2 rounded-[6px] border text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums ${
                  depositCountdown.expired || depositCountdown.urgent
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Timer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{depositCountdown.text}</span>
                </span>
                {current.depositDueAt && (
                  <span className="text-[11px] opacity-85">
                    Hạn đặt cọc: {formatDateTimeVi(current.depositDueAt)}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="py-5 grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-neutral-500 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-neutral-400" />
                <span>Khách hàng & Địa chỉ</span>
              </p>
              <p className="font-semibold text-ink">
                {current.recipientName || current.customerName || '—'}
              </p>
              {current.recipientPhone && (
                <p className="text-xs text-neutral-600 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-neutral-400" />
                  <span className="tabular-nums">{current.recipientPhone}</span>
                </p>
              )}
              {addressParts.length > 0 && (
                <p className="text-xs text-neutral-600 flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-neutral-400 shrink-0 mt-0.5" />
                  <span>{addressParts.join(', ')}</span>
                </p>
              )}
              {current.addressInstructions && (
                <p className="text-xs text-neutral-500">
                  Chỉ dẫn: {current.addressInstructions}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-neutral-500 flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-neutral-400" />
                <span>Giá trị đơn hàng</span>
              </p>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-neutral-500">Tổng giá trị đơn</span>
                  <span className="font-semibold text-ink tabular-nums">
                    {formatVnd(current.totalAmountVnd)}
                  </span>
                </div>
                {current.depositAmountVnd != null && (
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Tiền cọc</span>
                    <span className="font-semibold text-primary-700 tabular-nums">
                      {formatVnd(current.depositAmountVnd)}
                    </span>
                  </div>
                )}
                {current.balanceAmountVnd != null && (
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Phần còn lại</span>
                    <span className="font-medium text-neutral-700 tabular-nums">
                      {formatVnd(current.balanceAmountVnd)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {current.customerNote && (
            <div className="py-4 space-y-1">
              <p className="text-xs font-semibold text-neutral-500 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-neutral-400" />
                <span>Ghi chú từ khách hàng</span>
              </p>
              <p className="text-xs text-neutral-700 leading-relaxed">
                {current.customerNote}
              </p>
            </div>
          )}

          {current.terminationReason && (
            <div className="py-4 space-y-1">
              <p className="text-xs font-semibold text-red-700">
                Lý do kết thúc đơn
                {current.terminationReasonCode &&
                  ` · ${TERMINATION_REASON_LABELS[current.terminationReasonCode] || ''}`}
              </p>
              <p className="text-xs text-red-600">{current.terminationReason}</p>
            </div>
          )}

          {Array.isArray(current.history) && current.history.length > 0 && (
            <div className="pt-5 space-y-2.5">
              <p className="text-xs font-semibold text-neutral-500 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-neutral-400" />
                <span>Lịch sử trạng thái</span>
              </p>
              <div className="divide-y divide-[#edf3fc]">
                {current.history.map((item, idx) => (
                  <div
                    key={`${item.createdAt}-${idx}`}
                    className="py-2.5 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                  >
                    <div className="space-y-0.5">
                      <p className="font-medium text-ink">
                        {item.fromStatus
                          ? `${getHistoryLabel(item.fromStatus)} → `
                          : ''}
                        {getHistoryLabel(item.toStatus)}
                      </p>
                      {item.note && (
                        <p className="text-neutral-500">{item.note}</p>
                      )}
                    </div>
                    <div className="text-neutral-400 shrink-0 sm:text-right">
                      <p>{ACTOR_TYPE_LABELS[item.actorType] || 'Hệ thống'}</p>
                      <p className="tabular-nums">{formatDateTimeVi(item.createdAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#edf3fc] bg-[#fafcff] flex flex-wrap items-center justify-end gap-2 shrink-0">
          {current.status === BOOKING_STATUS.PENDING_PROVIDER && (
            <>
              <Button
                type="button"
                variant="danger"
                size="sm"
                leftIcon={<XCircle className="w-4 h-4" />}
                disabled={Boolean(isExpiredRequest)}
                onClick={() => {
                  onClose()
                  onOpenReject?.(current)
                }}
              >
                Từ chối
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Check className="w-4 h-4" />}
                disabled={Boolean(isExpiredRequest)}
                onClick={() => {
                  onClose()
                  onAccept?.(current)
                }}
              >
                Chấp nhận đơn
              </Button>
            </>
          )}

          {canProviderCancel && (
            <Button
              type="button"
              variant="danger"
              size="sm"
              leftIcon={<Ban className="w-4 h-4" />}
              onClick={() => {
                onClose()
                onOpenCancel?.(current)
              }}
            >
              Hủy đơn
            </Button>
          )}

          {current.status === BOOKING_STATUS.CONFIRMED && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<Play className="w-4 h-4" />}
              disabled={Boolean(isTooEarlyToStart)}
              onClick={() => {
                onClose()
                onOpenStart?.(current)
              }}
            >
              Bắt đầu dịch vụ
            </Button>
          )}

          {current.status === BOOKING_STATUS.IN_PROGRESS && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<CheckCircle2 className="w-4 h-4" />}
              onClick={() => {
                onClose()
                onOpenComplete?.(current)
              }}
            >
              Hoàn thành dịch vụ
            </Button>
          )}

          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default ProviderBookingDetailModal
