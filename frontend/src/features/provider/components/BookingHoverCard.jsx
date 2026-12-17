import { createPortal } from 'react-dom'
import {
  Clock,
  User,
  Phone,
  MapPin,
  Wallet,
  CheckCircle2,
  MousePointerClick,
} from 'lucide-react'

import { BOOKING_STATUS } from '../../../constants/status'
import { formatTimeVi } from '../../../lib/date'
import {
  formatVndShort,
  getBookingTimeRangeMs,
  getBookingTimelineTheme,
} from '../utils/availabilityTimeline'

const CARD_WIDTH = 312
const ESTIMATED_CARD_HEIGHT = 248
const VIEWPORT_MARGIN = 14
const ANCHOR_GAP = 10

/**
 * Thẻ tóm tắt đơn đặt lịch hiển thị khi di chuột vào khối ca làm việc trên timeline.
 * Render qua Portal gắn trực tiếp vào document.body để không bao giờ bị cắt bởi overflow-x-auto / overflow-hidden.
 */
export const BookingHoverCard = ({ booking, anchorRect }) => {
  if (!booking || !anchorRect || typeof document === 'undefined') {
    return null
  }

  const theme = getBookingTimelineTheme(booking.status)
  const { startMs, endMs } = getBookingTimeRangeMs(booking)
  const durationMins = Math.max(
    1,
    booking.durationMinutes || Math.round((endMs - startMs) / 60000)
  )
  const timeRangeLabel = `${formatTimeVi(booking.startsAt)} – ${formatTimeVi(
    new Date(endMs).toISOString()
  )}`

  const addressParts = [booking.addressLine, booking.ward, booking.city].filter(
    Boolean
  )
  const fullAddress = addressParts.join(', ')

  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight

  const anchorCenterX = anchorRect.left + anchorRect.width / 2
  const clampedLeft = Math.max(
    VIEWPORT_MARGIN,
    Math.min(anchorCenterX - CARD_WIDTH / 2, viewportWidth - CARD_WIDTH - VIEWPORT_MARGIN)
  )

  const spaceAbove = anchorRect.top
  const spaceBelow = viewportHeight - anchorRect.bottom
  const placeBelow = spaceAbove < ESTIMATED_CARD_HEIGHT + ANCHOR_GAP && spaceBelow > spaceAbove

  const positionStyle = placeBelow
    ? {
        top: `${Math.min(anchorRect.bottom + ANCHOR_GAP, viewportHeight - VIEWPORT_MARGIN)}px`,
        left: `${clampedLeft}px`,
      }
    : {
        top: `${Math.max(VIEWPORT_MARGIN, anchorRect.top - ANCHOR_GAP)}px`,
        left: `${clampedLeft}px`,
        transform: 'translateY(-100%)',
      }

  return createPortal(
    <div
      role="tooltip"
      style={{
        position: 'fixed',
        width: `${CARD_WIDTH}px`,
        zIndex: 70,
        ...positionStyle,
      }}
      className="pointer-events-none select-none font-sans"
    >
      <div className="rounded-xl bg-white border border-neutral-200/90 shadow-lg overflow-hidden ring-1 ring-ink/[0.04]">
        {/* Dải màu trạng thái đầu thẻ */}
        <div className={`h-1.5 w-full bg-gradient-to-r ${theme.cardAccentClass}`} />

        <div className="p-3.5 space-y-2.5">
          {/* Hàng trên: Trạng thái & Mã đơn */}
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${theme.badgeClass}`}
            >
              {theme.isLive ? (
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
                </span>
              ) : booking.status === BOOKING_STATUS.COMPLETED ? (
                <CheckCircle2 className="w-3 h-3 shrink-0" />
              ) : (
                <span className={`w-1.5 h-1.5 rounded-full ${theme.dotClass}`} />
              )}
              <span>{theme.label}</span>
            </span>

            {booking.bookingCode && (
              <span className="text-[11px] font-mono font-semibold text-neutral-500 tracking-tight">
                {booking.bookingCode}
              </span>
            )}
          </div>

          {/* Tên dịch vụ & Khung giờ */}
          <div className="space-y-1">
            <h4 className="text-[13px] font-bold text-ink leading-snug line-clamp-2">
              {booking.serviceTitle || 'Dịch vụ đặt lịch'}
            </h4>
            <div className="flex items-center gap-1.5 text-xs text-neutral-600 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              <span className="font-semibold text-ink">{timeRangeLabel}</span>
              <span className="text-neutral-400">·</span>
              <span className="text-neutral-500">{durationMins} phút</span>
            </div>
          </div>

          {/* Thông tin khách hàng & Địa chỉ */}
          <div className="pt-2 border-t border-neutral-100 space-y-1.5 text-xs">
            {(booking.recipientName || booking.recipientPhone) && (
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-neutral-700 font-medium min-w-0">
                  <User className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  <span className="truncate">{booking.recipientName || 'Khách hàng'}</span>
                </span>
                {booking.recipientPhone && (
                  <span className="inline-flex items-center gap-1 text-neutral-500 tabular-nums shrink-0">
                    <Phone className="w-3 h-3 text-neutral-400" />
                    <span>{booking.recipientPhone}</span>
                  </span>
                )}
              </div>
            )}

            {fullAddress && (
              <div className="flex items-start gap-1.5 text-neutral-600">
                <MapPin className="w-3.5 h-3.5 text-neutral-400 shrink-0 mt-0.5" />
                <span className="line-clamp-2 leading-relaxed">{fullAddress}</span>
              </div>
            )}
          </div>

          {/* Chân thẻ: Tổng tiền & Gợi ý bấm xem chi tiết */}
          <div className="pt-2 border-t border-neutral-100 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-primary-600 shrink-0" />
              <span className="text-xs font-bold text-primary-700 tabular-nums">
                {formatVndShort(booking.totalAmountVnd)}
              </span>
            </div>

            <span className="inline-flex items-center gap-1 text-[11px] text-neutral-400 font-medium">
              <MousePointerClick className="w-3 h-3" />
              <span>Bấm để xem chi tiết</span>
            </span>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}

/**
 * Tooltip gọn nhẹ khi di chuột vào khung lịch rảnh / khóa lịch.
 */
export const SlotHoverTooltip = ({ slotInfo, anchorRect }) => {
  if (!slotInfo || !anchorRect || typeof document === 'undefined') {
    return null
  }

  const tooltipWidth = 236
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const anchorCenterX = anchorRect.left + anchorRect.width / 2
  const clampedLeft = Math.max(
    VIEWPORT_MARGIN,
    Math.min(anchorCenterX - tooltipWidth / 2, viewportWidth - tooltipWidth - VIEWPORT_MARGIN)
  )
  const placeBelow = anchorRect.top < 110

  const positionStyle = placeBelow
    ? {
        top: `${Math.min(anchorRect.bottom + 8, viewportHeight - VIEWPORT_MARGIN)}px`,
        left: `${clampedLeft}px`,
      }
    : {
        top: `${Math.max(VIEWPORT_MARGIN, anchorRect.top - 8)}px`,
        left: `${clampedLeft}px`,
        transform: 'translateY(-100%)',
      }

  return createPortal(
    <div
      role="tooltip"
      style={{
        position: 'fixed',
        width: `${tooltipWidth}px`,
        zIndex: 65,
        ...positionStyle,
      }}
      className="pointer-events-none select-none font-sans"
    >
      <div className="rounded-lg bg-ink/95 text-white px-3 py-2 shadow-lg space-y-0.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-white/95">
            {slotInfo.isAvailable
              ? slotInfo.isCarved
                ? 'Khung rảnh còn trống'
                : 'Lịch rảnh (Mở nhận việc)'
              : 'Khóa lịch'}
          </span>
          <span className="text-[11px] font-bold text-emerald-300 tabular-nums shrink-0">
            {slotInfo.durationLabel}
          </span>
        </div>
        <p className="text-xs font-bold tabular-nums text-white">
          {slotInfo.segmentTimeLabel}
        </p>
        {slotInfo.isCarved && (
          <p className="text-[10px] text-white/70 tabular-nums">
            Ca gốc: {slotInfo.parentTimeLabel}
          </p>
        )}
        <p className="text-[10px] text-white/60 pt-0.5">
          Bấm để chỉnh sửa hoặc xóa khung lịch
        </p>
      </div>
    </div>,
    document.body
  )
}
