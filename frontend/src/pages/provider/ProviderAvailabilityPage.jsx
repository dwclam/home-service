import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Plus,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Trash2,
  AlertTriangle,
  AlertCircle,
  ArrowRight,
  Lock,
  Clock,
  CheckCircle2,
  Briefcase,
  CalendarCheck2,
  Wallet,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getMyAvailabilityList,
  createAvailabilitySlot,
  createBatchAvailabilitySlots,
  updateAvailabilitySlot,
  deleteAvailabilitySlot,
} from '../../features/provider/api'
import {
  getMyProviderBookings,
  cancelProviderBooking,
  startProviderService,
  completeProviderService,
} from '../../features/booking/api'
import {
  AVAILABILITY_STATE,
  BOOKING_STATUS,
} from '../../constants/status'
import { Button } from '../../components/ui/Button'
import { AvailabilityFormModal } from '../../features/provider/components/AvailabilityFormModal'
import { BookingHoverCard } from '../../features/provider/components/BookingHoverCard'
import { ProviderBookingDetailModal } from '../../features/booking/components/ProviderBookingDetailModal'
import { ProviderCancelBookingModal } from '../../features/booking/components/ProviderCancelBookingModal'
import { ServiceActionModal } from '../../features/booking/components/ServiceActionModal'
import { notifyNavBadgesRefresh } from '../../features/notifications/useNavBadges'
import { formatTimeVi, toLocalDateInputValue } from '../../lib/date'
import {
  computeRemainingFreeMinutesForDay,
  formatMinutesCompactVi,
  formatVndShort,
  getBookingTimeRangeMs,
  getBookingTimelineTheme,
  subtractBusyIntervals,
} from '../../features/provider/utils/availabilityTimeline'

const DAYS_IN_MATRIX = 7
const DEFAULT_START_HOUR = 6
const DEFAULT_END_HOUR = 22

const WEEKDAY_NAMES_VI = [
  'Chủ nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
]

const BOOKED_FILTER_KEY = 'BOOKED'
const AUTO_SYNC_INTERVAL_MS = 20000

const STATE_FILTERS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: AVAILABILITY_STATE.AVAILABLE, label: 'Lịch rảnh' },
  { key: AVAILABILITY_STATE.BLOCKED, label: 'Khóa lịch' },
  { key: BOOKED_FILTER_KEY, label: 'Lịch đến làm' },
]

/**
 * Chỉ hiển thị trên Lịch làm việc khi khách đã thanh toán cọc (CONFIRMED)
 * và giữ trong suốt quá trình thực hiện / hoàn thành (IN_PROGRESS, COMPLETED).
 * Khi khách hoặc NCC hủy đơn (CANCELLED), khung giờ lập tức xanh/rảnh trở lại.
 */
const SCHEDULED_MATRIX_BOOKING_STATUSES = new Set([
  BOOKING_STATUS.CONFIRMED,
  BOOKING_STATUS.IN_PROGRESS,
  BOOKING_STATUS.COMPLETED,
])

const BLOCKED_STRIPE_STYLE = {
  backgroundImage:
    'repeating-linear-gradient(-45deg, rgba(100,116,139,0.11) 0px, rgba(100,116,139,0.11) 5px, transparent 5px, transparent 10px)',
}

const getStartOfLocalDay = (baseDate = new Date(), addDays = 0) =>
  new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + addDays,
    0,
    0,
    0,
    0
  )

