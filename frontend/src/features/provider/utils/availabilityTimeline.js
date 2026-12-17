import { AVAILABILITY_STATE, BOOKING_STATUS } from '../../../constants/status.js'

/**
 * Hợp nhất các khoảng thời gian chồng lấn hoặc chạm biên thành danh sách tăng dần.
 * @param {Array<{ startMs: number, endMs: number }>} intervals
 * @returns {Array<{ startMs: number, endMs: number }>}
 */
export const mergeIntervals = (intervals) => {
  const valid = intervals
    .filter(
      (item) =>
        Number.isFinite(item.startMs) &&
        Number.isFinite(item.endMs) &&
        item.endMs > item.startMs
    )
    .sort((a, b) => a.startMs - b.startMs)

  if (valid.length === 0) return []

  const merged = [{ startMs: valid[0].startMs, endMs: valid[0].endMs }]
  for (let i = 1; i < valid.length; i++) {
    const curr = valid[i]
    const last = merged[merged.length - 1]
    if (curr.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, curr.endMs)
    } else {
      merged.push({ startMs: curr.startMs, endMs: curr.endMs })
    }
  }
  return merged
}

/**
 * Cắt các khoảng bận (ca làm việc đã đặt cọc) ra khỏi một khoảng lịch rảnh gốc.
 * @param {number} baseStartMs
 * @param {number} baseEndMs
 * @param {Array<{ startMs: number, endMs: number }>} busyIntervals
 * @returns {Array<{ startMs: number, endMs: number }>}
 */
export const subtractBusyIntervals = (baseStartMs, baseEndMs, busyIntervals) => {
  if (!Number.isFinite(baseStartMs) || !Number.isFinite(baseEndMs) || baseEndMs <= baseStartMs) {
    return []
  }

  const mergedBusy = mergeIntervals(busyIntervals)
  if (mergedBusy.length === 0) {
    return [{ startMs: baseStartMs, endMs: baseEndMs }]
  }

  const freeSegments = []
  let cursor = baseStartMs

  for (const busy of mergedBusy) {
    if (busy.endMs <= cursor) continue
    if (busy.startMs >= baseEndMs) break

    if (busy.startMs > cursor) {
      freeSegments.push({
        startMs: cursor,
        endMs: Math.min(busy.startMs, baseEndMs),
      })
    }
    cursor = Math.max(cursor, busy.endMs)
    if (cursor >= baseEndMs) break
  }

  if (cursor < baseEndMs) {
    freeSegments.push({ startMs: cursor, endMs: baseEndMs })
  }

  return freeSegments
}

/**
 * Chuẩn hóa khoảng thời gian [startMs, endMs] của một booking.
 */
export const getBookingTimeRangeMs = (booking) => {
  const startMs = new Date(booking.startsAt).getTime()
  const fallbackEndMs = startMs + (booking.durationMinutes || 60) * 60000
  const rawEndMs = booking.endsAt ? new Date(booking.endsAt).getTime() : fallbackEndMs
  const endMs = Number.isFinite(rawEndMs) && rawEndMs > startMs ? rawEndMs : fallbackEndMs
  return { startMs, endMs }
}

/**
 * Tính tổng số phút giao giữa 1 danh sách khoảng thời gian (đã gộp) và 1 cửa sổ [windowStartMs, windowEndMs].
 */
export const sumMergedMinutesInWindow = (intervals, windowStartMs, windowEndMs) => {
  const clipped = intervals
    .map(({ startMs, endMs }) => ({
      startMs: Math.max(startMs, windowStartMs),
      endMs: Math.min(endMs, windowEndMs),
    }))
    .filter(({ startMs, endMs }) => endMs > startMs)

  return mergeIntervals(clipped).reduce(
    (sum, item) => sum + Math.round((item.endMs - item.startMs) / 60000),
    0
  )
}

/**
 * Tính tổng phút còn trống thực tế của một ngày:
 * lấy toàn bộ lịch rảnh (AVAILABLE) trong ngày trừ đi các ca đã đặt (CONFIRMED / IN_PROGRESS / COMPLETED).
 */
export const computeRemainingFreeMinutesForDay = (allSlots, allBookings, dayStartMs, dayEndMs) => {
  const dayBusy = allBookings
    .map(getBookingTimeRangeMs)
    .filter(({ startMs, endMs }) => Number.isFinite(startMs) && endMs > dayStartMs && startMs < dayEndMs)

  const remainingIntervals = []
  allSlots.forEach((slot) => {
    if (slot.state !== AVAILABILITY_STATE.AVAILABLE) return
    const sMs = new Date(slot.startsAt).getTime()
    const eMs = new Date(slot.endsAt).getTime()
    if (!Number.isFinite(sMs) || !Number.isFinite(eMs) || eMs <= dayStartMs || sMs >= dayEndMs) {
      return
    }
    const clippedStart = Math.max(sMs, dayStartMs)
    const clippedEnd = Math.min(eMs, dayEndMs)
    const carved = subtractBusyIntervals(clippedStart, clippedEnd, dayBusy)
    remainingIntervals.push(...carved)
  })

  return sumMergedMinutesInWindow(remainingIntervals, dayStartMs, dayEndMs)
}

/**
 * Bảng màu & nhãn trực quan theo trạng thái đơn đặt lịch trên timeline.
 */
export const BOOKING_TIMELINE_THEME = {
  [BOOKING_STATUS.CONFIRMED]: {
    label: 'Sắp đến làm',
    shortLabel: 'Đã cọc',
    blockClass:
      'bg-rose-600 hover:bg-rose-700 text-white border-rose-700/80 shadow-xs hover:shadow-md',
    accentBarClass: 'bg-rose-300/90',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
    cardAccentClass: 'from-rose-500 to-rose-600',
    isLive: false,
  },
  [BOOKING_STATUS.IN_PROGRESS]: {
    label: 'Đang thực hiện',
    shortLabel: 'Đang làm',
    blockClass:
      'bg-amber-500 hover:bg-amber-600 text-white border-amber-600/80 shadow-xs hover:shadow-md',
    accentBarClass: 'bg-amber-200',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
    cardAccentClass: 'from-amber-400 to-orange-500',
    isLive: true,
  },
  [BOOKING_STATUS.COMPLETED]: {
    label: 'Đã hoàn thành',
    shortLabel: 'Hoàn thành',
    blockClass:
      'bg-slate-600 hover:bg-slate-700 text-white border-slate-700/80 shadow-xs hover:shadow-md',
    accentBarClass: 'bg-slate-300/80',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-500',
    cardAccentClass: 'from-slate-500 to-slate-600',
    isLive: false,
  },
}

export const getBookingTimelineTheme = (status) =>
  BOOKING_TIMELINE_THEME[status] || BOOKING_TIMELINE_THEME[BOOKING_STATUS.CONFIRMED]

export const formatVndShort = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

export const formatMinutesCompactVi = (minutes) => {
  if (!minutes || minutes <= 0) return '0h'
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60
  if (hours > 0 && mins > 0) return `${hours}h${String(mins).padStart(2, '0')}p`
  if (hours > 0) return `${hours}h`
  return `${mins}p`
}