const formatDayMonthVi = (date) => {
  const dd = String(date.getDate()).padStart(2, '0')
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}`
}

const formatFullDateVi = (date) =>
  `${formatDayMonthVi(date)}/${date.getFullYear()}`

const fetchProviderBookingsForWindow = async (fromIso, toIso) => {
  try {
    return await getMyProviderBookings({
      from: fromIso,
      to: toIso,
      page: 0,
      size: 200,
    })
  } catch (err) {
    if (err?.response?.status === 400) {
      return await getMyProviderBookings({ page: 0, size: 50 }).catch(() => ({
        items: [],
      }))
    }
    return { items: [] }
  }
}

export const ProviderAvailabilityPage = () => {
  const [dayOffset, setDayOffset] = useState(0)
  const [allSlots, setAllSlots] = useState([])
  const [bookings, setBookings] = useState([])
  const [stateFilter, setStateFilter] = useState('ALL')
  const [reloadTick, setReloadTick] = useState(0)
  const [silentSyncTick, setSilentSyncTick] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [isBatchCreating, setIsBatchCreating] = useState(false)
  const [error, setError] = useState('')
  const [conflictAlert, setConflictAlert] = useState('')
  const [nowMs, setNowMs] = useState(() => Date.now())

  const [modalOpen, setModalOpen] = useState(false)
  const [editingSlot, setEditingSlot] = useState(null)
  const [presetDraft, setPresetDraft] = useState(null)

  const [detailBooking, setDetailBooking] = useState(null)
  const [cancellingBooking, setCancellingBooking] = useState(null)
  const [serviceActionTarget, setServiceActionTarget] = useState(null)

  // State cho thẻ hover tóm tắt đơn đặt lịch (render qua Portal)
  const [hoveredBookingState, setHoveredBookingState] = useState(null)

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60000)
    return () => clearInterval(timer)
  }, [])

  // Tự ẩn thẻ hover khi cuộn trang / cuộn ngang bảng timeline hoặc đổi kích thước cửa sổ
  useEffect(() => {
    if (!hoveredBookingState) return
    const dismissHover = () => setHoveredBookingState(null)
    window.addEventListener('scroll', dismissHover, true)
    window.addEventListener('resize', dismissHover)
    return () => {
      window.removeEventListener('scroll', dismissHover, true)
      window.removeEventListener('resize', dismissHover)
    }
  }, [hoveredBookingState])

  const todayIso = useMemo(() => toLocalDateInputValue(new Date(nowMs)), [nowMs])

  const matrixDays = useMemo(() => {
    const base = new Date()
    return Array.from({ length: DAYS_IN_MATRIX }, (_, idx) => {
      const startDate = getStartOfLocalDay(base, dayOffset + idx)
      const endDate = getStartOfLocalDay(base, dayOffset + idx + 1)
      const iso = toLocalDateInputValue(startDate)
      return {
        iso,
        dateObj: startDate,
        dayNumber: String(startDate.getDate()).padStart(2, '0'),
        monthLabel: `Th${startDate.getMonth() + 1}`,
        startMs: startDate.getTime(),
        endMs: endDate.getTime(),
        weekdayLabel: WEEKDAY_NAMES_VI[startDate.getDay()],
        dayMonthLabel: formatDayMonthVi(startDate),
        isToday: iso === todayIso,
      }
    })
  }, [dayOffset, todayIso])

  const windowFromIso = useMemo(
    () => new Date(matrixDays[0].startMs).toISOString(),
    [matrixDays]
  )
  const windowToIso = useMemo(
    () => new Date(matrixDays[matrixDays.length - 1].endMs).toISOString(),
    [matrixDays]
  )

  const triggerSilentSync = useCallback(() => {
    setSilentSyncTick((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const pollTimer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        triggerSilentSync()
      }
    }, AUTO_SYNC_INTERVAL_MS)

    const handleVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        setNowMs(Date.now())
        triggerSilentSync()
      }
    }

    window.addEventListener('focus', handleVisibilityOrFocus)
    document.addEventListener('visibilitychange', handleVisibilityOrFocus)

    return () => {
      clearInterval(pollTimer)
      window.removeEventListener('focus', handleVisibilityOrFocus)
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus)
    }
  }, [triggerSilentSync])

  useEffect(() => {
    let isMounted = true

    const fetchMatrixData = async () => {
      try {
        const [availRes, bookingsRes] = await Promise.all([
          getMyAvailabilityList({
            from: windowFromIso,
            to: windowToIso,
            state: 'ALL',
          }),
          fetchProviderBookingsForWindow(windowFromIso, windowToIso),
        ])
        if (!isMounted) return
        setAllSlots(availRes.items || [])
        setBookings(
          (bookingsRes.items || []).filter((b) =>
            SCHEDULED_MATRIX_BOOKING_STATUSES.has(b.status)
          )
        )
        setError('')
      } catch (err) {
        if (!isMounted) return
        setError(
          err?.response?.data?.message ||
            err?.message ||
            'Không thể tải dữ liệu lịch làm việc.'
        )
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    fetchMatrixData()
    return () => {
      isMounted = false
    }
  }, [windowFromIso, windowToIso, reloadTick, silentSyncTick])

  const slots = useMemo(() => {
    if (stateFilter === BOOKED_FILTER_KEY) {
      return []
    }
    if (
      stateFilter === AVAILABILITY_STATE.AVAILABLE ||
      stateFilter === AVAILABILITY_STATE.BLOCKED
    ) {
      return allSlots.filter((s) => s.state === stateFilter)
    }
    return allSlots
  }, [allSlots, stateFilter])

  const visibleBookings = useMemo(() => {
    if (
      stateFilter === AVAILABILITY_STATE.BLOCKED ||
      stateFilter === AVAILABILITY_STATE.AVAILABLE
    ) {
      return []
    }
    return bookings
  }, [bookings, stateFilter])

  const triggerReload = () => {
    setIsLoading(true)
    setError('')
    setReloadTick((prev) => prev + 1)
  }

  const handleShiftWeek = (deltaDays) => {
    setHoveredBookingState(null)
    setIsLoading(true)
    setError('')
    setDayOffset((prev) => prev + deltaDays)
  }

  const handleGoToday = () => {
    if (dayOffset === 0) return
    setHoveredBookingState(null)
    setIsLoading(true)
    setError('')
    setDayOffset(0)
  }

  const handleStateTabChange = (nextState) => {
    setHoveredBookingState(null)
    setStateFilter(nextState)
  }

  const handleBookingActionError = (err, defaultMsg) => {
    const apiErr = err?.response?.data
    const code = apiErr?.code || err?.code
    const status = err?.response?.status || err?.status
    if (code === 'DATA_CONFLICT' || status === 409) {
      toast.error(
        apiErr?.message ||
          'Đơn hàng đã thay đổi trạng thái. Đang tải lại lịch làm việc...'
      )
      triggerReload()
      notifyNavBadgesRefresh()
      return
    }
    toast.error(apiErr?.message || err?.message || defaultMsg)
  }

  const handleConfirmProviderCancelBooking = async (
    bookingId,
    { reason, version }
  ) => {
    try {
      const res = await cancelProviderBooking(bookingId, { reason, version })
      setCancellingBooking(null)
      toast.success(
        res.message || 'Đã hủy đơn và giải phóng lại khung giờ rảnh trên lịch.'
      )
      triggerReload()
      notifyNavBadgesRefresh()
    } catch (err) {
      handleBookingActionError(err, 'Không thể hủy đơn đặt lịch.')
    }
  }

  const handleConfirmProviderServiceAction = async (
    bookingId,
    mode,
    { note, version }
  ) => {
    try {
      const res =
        mode === 'START'
          ? await startProviderService(bookingId, { note, version })
          : await completeProviderService(bookingId, { note, version })
      setServiceActionTarget(null)
      toast.success(
        res.message ||
          (mode === 'START'
            ? 'Đã bắt đầu thực hiện dịch vụ.'
            : 'Đã hoàn thành dịch vụ.')
      )
      triggerReload()
      notifyNavBadgesRefresh()
    } catch (err) {
      handleBookingActionError(
        err,
        mode === 'START'
          ? 'Không thể bắt đầu dịch vụ.'
          : 'Không thể hoàn thành dịch vụ.'
      )
    }
  }

  const handleOpenCreate = (draft = null) => {
    setHoveredBookingState(null)
    setConflictAlert('')
    setEditingSlot(null)
    setPresetDraft(draft)
    setModalOpen(true)
  }

  const handleOpenEdit = (slot) => {
    setHoveredBookingState(null)
    setConflictAlert('')
    setPresetDraft(null)
    setEditingSlot(slot)
    setModalOpen(true)
  }

  const handleCellQuickCreate = (day, hour) => {
    const cellEndMs = day.startMs + (hour + 1) * 3600 * 1000
    if (cellEndMs <= nowMs) return

    let startHour = hour
    if (day.isToday) {
      const currentHour = new Date(nowMs).getHours() + 1
      startHour = Math.max(hour, Math.min(22, currentHour))
    }
    const endHour = Math.min(23, Math.max(startHour + 1, startHour + 3))
    handleOpenCreate({
      date: day.iso,
      startTime: `${String(startHour).padStart(2, '0')}:00`,
      endTime: `${String(endHour).padStart(2, '0')}:00`,
      state:
        stateFilter === AVAILABILITY_STATE.BLOCKED
          ? AVAILABILITY_STATE.BLOCKED
          : AVAILABILITY_STATE.AVAILABLE,
    })
  }

  const handleSaveSlot = async (payload) => {
    try {
      setConflictAlert('')
      if (editingSlot?.id) {
        await updateAvailabilitySlot(editingSlot.id, payload)
        toast.success('Đã cập nhật khung lịch.')
      } else {
        await createAvailabilitySlot(payload)
        toast.success('Đã thêm khung lịch mới.')
      }
      setModalOpen(false)
      setEditingSlot(null)
      setPresetDraft(null)

      const savedDate = new Date(payload.startsAt)
      if (!Number.isNaN(savedDate.getTime())) {
        const todayStart = getStartOfLocalDay(new Date(), 0)
        const slotDayStart = getStartOfLocalDay(savedDate, 0)
        const diffDays = Math.round(
          (slotDayStart.getTime() - todayStart.getTime()) / (24 * 3600 * 1000)
        )
        if (diffDays < dayOffset || diffDays >= dayOffset + DAYS_IN_MATRIX) {
          setDayOffset(Math.floor(diffDays / DAYS_IN_MATRIX) * DAYS_IN_MATRIX)
        }
      }

      triggerReload()
    } catch (err) {
      const code = err?.response?.data?.code || err?.code
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Không thể lưu khung lịch.'

      if (code === 'DATA_CONFLICT' || err?.response?.status === 409) {
        setConflictAlert(msg)
      }
      toast.error(msg)
    }
  }

  const handleDeleteSlot = async (slot, event) => {
    if (event) {
      event.stopPropagation()
    }
    try {
      setConflictAlert('')
      await deleteAvailabilitySlot(slot.id)
      toast.success('Đã xóa khung lịch.')
      setModalOpen(false)
      setEditingSlot(null)
      triggerReload()
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Không thể xóa khung lịch đang có đơn đặt.'
      setConflictAlert(msg)
      toast.error(msg)
    }
  }

  const handleQuickBatchNext3Days = async () => {
    setIsBatchCreating(true)
    setConflictAlert('')
    try {
      const batchSlots = []
      for (let d = 1; d <= 3; d++) {
        const base = new Date(Date.now() + d * 24 * 3600 * 1000)
        const morningStart = new Date(
          base.getFullYear(),
          base.getMonth(),
          base.getDate(),
          8,
          0,
          0,
          0
        )
        const morningEnd = new Date(
          base.getFullYear(),
          base.getMonth(),
          base.getDate(),
          12,
          0,
          0,
          0
        )
        const afternoonStart = new Date(
          base.getFullYear(),
          base.getMonth(),
          base.getDate(),
          13,
          0,
          0,
          0
        )
        const afternoonEnd = new Date(
          base.getFullYear(),
          base.getMonth(),
          base.getDate(),
          17,
          0,
          0,
          0
        )

        batchSlots.push({
          startsAt: morningStart.toISOString(),
          endsAt: morningEnd.toISOString(),
          state: AVAILABILITY_STATE.AVAILABLE,
        })
        batchSlots.push({
          startsAt: afternoonStart.toISOString(),
          endsAt: afternoonEnd.toISOString(),
          state: AVAILABILITY_STATE.AVAILABLE,
        })
      }

      await createBatchAvailabilitySlots(batchSlots)
      toast.success('Đã mở lịch cho 3 ngày tới.')
      triggerReload()
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Không thể mở lịch nhanh.'
      setConflictAlert(msg)
      toast.error(msg)
    } finally {
      setIsBatchCreating(false)
    }
  }

  // Tự động mở rộng trục giờ nếu có ca làm việc hoặc đơn đặt ngoài khung 06:00 - 22:00
  const { startHour, endHour, hours } = useMemo(() => {
    let minH = DEFAULT_START_HOUR
    let maxH = DEFAULT_END_HOUR

    const windowStart = matrixDays[0].startMs
    const windowEnd = matrixDays[matrixDays.length - 1].endMs

    const expandForRange = (startsAtIso, endsAtIso) => {
      const sMs = new Date(startsAtIso).getTime()
      const eMs = new Date(endsAtIso).getTime()
      if (Number.isNaN(sMs) || Number.isNaN(eMs)) return
      if (eMs <= windowStart || sMs >= windowEnd) return

      const sDate = new Date(sMs)
      const eDate = new Date(eMs)
      minH = Math.min(minH, sDate.getHours())
      const endHourCeil =
        eDate.getMinutes() > 0 ? eDate.getHours() + 1 : eDate.getHours()
      if (endHourCeil > 0) {
        maxH = Math.max(maxH, Math.min(24, endHourCeil))
      }
    }

    allSlots.forEach((slot) => expandForRange(slot.startsAt, slot.endsAt))
    bookings.forEach((b) => {
      const { startMs, endMs } = getBookingTimeRangeMs(b)
      if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
        expandForRange(new Date(startMs).toISOString(), new Date(endMs).toISOString())
      }
    })

    const hourList = Array.from(
      { length: Math.max(1, maxH - minH) },
      (_, i) => minH + i
    )

    return {
      startHour: minH,
      endHour: maxH,
      hours: hourList,
    }
  }, [allSlots, bookings, matrixDays])

  const totalMatrixMinutes = (endHour - startHour) * 60

  // Xây dựng dữ liệu từng dòng ngày: cắt trực quan khoảng đã có đơn ra khỏi lịch rảnh AVAILABLE
  const rowsData = useMemo(() => {
    return matrixDays.map((day) => {
      const axisStartMs = day.startMs + startHour * 3600 * 1000
      const axisEndMs = day.startMs + endHour * 3600 * 1000

      // Tất cả khoảng đã bận (đơn đã đặt cọc / đang làm / đã xong) giao với ngày này
      const dayAllBusyIntervals = bookings
        .map(getBookingTimeRangeMs)
        .filter(
          ({ startMs, endMs }) =>
            Number.isFinite(startMs) &&
            Number.isFinite(endMs) &&
            endMs > day.startMs &&
            startMs < day.endMs
        )

      const remainingFreeMinutes = computeRemainingFreeMinutesForDay(
        allSlots,
        bookings,
        day.startMs,
        day.endMs
      )

      let dayBookedMinutes = 0
      const dayBookingsAllCount = dayAllBusyIntervals.length
      dayAllBusyIntervals.forEach(({ startMs, endMs }) => {
        const clippedStart = Math.max(startMs, day.startMs)
        const clippedEnd = Math.min(endMs, day.endMs)
        dayBookedMinutes += Math.max(0, Math.round((clippedEnd - clippedStart) / 60000))
      })

      // Cắt các khung lịch rảnh (AVAILABLE) quanh các khoảng đã bận; giữ nguyên khung BLOCKED
      const daySlotSegments = []
      slots.forEach((slot) => {
        const sMs = new Date(slot.startsAt).getTime()
        const eMs = new Date(slot.endsAt).getTime()
        if (Number.isNaN(sMs) || Number.isNaN(eMs)) return
        if (eMs <= day.startMs || sMs >= day.endMs) return

        const dayClipStart = Math.max(sMs, day.startMs)
        const dayClipEnd = Math.min(eMs, day.endMs)
        const parentTimeLabel = `${formatTimeVi(slot.startsAt)} – ${formatTimeVi(slot.endsAt)}`

        const segments =
          slot.state === AVAILABILITY_STATE.AVAILABLE
            ? subtractBusyIntervals(dayClipStart, dayClipEnd, dayAllBusyIntervals)
            : [{ startMs: dayClipStart, endMs: dayClipEnd }]

        segments.forEach((seg, segIdx) => {
          const visStart = Math.max(seg.startMs, axisStartMs)
          const visEnd = Math.min(seg.endMs, axisEndMs)
          if (visEnd <= visStart) return

          const leftPct =
            ((visStart - axisStartMs) / (totalMatrixMinutes * 60000)) * 100
          const widthPct =
            ((visEnd - visStart) / (totalMatrixMinutes * 60000)) * 100
          const durationMins = Math.round((visEnd - visStart) / 60000)
          const isCarved =
            slot.state === AVAILABILITY_STATE.AVAILABLE &&
            (seg.startMs > dayClipStart || seg.endMs < dayClipEnd)

          daySlotSegments.push({
            slot,
            key: `${slot.id}-${day.iso}-${segIdx}`,
            leftPct,
            widthPct,
            durationMins,
            isCarved,
            segmentTimeLabel: `${formatTimeVi(new Date(seg.startMs).toISOString())} – ${formatTimeVi(
              new Date(seg.endMs).toISOString()
            )}`,
            compactStartLabel: formatTimeVi(new Date(seg.startMs).toISOString()),
            parentTimeLabel,
          })
        })
      })

      // Danh sách ca làm việc hiển thị trên cùng 1 làn duy nhất
      const dayBookings = []
      visibleBookings.forEach((booking) => {
        const { startMs, endMs } = getBookingTimeRangeMs(booking)
        if (Number.isNaN(startMs) || Number.isNaN(endMs)) return
        if (endMs <= day.startMs || startMs >= day.endMs) return

        const visStart = Math.max(startMs, axisStartMs)
        const visEnd = Math.min(endMs, axisEndMs)
        if (visEnd <= visStart) return

        const leftPct =
          ((visStart - axisStartMs) / (totalMatrixMinutes * 60000)) * 100
        const widthPct =
          ((visEnd - visStart) / (totalMatrixMinutes * 60000)) * 100
        const durationMins = Math.round((visEnd - visStart) / 60000)

        dayBookings.push({
          booking,
          key: `bk-${booking.id}-${day.iso}`,
          leftPct,
          widthPct,
          durationMins,
          startLabel: formatTimeVi(booking.startsAt),
          endLabel: formatTimeVi(new Date(endMs).toISOString()),
          timeLabel: `${formatTimeVi(booking.startsAt)}–${formatTimeVi(
            new Date(endMs).toISOString()
          )}`,
          theme: getBookingTimelineTheme(booking.status),
        })
      })

      daySlotSegments.sort((a, b) => a.leftPct - b.leftPct)
      dayBookings.sort((a, b) => a.leftPct - b.leftPct)

      return {
        day,
        daySlotSegments,
        dayBookings,
        remainingFreeMinutes,
        dayBookedMinutes,
        dayBookingsAllCount,
      }
    })
  }, [
    matrixDays,
    allSlots,
    slots,
    bookings,
    visibleBookings,
    startHour,
    endHour,
    totalMatrixMinutes,
  ])

  const nowIndicator = useMemo(() => {
    const now = new Date(nowMs)
    const minsFromMidnight = now.getHours() * 60 + now.getMinutes()
    const minsFromAxisStart = minsFromMidnight - startHour * 60
    if (minsFromAxisStart < 0 || minsFromAxisStart > totalMatrixMinutes) {
      return null
    }
    return {
      leftPct: (minsFromAxisStart / totalMatrixMinutes) * 100,
      timeLabel: `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`,
    }
  }, [nowMs, startHour, totalMatrixMinutes])

  const rangeLabel = `${formatDayMonthVi(matrixDays[0].dateObj)} – ${formatFullDateVi(
    matrixDays[matrixDays.length - 1].dateObj
  )}`

  // Thống kê tổng hợp 7 ngày đang xem
  const weekStats = useMemo(() => {
    const windowStart = matrixDays[0].startMs
    const windowEnd = matrixDays[matrixDays.length - 1].endMs

    const totalRemainingFreeMinutes = rowsData.reduce(
      (sum, row) => sum + row.remainingFreeMinutes,
      0
    )

    const bookingsInWindow = bookings.filter((b) => {
      const { startMs, endMs } = getBookingTimeRangeMs(b)
      return (
        Number.isFinite(startMs) &&
        Number.isFinite(endMs) &&
        endMs > windowStart &&
        startMs < windowEnd
      )
    })

    let confirmedCount = 0
    let inProgressCount = 0
    let completedCount = 0
    let totalBookedMinutes = 0
    let totalRevenueVnd = 0

    bookingsInWindow.forEach((b) => {
      if (b.status === BOOKING_STATUS.CONFIRMED) confirmedCount++
      else if (b.status === BOOKING_STATUS.IN_PROGRESS) inProgressCount++
      else if (b.status === BOOKING_STATUS.COMPLETED) completedCount++

      const { startMs, endMs } = getBookingTimeRangeMs(b)
      totalBookedMinutes += Math.max(0, Math.round((endMs - startMs) / 60000))
      totalRevenueVnd += Number(b.totalAmountVnd || 0)
    })

    const openSlotsCount = allSlots.filter(
      (s) => s.state === AVAILABILITY_STATE.AVAILABLE
    ).length

    return {
      totalRemainingFreeMinutes,
      openSlotsCount,
      totalBookingsCount: bookingsInWindow.length,
      confirmedCount,
      inProgressCount,
      completedCount,
      totalBookedMinutes,
      totalRevenueVnd,
    }
  }, [rowsData, bookings, allSlots, matrixDays])

  const handleBookingMouseEnter = (booking, event) => {
    const rect = event.currentTarget.getBoundingClientRect()
    setHoveredBookingState({ booking, anchorRect: rect })
  }

  const handleBookingMouseLeave = () => {
    setHoveredBookingState(null)
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 nestify-section-enter">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
            Lịch làm việc
          </h1>
          <p className="text-sm text-neutral-500">
            Ca đến làm đã cọc sẽ tự động chèn vào lịch rảnh để đánh dấu bận. Di chuột vào từng ca để xem nhanh thông tin đơn hoặc bấm để xử lý.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            variant="secondary"
            size="md"
            isLoading={isBatchCreating}
            onClick={handleQuickBatchNext3Days}
            leftIcon={<CalendarRange className="w-4 h-4" />}
          >
            Mở nhanh 3 ngày tới
          </Button>

          <Button
            variant="primary"
            size="md"
            onClick={() => handleOpenCreate()}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            Thêm khung lịch
          </Button>
        </div>
      </div>

      {/* Thanh thống kê nhanh 7 ngày đang xem */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 nestify-section-enter">
        <div className="rounded-xl bg-white border border-[#dce7f5] px-4 py-3.5 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-600 flex items-center justify-center shrink-0">
            <CalendarCheck2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-neutral-500">
              Giờ rảnh còn nhận việc
            </p>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="font-display text-lg font-bold text-ink tabular-nums">
                {formatMinutesCompactVi(weekStats.totalRemainingFreeMinutes)}
              </span>
              <span className="text-xs text-neutral-400 tabular-nums truncate">
                từ {weekStats.openSlotsCount} khung đã mở
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-white border border-[#dce7f5] px-4 py-3.5 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-rose-50 border border-rose-200/80 text-rose-600 flex items-center justify-center shrink-0">
            <Briefcase className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-neutral-500">
              Lịch đến làm trong tuần
            </p>
            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
              <span className="font-display text-lg font-bold text-ink tabular-nums">
                {weekStats.totalBookingsCount} ca
              </span>
              {weekStats.totalBookedMinutes > 0 && (
                <span className="text-xs text-neutral-500 tabular-nums">
                  ({formatMinutesCompactVi(weekStats.totalBookedMinutes)})
                </span>
              )}
              {weekStats.inProgressCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                  {weekStats.inProgressCount} đang làm
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-white border border-[#dce7f5] px-4 py-3.5 shadow-xs flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-primary-50 border border-primary-200/80 text-primary-600 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-neutral-500">
              Giá trị đơn trong tuần
            </p>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="font-display text-lg font-bold text-ink tabular-nums">
                {formatVndShort(weekStats.totalRevenueVnd)}
              </span>
              {weekStats.completedCount > 0 && (
                <span className="text-xs text-neutral-400 tabular-nums">
                  · {weekStats.completedCount} đã xong
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Cảnh báo xung đột với đơn đang giữ chỗ */}
      {conflictAlert && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-red-700 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <p>{conflictAlert}</p>
          </div>
          <Link
            to="/provider/bookings"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors shrink-0"
          >
            <span>Xem đơn đặt</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Khung Ma trận Lịch Làm Việc 1 Làn Hợp Nhất */}
      <section className="rounded-xl bg-white border border-[#dce7f5] shadow-sm nestify-section-enter overflow-hidden">
        {/* Thanh công cụ điều hướng tuần & bộ lọc */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#edf3fc] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center rounded-lg border border-[#dce7f5] bg-white overflow-hidden shadow-2xs">
              <button
                type="button"
                onClick={() => handleShiftWeek(-DAYS_IN_MATRIX)}
                aria-label="7 ngày trước"
                className="h-8 w-8 flex items-center justify-center text-neutral-600 hover:bg-[#f4f8ff] hover:text-primary-700 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleGoToday}
                className={`h-8 px-3 border-x border-[#dce7f5] text-xs font-semibold transition-colors cursor-pointer ${
                  dayOffset === 0
                    ? 'bg-primary-50 text-primary-700'
                    : 'text-neutral-700 hover:bg-[#f4f8ff] hover:text-primary-700'
                }`}
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => handleShiftWeek(DAYS_IN_MATRIX)}
                aria-label="7 ngày tới"
                className="h-8 w-8 flex items-center justify-center text-neutral-600 hover:bg-[#f4f8ff] hover:text-primary-700 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <span className="text-sm font-bold text-ink tabular-nums px-1">
              {rangeLabel}
            </span>

            <button
              type="button"
              onClick={triggerReload}
              disabled={isLoading}
              aria-label="Tải lại lịch"
              title="Tải lại dữ liệu"
              className="h-8 w-8 rounded-lg border border-[#dce7f5] bg-white flex items-center justify-center text-neutral-500 hover:bg-[#f4f8ff] hover:text-primary-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
            </button>
          </div>

          {/* Bộ lọc trạng thái */}
          <div className="inline-flex items-center gap-1 bg-[#f0f6ff] border border-[#dce7f5] p-1 rounded-lg self-start lg:self-auto">
            {STATE_FILTERS.map((tab) => {
              const active = stateFilter === tab.key
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => handleStateTabChange(tab.key)}
                  className={`h-7 px-3 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-primary-600 text-white shadow-xs'
                      : 'text-neutral-600 hover:text-primary-700 hover:bg-white/60'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Thanh chú giải màu sắc rõ ràng theo trạng thái */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-neutral-100 bg-neutral-50/70 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-[4px] bg-emerald-100 border border-emerald-400" />
              <span>Lịch rảnh còn trống</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-3 h-3 rounded-[4px] bg-neutral-100 border border-neutral-400"
                style={BLOCKED_STRIPE_STYLE}
              />
              <span>Khóa lịch</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-[4px] bg-rose-600" />
              <span>Sắp đến làm (Đã cọc)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-[4px] bg-amber-500" />
              <span>Đang thực hiện</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-[4px] bg-slate-600" />
              <span>Đã hoàn thành</span>
            </span>
          </div>

          <span className="hidden md:inline text-[11px] text-neutral-400">
            Bấm vào ô giờ trống để thêm nhanh khung lịch
          </span>
        </div>

        {/* Trạng thái lỗi hoặc Ma trận Timeline */}
        {error ? (
          <div className="p-10 text-center space-y-3">
            <AlertCircle className="w-7 h-7 text-red-500 mx-auto" />
            <p className="text-sm text-neutral-700">{error}</p>
            <Button variant="secondary" size="sm" onClick={triggerReload}>
              Thử lại
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[920px]">
              {/* Trục giờ (X-Axis Header) */}
              <div className="flex border-b border-neutral-200 bg-neutral-50/95">
                <div className="w-44 sm:w-48 shrink-0 sticky left-0 z-20 bg-neutral-50 border-r border-neutral-200 px-4 py-2.5 flex items-center">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    Ngày / Khung giờ
                  </span>
                </div>

                <div
                  className="flex-1 grid"
                  style={{
                    gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))`,
                  }}
                >
                  {hours.map((hour) => (
                    <div
                      key={hour}
                      className={`px-1.5 py-2.5 text-[11px] tabular-nums border-r last:border-r-0 ${
                        hour === 12
                          ? 'border-neutral-200 bg-primary-50/35 text-primary-700 font-bold'
                          : 'border-neutral-100 text-neutral-500 font-medium'
                      }`}
                    >
                      {String(hour).padStart(2, '0')}:00
                    </div>
                  ))}
                </div>
              </div>

              {/* Các dòng ngày (Y-Axis Resource Rows) */}
              {isLoading ? (
                <div className="divide-y divide-neutral-100">
                  {Array.from({ length: DAYS_IN_MATRIX }).map((_, idx) => (
                    <div key={idx} className="flex h-[78px] animate-pulse">
                      <div className="w-44 sm:w-48 shrink-0 border-r border-neutral-200 p-3.5 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-neutral-200/80 shrink-0" />
                        <div className="space-y-2 flex-1">
                          <div className="h-3.5 w-20 bg-neutral-200 rounded" />
                          <div className="h-3 w-24 bg-neutral-100 rounded" />
                        </div>
                      </div>
                      <div className="flex-1 p-3 flex items-center gap-3">
                        <div className="h-full w-1/4 bg-neutral-100 rounded-lg" />
                        <div className="h-full w-1/5 bg-neutral-100 rounded-lg" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="divide-y divide-neutral-200/75">
                  {rowsData.map(
                    ({
                      day,
                      daySlotSegments,
                      dayBookings,
                      remainingFreeMinutes,
                      dayBookedMinutes,
                      dayBookingsAllCount,
                    }) => {
                      const isPastDay = day.endMs <= nowMs

                      return (
                        <div
                          key={day.iso}
                          data-testid={`timeline-day-${day.iso}`}
                          className={`flex transition-colors ${
                            day.isToday
                              ? 'bg-primary-50/[0.18]'
                              : 'bg-white hover:bg-neutral-50/40'
                          }`}
                        >
                          {/* Cột ngày cố định bên trái */}
                          <div
                            className={`w-44 sm:w-48 shrink-0 sticky left-0 z-20 border-r border-neutral-200 px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                              day.isToday
                                ? 'bg-[#f4f8ff] border-l-[3px] border-l-primary-600'
                                : 'bg-white'
                            }`}
                          >
                            <div className="min-w-0 flex items-center gap-2.5">
                              {/* Ô số ngày nổi bật */}
                              <div
                                className={`w-10 h-10 rounded-lg flex flex-col items-center justify-center shrink-0 tabular-nums border ${
                                  day.isToday
                                    ? 'bg-primary-600 text-white border-primary-600 shadow-xs'
                                    : isPastDay
                                    ? 'bg-neutral-50 text-neutral-400 border-neutral-200/80'
                                    : 'bg-neutral-50 text-ink border-neutral-200'
                                }`}
                              >
                                <span className="text-sm font-bold leading-none">
                                  {day.dayNumber}
                                </span>
                                <span
                                  className={`text-[10px] font-medium leading-none mt-0.5 ${
                                    day.isToday ? 'text-primary-100' : 'text-neutral-400'
                                  }`}
                                >
                                  {day.monthLabel}
                                </span>
                              </div>

                              {/* Thứ & Tóm tắt giờ trống / ca làm */}
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-1">
                                  <span
                                    className={`text-xs font-bold truncate ${
                                      day.isToday ? 'text-primary-700' : 'text-ink'
                                    }`}
                                  >
                                    {day.isToday ? 'Hôm nay' : day.weekdayLabel}
                                  </span>
                                </div>

                                <p
                                  className={`text-[11px] truncate tabular-nums ${
                                    remainingFreeMinutes > 0
                                      ? 'text-emerald-700 font-semibold'
                                      : 'text-neutral-400'
                                  }`}
                                >
                                  {remainingFreeMinutes > 0
                                    ? `${formatMinutesCompactVi(remainingFreeMinutes)} còn trống`
                                    : dayBookingsAllCount > 0
                                    ? 'Đã kín lịch'
                                    : 'Chưa mở lịch'}
                                </p>

                                {dayBookingsAllCount > 0 && (
                                  <span className="inline-flex items-center gap-1 rounded bg-rose-50 border border-rose-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 tabular-nums">
                                    <Clock className="w-2.5 h-2.5 shrink-0" />
                                    <span>
                                      {dayBookingsAllCount} ca ·{' '}
                                      {formatMinutesCompactVi(dayBookedMinutes)}
                                    </span>
                                  </span>
                                )}
                              </div>
                            </div>

                            {!isPastDay && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenCreate({
                                    date: day.iso,
                                    startTime: '08:00',
                                    endTime: '12:00',
                                    state: AVAILABILITY_STATE.AVAILABLE,
                                  })
                                }
                                title={`Thêm khung lịch ngày ${day.dayMonthLabel}`}
                                aria-label={`Thêm khung lịch ngày ${day.dayMonthLabel}`}
                                className="w-6 h-6 rounded-md border border-neutral-200 bg-white text-neutral-500 hover:border-primary-300 hover:text-primary-600 hover:bg-primary-50 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {/* Làn thời gian hợp nhất 1 tầng (Single Unified Track) */}
                          <div className="flex-1 min-w-0 relative h-[78px]">
                            {/* Lưới ô giờ nền có thể bấm để tạo ca nhanh */}
                            <div
                              className="absolute inset-0 grid"
                              style={{
                                gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))`,
                              }}
                            >
                              {hours.map((hour) => {
                                const cellEndMs =
                                  day.startMs + (hour + 1) * 3600 * 1000
                                const isPastCell = cellEndMs <= nowMs
                                const nextH = Math.min(23, hour + 3)

                                return (
                                  <button
                                    key={hour}
                                    type="button"
                                    disabled={isPastCell}
                                    onClick={() =>
                                      handleCellQuickCreate(day, hour)
                                    }
                                    title={
                                      isPastCell
                                        ? undefined
                                        : `Bấm để thêm khung lịch ${String(hour).padStart(
                                            2,
                                            '0'
                                          )}:00 – ${String(nextH).padStart(
                                            2,
                                            '0'
                                          )}:00 (${day.dayMonthLabel})`
                                    }
                                    aria-label={`Ô giờ ${String(hour).padStart(
                                      2,
                                      '0'
                                    )}:00 ngày ${day.dayMonthLabel}`}
                                    className={`h-full border-r last:border-r-0 transition-colors outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary-400 ${
                                      hour === 12
                                        ? 'border-neutral-200/80 bg-neutral-50/35'
                                        : 'border-neutral-100'
                                    } ${
                                      isPastCell
                                        ? 'bg-neutral-50/50 cursor-default'
                                        : 'hover:bg-primary-50/40 cursor-pointer group'
                                    }`}
                                  >
                                    {!isPastCell && (
                                      <span className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-primary-500">
                                        <Plus className="w-3.5 h-3.5" />
                                      </span>
                                    )}
                                  </button>
                                )
                              })}
                            </div>

                            {/* Lớp lịch rảnh còn trống (đã cắt các khung giờ bận) & khóa lịch */}
                            {daySlotSegments.map(
                              ({
                                slot,
                                key,
                                leftPct,
                                widthPct,
                                durationMins,
                                isCarved,
                                segmentTimeLabel,
                                compactStartLabel,
                                parentTimeLabel,
                              }) => {
                                const isAvailable =
                                  slot.state === AVAILABILITY_STATE.AVAILABLE
                                const isNarrow = durationMins < 55
                                const showSubtitle = durationMins >= 105
                                const showDeleteBtn = durationMins >= 95

                                const tooltipTitle = isAvailable
                                  ? isCarved
                                    ? `Lịch rảnh còn trống: ${segmentTimeLabel} (thuộc ca gốc ${parentTimeLabel} · Bấm để chỉnh sửa)`
                                    : `Lịch rảnh mở cho khách: ${segmentTimeLabel} (Bấm để chỉnh sửa)`
                                  : `Khóa lịch: ${segmentTimeLabel} (Bấm để chỉnh sửa)`

                                return (
                                  <div
                                    key={key}
                                    data-testid="timeline-slot"
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => handleOpenEdit(slot)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault()
                                        handleOpenEdit(slot)
                                      }
                                    }}
                                    title={tooltipTitle}
                                    style={{
                                      left: `calc(${leftPct}% + 2px)`,
                                      width: `calc(${widthPct}% - 4px)`,
                                      ...(isAvailable ? {} : BLOCKED_STRIPE_STYLE),
                                    }}
                                    className={`absolute top-2 bottom-2 z-10 rounded-lg border flex items-center justify-between gap-1 overflow-hidden transition-all cursor-pointer group outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                                      isNarrow ? 'px-1 justify-center' : 'px-2.5 py-1.5'
                                    } ${
                                      isAvailable
                                        ? 'bg-emerald-50/95 hover:bg-emerald-100/95 border-emerald-300/90 border-l-[3px] border-l-emerald-500 text-emerald-900 shadow-[0_1px_2px_rgba(16,185,129,0.08)]'
                                        : 'bg-neutral-100/95 hover:bg-neutral-200/80 border-neutral-300 border-l-[3px] border-l-neutral-400 text-neutral-700'
                                    }`}
                                  >
                                    {isNarrow ? (
                                      <div className="min-w-0 text-center leading-tight">
                                        <p className="text-[10px] font-bold tabular-nums truncate">
                                          {formatMinutesCompactVi(durationMins)}
                                        </p>
                                      </div>
                                    ) : (
                                      <div className="min-w-0 flex items-center gap-1.5">
                                        {!isAvailable && (
                                          <Lock className="w-3 h-3 text-neutral-500 shrink-0" />
                                        )}
                                        <div className="min-w-0">
                                          <p className="text-[12px] font-semibold leading-tight truncate tabular-nums">
                                            {durationMins < 80
                                              ? compactStartLabel
                                              : segmentTimeLabel}
                                          </p>
                                          {showSubtitle && (
                                            <p
                                              className={`text-[11px] leading-tight truncate mt-0.5 ${
                                                isAvailable
                                                  ? 'text-emerald-700/90'
                                                  : 'text-neutral-500'
                                              }`}
                                            >
                                              {isAvailable
                                                ? isCarved
                                                  ? 'Còn trống (Mở đặt)'
                                                  : 'Lịch rảnh (Mở nhận việc)'
                                                : 'Khóa lịch'}
                                            </p>
                                          )}
                                        </div>
                                      </div>
                                    )}

                                    {showDeleteBtn && (
                                      <button
                                        type="button"
                                        onClick={(e) => handleDeleteSlot(slot, e)}
                                        aria-label="Xóa"
                                        title="Xóa khung lịch"
                                        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 w-6 h-6 rounded-md bg-white/95 border border-neutral-200 text-neutral-500 hover:text-red-600 hover:border-red-200 flex items-center justify-center shrink-0 transition-opacity cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                )
                              }
                            )}

                            {/* Ca làm việc chèn thẳng trên cùng 1 hàng (chiếm trọn khung giờ đã đặt) */}
                            {dayBookings.map(
                              ({
                                booking,
                                key,
                                leftPct,
                                widthPct,
                                durationMins,
                                startLabel,
                                endLabel,
                                timeLabel,
                                theme,
                              }) => {
                                const isVeryNarrow = durationMins < 50
                                const isCompact = durationMins >= 50 && durationMins < 105
                                const isWide = durationMins >= 105
                                const isHovered =
                                  hoveredBookingState?.booking?.id === booking.id

                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    data-testid="timeline-booking"
                                    onMouseEnter={(e) =>
                                      handleBookingMouseEnter(booking, e)
                                    }
                                    onMouseLeave={handleBookingMouseLeave}
                                    onFocus={(e) =>
                                      handleBookingMouseEnter(booking, e)
                                    }
                                    onBlur={handleBookingMouseLeave}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setHoveredBookingState(null)
                                      setDetailBooking(booking)
                                    }}
                                    aria-label={`${booking.serviceTitle || 'Ca đến làm'} ${timeLabel} (${theme.label})`}
                                    style={{
                                      left: `calc(${leftPct}% + 2px)`,
                                      width: `calc(${widthPct}% - 4px)`,
                                    }}
                                    className={`absolute top-2 bottom-2 z-20 hover:z-30 rounded-lg border overflow-hidden transition-all duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-primary-500 flex items-center ${
                                      isVeryNarrow
                                        ? 'px-1 justify-center'
                                        : isCompact
                                        ? 'px-1.5 justify-center'
                                        : 'px-2.5 justify-start text-left'
                                    } ${theme.blockClass} ${
                                      isHovered ? 'ring-2 ring-white/80 -translate-y-[1px]' : ''
                                    }`}
                                  >
                                    {/* Vạch nhấn bên trái của khối ca làm việc */}
                                    <span
                                      aria-hidden="true"
                                      className={`absolute left-0 top-0 bottom-0 w-1 ${theme.accentBarClass}`}
                                    />

                                    {isVeryNarrow && (
                                      <div className="min-w-0 text-center leading-tight pl-0.5">
                                        <span className="block text-[10px] font-bold tabular-nums truncate">
                                          {startLabel}
                                        </span>
                                      </div>
                                    )}

                                    {isCompact && (
                                      <div className="min-w-0 w-full text-center leading-tight pl-0.5 space-y-0.5">
                                        <div className="flex items-center justify-center gap-1">
                                          {theme.isLive && (
                                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse shrink-0" />
                                          )}
                                          {booking.status === BOOKING_STATUS.COMPLETED && (
                                            <CheckCircle2 className="w-2.5 h-2.5 shrink-0 opacity-90" />
                                          )}
                                          <span className="text-[11px] font-bold tabular-nums leading-none">
                                            {startLabel}
                                          </span>
                                        </div>
                                        <span className="block text-[10px] font-medium opacity-90 tabular-nums leading-none">
                                          {endLabel}
                                        </span>
                                      </div>
                                    )}

                                    {isWide && (
                                      <div className="min-w-0 w-full pl-1 space-y-0.5">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          {theme.isLive && (
                                            <span className="relative flex h-2 w-2 shrink-0">
                                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                                              <span className="relative inline-flex rounded-full h-2 w-2 bg-white" />
                                            </span>
                                          )}
                                          {booking.status === BOOKING_STATUS.COMPLETED && (
                                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 opacity-95" />
                                          )}
                                          <span className="text-xs font-bold leading-tight truncate">
                                            {booking.serviceTitle || 'Lịch đến làm'}
                                          </span>
                                        </div>

                                        <div className="flex items-center gap-1 text-[11px] text-white/90 leading-tight truncate tabular-nums">
                                          <span className="font-semibold shrink-0">
                                            {timeLabel}
                                          </span>
                                          {booking.recipientName && durationMins >= 135 && (
                                            <>
                                              <span className="opacity-70">·</span>
                                              <span className="truncate opacity-95">
                                                {booking.recipientName}
                                              </span>
                                            </>
                                          )}
                                        </div>
                                      </div>
                                    )}
                                  </button>
                                )
                              }
                            )}

                            {/* Vạch chỉ báo thời điểm hiện tại */}
                            {day.isToday && nowIndicator && (
                              <div
                                aria-hidden="true"
                                className="absolute top-0 bottom-0 z-30 pointer-events-none"
                                style={{ left: `${nowIndicator.leftPct}%` }}
                              >
                                <span className="absolute -top-0.5 -translate-x-1/2 px-1.5 py-[1px] rounded-full bg-primary-600 text-[9px] font-bold text-white tabular-nums shadow-xs">
                                  {nowIndicator.timeLabel}
                                </span>
                                <span className="block w-[2px] h-full bg-primary-600/85 -translate-x-[1px]" />
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    }
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Thẻ nổi tóm tắt thông tin đơn khi di chuột vào ca làm việc */}
      <BookingHoverCard
        booking={hoveredBookingState?.booking}
        anchorRect={hoveredBookingState?.anchorRect}
      />

      <AvailabilityFormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false)
          setEditingSlot(null)
          setPresetDraft(null)
        }}
        onSubmitSlot={handleSaveSlot}
        onDeleteSlot={handleDeleteSlot}
        initialSlot={editingSlot}
        presetDraft={presetDraft}
      />

      <ProviderCancelBookingModal
        isOpen={Boolean(cancellingBooking)}
        booking={cancellingBooking}
        onClose={() => setCancellingBooking(null)}
        onConfirmCancel={handleConfirmProviderCancelBooking}
      />

      <ServiceActionModal
        isOpen={Boolean(serviceActionTarget)}
        booking={serviceActionTarget?.booking || null}
        actionType={serviceActionTarget?.mode || 'START'}
        onClose={() => setServiceActionTarget(null)}
        onConfirmAction={(bookingId, payload) =>
          handleConfirmProviderServiceAction(
            bookingId,
            serviceActionTarget?.mode || 'START',
            payload
          )
        }
      />

      <ProviderBookingDetailModal
        isOpen={Boolean(detailBooking)}
        booking={detailBooking}
        nowMs={nowMs}
        onClose={() => setDetailBooking(null)}
        onOpenCancel={(target) => setCancellingBooking(target)}
        onOpenStart={(target) =>
          setServiceActionTarget({ booking: target, mode: 'START' })
        }
        onOpenComplete={(target) =>
          setServiceActionTarget({ booking: target, mode: 'COMPLETE' })
        }
      />
    </div>
  )
}

export default ProviderAvailabilityPage
