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
  User,
  MapPin,
  Phone,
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
  BOOKING_STATUS_CONFIG,
} from '../../constants/status'
import { Button } from '../../components/ui/Button'
import { AvailabilityFormModal } from '../../features/provider/components/AvailabilityFormModal'
import { ProviderBookingDetailModal } from '../../features/booking/components/ProviderBookingDetailModal'
import { ProviderCancelBookingModal } from '../../features/booking/components/ProviderCancelBookingModal'
import { ServiceActionModal } from '../../features/booking/components/ServiceActionModal'
import { notifyNavBadgesRefresh } from '../../features/notifications/useNavBadges'
import { formatTimeVi, toLocalDateInputValue } from '../../lib/date'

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
 * Chỉ tự động thêm vào Lịch làm việc khi khách đã đặt đơn và thanh toán cọc (CONFIRMED),
 * giữ trên lịch trong quá trình thực hiện / hoàn thành (IN_PROGRESS, COMPLETED).
 * Khi khách hủy đơn đã cọc trước giờ làm việc (chuyển sang CANCELLED), đơn tự động bị xóa khỏi lịch.
 */
const SCHEDULED_MATRIX_BOOKING_STATUSES = new Set([
  BOOKING_STATUS.CONFIRMED,
  BOOKING_STATUS.IN_PROGRESS,
  BOOKING_STATUS.COMPLETED,
])

const BLOCKED_STRIPE_STYLE = {
  backgroundImage:
    'repeating-linear-gradient(-45deg, rgba(100,116,139,0.12) 0px, rgba(100,116,139,0.12) 5px, transparent 5px, transparent 10px)',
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

const formatHoursSummary = (totalMinutes) => {
  if (totalMinutes <= 0) return 'Chưa mở lịch'
  const hours = totalMinutes / 60
  const formatted = Number.isInteger(hours)
    ? String(hours)
    : hours.toFixed(1).replace(/\.0$/, '')
  return `${formatted}h mở nhận việc`
}

const getWorkScheduleStatusMeta = (status) => {
  if (status === BOOKING_STATUS.IN_PROGRESS) {
    return {
      badgeText: 'Đang làm việc',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
      timePillClass: 'bg-emerald-600 text-white',
    }
  }
  if (status === BOOKING_STATUS.COMPLETED) {
    return {
      badgeText: 'Đã hoàn thành',
      badgeClass: 'bg-neutral-200 text-neutral-800 border-neutral-300',
      timePillClass: 'bg-ink text-white',
    }
  }
  return {
    badgeText: 'Đã cọc · Chờ đến làm',
    badgeClass: 'bg-primary-100 text-primary-800 border-primary-300',
    timePillClass: 'bg-primary-600 text-white',
  }
}

const formatWorkLocation = (booking) => {
  const parts = [booking?.addressLine, booking?.ward, booking?.city].filter(
    (part) => Boolean(part && String(part).trim())
  )
  return parts.join(', ')
}

const getBookingBlockClass = (status) => {
  if (status === BOOKING_STATUS.IN_PROGRESS) {
    return 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700'
  }
  if (status === BOOKING_STATUS.COMPLETED) {
    return 'bg-ink hover:bg-neutral-800 text-white border-ink'
  }
  return 'bg-primary-600 hover:bg-primary-700 text-white border-primary-700'
}

const fetchProviderBookingsForWindow = async (fromIso, toIso) => {
  try {
    return await getMyProviderBookings({
      from: fromIso,
      to: toIso,
      page: 0,
      size: 200,
    })
  } catch (err) {
    // Tương thích ngược nếu tiến trình backend cũ chưa restart (giới hạn size <= 50, chưa nhận from/to)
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

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60000)
    return () => clearInterval(timer)
  }, [])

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

  // Tự động đồng bộ nền khi khách đặt cọc thành công hoặc hủy đơn trước giờ làm việc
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
    if (stateFilter === AVAILABILITY_STATE.BLOCKED) {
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
    setIsLoading(true)
    setError('')
    setDayOffset((prev) => prev + deltaDays)
  }

  const handleGoToday = () => {
    if (dayOffset === 0) return
    setIsLoading(true)
    setError('')
    setDayOffset(0)
  }

  const handleStateTabChange = (nextState) => {
    setStateFilter(nextState)
  }

  const handleBookingActionError = (error, defaultMsg) => {
    const apiErr = error?.response?.data
    const code = apiErr?.code || error?.code
    const status = error?.response?.status || error?.status
    if (code === 'DATA_CONFLICT' || status === 409) {
      toast.error(
        apiErr?.message ||
          'Đơn hàng đã thay đổi trạng thái. Đang tải lại lịch làm việc...'
      )
      triggerReload()
      notifyNavBadgesRefresh()
      return
    }
    toast.error(apiErr?.message || error?.message || defaultMsg)
  }

  const handleConfirmProviderCancelBooking = async (
    bookingId,
    { reason, version }
  ) => {
    try {
      const res = await cancelProviderBooking(bookingId, { reason, version })
      setCancellingBooking(null)
      toast.success(
        res.message || 'Đã hủy đơn và tự động xóa khỏi lịch làm việc.'
      )
      triggerReload()
      notifyNavBadgesRefresh()
    } catch (error) {
      handleBookingActionError(error, 'Không thể hủy đơn đặt lịch.')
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
    } catch (error) {
      handleBookingActionError(
        error,
        mode === 'START'
          ? 'Không thể bắt đầu dịch vụ.'
          : 'Không thể hoàn thành dịch vụ.'
      )
    }
  }

  const handleOpenCreate = (draft = null) => {
    setConflictAlert('')
    setEditingSlot(null)
    setPresetDraft(draft)
    setModalOpen(true)
  }

  const handleOpenEdit = (slot) => {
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
    bookings.forEach((b) => expandForRange(b.startsAt, b.endsAt))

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

  const rowsData = useMemo(() => {
    return matrixDays.map((day) => {
      const axisStartMs = day.startMs + startHour * 3600 * 1000
      const axisEndMs = day.startMs + endHour * 3600 * 1000

      let openMinutes = 0
      allSlots.forEach((slot) => {
        if (slot.state !== AVAILABILITY_STATE.AVAILABLE) return
        const sMs = new Date(slot.startsAt).getTime()
        const eMs = new Date(slot.endsAt).getTime()
        if (Number.isNaN(sMs) || Number.isNaN(eMs)) return
        if (eMs <= day.startMs || sMs >= day.endMs) return
        const clippedDayStart = Math.max(sMs, day.startMs)
        const clippedDayEnd = Math.min(eMs, day.endMs)
        openMinutes += Math.max(
          0,
          Math.round((clippedDayEnd - clippedDayStart) / 60000)
        )
      })

      const daySlots = []
      slots.forEach((slot) => {
        const sMs = new Date(slot.startsAt).getTime()
        const eMs = new Date(slot.endsAt).getTime()
        if (Number.isNaN(sMs) || Number.isNaN(eMs)) return
        if (eMs <= day.startMs || sMs >= day.endMs) return

        const visStart = Math.max(sMs, axisStartMs)
        const visEnd = Math.min(eMs, axisEndMs)
        if (visEnd <= visStart) return

        const leftPct =
          ((visStart - axisStartMs) / (totalMatrixMinutes * 60000)) * 100
        const widthPct =
          ((visEnd - visStart) / (totalMatrixMinutes * 60000)) * 100

        daySlots.push({
          slot,
          key: `${slot.id}-${day.iso}`,
          leftPct,
          widthPct,
          durationMins: Math.round((visEnd - visStart) / 60000),
          timeLabel: `${formatTimeVi(slot.startsAt)} – ${formatTimeVi(slot.endsAt)}`,
        })
      })

      const dayBookings = []
      visibleBookings.forEach((booking) => {
        const sMs = new Date(booking.startsAt).getTime()
        const rawEndMs = booking.endsAt
          ? new Date(booking.endsAt).getTime()
          : sMs + (booking.durationMinutes || 60) * 60000
        const eMs = Math.max(sMs + 30 * 60000, rawEndMs)
        if (Number.isNaN(sMs) || Number.isNaN(eMs)) return
        if (eMs <= day.startMs || sMs >= day.endMs) return

        const visStart = Math.max(sMs, axisStartMs)
        const visEnd = Math.min(eMs, axisEndMs)
        if (visEnd <= visStart) return

        const leftPct =
          ((visStart - axisStartMs) / (totalMatrixMinutes * 60000)) * 100
        const widthPct =
          ((visEnd - visStart) / (totalMatrixMinutes * 60000)) * 100

        dayBookings.push({
          booking,
          key: `bk-${booking.id}-${day.iso}`,
          leftPct,
          widthPct,
          durationMins: Math.round((visEnd - visStart) / 60000),
          timeLabel: `${formatTimeVi(booking.startsAt)}–${formatTimeVi(new Date(eMs).toISOString())}`,
          statusLabel:
            BOOKING_STATUS_CONFIG[booking.status]?.label || 'Đơn đặt lịch',
        })
      })

      daySlots.sort((a, b) => a.leftPct - b.leftPct)
      dayBookings.sort((a, b) => a.leftPct - b.leftPct)

      return {
        day,
        daySlots,
        dayBookings,
        openMinutes,
      }
    })
  }, [
    matrixDays,
    allSlots,
    slots,
    visibleBookings,
    startHour,
    endHour,
    totalMatrixMinutes,
  ])

  const nowIndicatorLeftPct = useMemo(() => {
    const now = new Date(nowMs)
    const minsFromMidnight = now.getHours() * 60 + now.getMinutes()
    const minsFromAxisStart = minsFromMidnight - startHour * 60
    if (minsFromAxisStart < 0 || minsFromAxisStart > totalMatrixMinutes) {
      return null
    }
    return (minsFromAxisStart / totalMatrixMinutes) * 100
  }, [nowMs, startHour, totalMatrixMinutes])

  const rangeLabel = `${formatDayMonthVi(matrixDays[0].dateObj)} – ${formatFullDateVi(
    matrixDays[matrixDays.length - 1].dateObj
  )}`

  const totalOpenSlotsInWindow = allSlots.filter(
    (s) => s.state === AVAILABILITY_STATE.AVAILABLE
  ).length
  const totalBookingsInWindow = useMemo(() => {
    const windowStart = matrixDays[0].startMs
    const windowEnd = matrixDays[matrixDays.length - 1].endMs
    return bookings.filter((b) => {
      const sMs = new Date(b.startsAt).getTime()
      const eMs = b.endsAt
        ? new Date(b.endsAt).getTime()
        : sMs + (b.durationMinutes || 60) * 60000
      return !Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > windowStart && sMs < windowEnd
    }).length
  }, [bookings, matrixDays])

  return (
    <div className="max-w-7xl mx-auto space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 nestify-section-enter">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
            Lịch làm việc
          </h1>
          <p className="text-sm text-neutral-500">
            Khung xanh lá là lịch rảnh mở cho khách đặt. Khi khách đặt cọc xong, giờ đến làm việc cụ thể cho khách sẽ tự động hiển thị ngay trong bảng (và tự xóa nếu khách hủy đơn).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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

      {/* Cảnh báo xung đột với đơn đang giữ chỗ */}
      {conflictAlert && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-red-700 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <p>{conflictAlert}</p>
          </div>
          <Link
            to="/provider/bookings"
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors shrink-0"
          >
            <span>Xem đơn đặt</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Khung Resource Timeline Calendar (Booking Matrix) */}
      <section className="nestify-card nestify-section-enter overflow-hidden">
        {/* Thanh điều hướng tuần, bộ lọc & chú giải */}
        <div className="px-4 sm:px-5 py-4 border-b border-[#edf3fc] flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center rounded-xl border border-[#dce7f5] bg-white overflow-hidden">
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
                    ? 'bg-[#f0f6ff] text-primary-700'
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

            <span className="text-sm font-bold text-ink tabular-nums">
              {rangeLabel}
            </span>

            <button
              type="button"
              onClick={triggerReload}
              disabled={isLoading}
              aria-label="Tải lại lịch"
              className="h-8 w-8 rounded-xl border border-[#dce7f5] bg-white flex items-center justify-center text-neutral-500 hover:bg-[#f4f8ff] hover:text-primary-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
            </button>

            {!isLoading && !error && (
              <span className="text-xs text-neutral-500 tabular-nums">
                {totalOpenSlotsInWindow} ca rảnh
                {totalBookingsInWindow > 0
                  ? ` · ${totalBookingsInWindow} lịch đến làm`
                  : ''}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
            {/* Chú giải trực quan */}
            <div className="hidden sm:flex items-center gap-3.5 text-xs text-neutral-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-[4px] bg-emerald-100 border border-emerald-400" />
                <span>Lịch rảnh (Khách xem)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded-[4px] bg-neutral-100 border border-neutral-400"
                  style={BLOCKED_STRIPE_STYLE}
                />
                <span>Khóa lịch</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-[4px] bg-primary-600" />
                <span>Lịch đến làm (Đã cọc)</span>
              </span>
            </div>

            {/* Bộ lọc trạng thái */}
            <div className="inline-flex items-center gap-1 bg-[#f0f6ff] border border-[#dce7f5] p-1 rounded-xl">
              {STATE_FILTERS.map((tab) => {
                const active = stateFilter === tab.key
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => handleStateTabChange(tab.key)}
                    className={`h-7 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-primary-600 text-white shadow-2xs'
                        : 'text-neutral-600 hover:text-primary-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>
          </div>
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
            <div className="min-w-[880px]">
              {/* Trục giờ (X-Axis Header) */}
              <div className="flex border-b border-neutral-200 bg-neutral-50/90">
                <div className="w-40 sm:w-44 shrink-0 sticky left-0 z-20 bg-neutral-50 border-r border-neutral-200 px-3.5 py-2.5 flex items-center">
                  <span className="text-xs font-semibold text-neutral-500">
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
                      className={`px-1 py-2.5 text-[11px] font-medium tabular-nums border-r last:border-r-0 ${
                        hour === 12
                          ? 'border-neutral-200 text-ink font-semibold'
                          : 'border-neutral-100 text-neutral-500'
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
                    <div key={idx} className="flex h-[74px] animate-pulse">
                      <div className="w-40 sm:w-44 shrink-0 border-r border-neutral-200 p-3.5 space-y-2">
                        <div className="h-3.5 w-20 bg-neutral-200 rounded" />
                        <div className="h-3 w-24 bg-neutral-100 rounded" />
                      </div>
                      <div className="flex-1 p-3">
                        <div className="h-full w-1/3 bg-neutral-100 rounded-md" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="divide-y divide-neutral-200/80">
                  {rowsData.map(({ day, daySlots, dayBookings, openMinutes }) => {
                    const hasBookings = dayBookings.length > 0
                    const hasStackedOverlay = hasBookings && daySlots.length > 0
                    const isBookedOnlyTab = stateFilter === BOOKED_FILTER_KEY
                    const isPastDay = day.endMs <= nowMs

                    return (
                      <div
                        key={day.iso}
                        data-testid={`timeline-day-${day.iso}`}
                        className={`flex transition-colors ${
                          day.isToday ? 'bg-primary-50/15' : 'bg-white'
                        }`}
                      >
                        {/* Cột ngày cố định bên trái */}
                        <div
                          className={`w-40 sm:w-44 shrink-0 sticky left-0 z-20 border-r border-neutral-200 px-3.5 py-2.5 flex items-start justify-between gap-2 ${
                            day.isToday
                              ? 'bg-primary-50/40 border-l-2 border-l-primary-500'
                              : 'bg-white'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-xs font-semibold truncate ${
                                  day.isToday ? 'text-primary-700' : 'text-ink'
                                }`}
                              >
                                {day.isToday ? 'Hôm nay' : day.weekdayLabel}
                              </span>
                              <span className="text-xs text-neutral-500 tabular-nums">
                                {day.dayMonthLabel}
                              </span>
                            </div>
                            <p
                              className={`text-[11px] truncate tabular-nums ${
                                openMinutes > 0
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-neutral-400'
                              }`}
                            >
                              {formatHoursSummary(openMinutes)}
                            </p>
                            {hasBookings && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-primary-50 border border-primary-200 px-1.5 py-0.5 text-[10px] font-semibold text-primary-700 tabular-nums">
                                <Clock className="w-2.5 h-2.5 shrink-0" />
                                <span>{dayBookings.length} ca đến làm</span>
                              </span>
                            )}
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
                              className="w-6 h-6 rounded border border-neutral-200 bg-white text-neutral-500 hover:border-primary-300 hover:text-primary-600 hover:bg-primary-50 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {/* Khối bên phải: Thanh timeline theo giờ + Danh sách giờ cụ thể đến làm cho khách ngay trong dòng ngày */}
                        <div className="flex-1 min-w-0 flex flex-col">
                          {/* Làn thời gian theo giờ (Timeline Matrix Track) */}
                          <div
                            className={`relative w-full ${
                              hasStackedOverlay ? 'min-h-[92px]' : 'min-h-[72px]'
                            }`}
                          >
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
                                        : `Bấm để thêm khung lịch ${String(hour).padStart(2, '0')}:00 – ${String(nextH).padStart(2, '0')}:00 (${day.dayMonthLabel})`
                                    }
                                    aria-label={`Ô giờ ${String(hour).padStart(2, '0')}:00 ngày ${day.dayMonthLabel}`}
                                    className={`h-full border-r last:border-r-0 transition-colors outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary-400 ${
                                      hour === 12
                                        ? 'border-neutral-200/80'
                                        : 'border-neutral-100'
                                    } ${
                                      isPastCell
                                        ? 'bg-neutral-50/40 cursor-default'
                                        : 'hover:bg-primary-50/35 cursor-pointer group'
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

                            {/* Vạch chỉ báo thời điểm hiện tại */}
                            {day.isToday && nowIndicatorLeftPct !== null && (
                              <div
                                aria-hidden="true"
                                className="absolute top-0 bottom-0 z-20 pointer-events-none"
                                style={{ left: `${nowIndicatorLeftPct}%` }}
                              >
                                <span className="block w-2 h-2 rounded-full bg-primary-600 -translate-x-[3.25px]" />
                                <span className="block w-[1.5px] h-full bg-primary-600/80" />
                              </div>
                            )}

                            {/* Lớp 1: Khung lịch rảnh Mở nhận việc / Khóa lịch */}
                            {daySlots.map(
                              ({
                                slot,
                                key,
                                leftPct,
                                widthPct,
                                durationMins,
                                timeLabel,
                              }) => {
                                const isAvailable =
                                  slot.state === AVAILABILITY_STATE.AVAILABLE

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
                                    title={`${
                                      isAvailable
                                        ? 'Lịch rảnh mở cho khách'
                                        : 'Khóa lịch'
                                    }: ${timeLabel} (Bấm để chỉnh sửa)`}
                                    style={{
                                      left: `calc(${leftPct}% + 2px)`,
                                      width: `calc(${widthPct}% - 4px)`,
                                      ...(isAvailable
                                        ? {}
                                        : BLOCKED_STRIPE_STYLE),
                                    }}
                                    className={`absolute top-2 ${
                                      hasStackedOverlay ? 'bottom-9' : 'bottom-2'
                                    } z-10 rounded-md px-2.5 py-1.5 flex items-center justify-between gap-1.5 overflow-hidden transition-colors cursor-pointer group outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                                      isAvailable
                                        ? 'bg-emerald-50/95 hover:bg-emerald-100/90 border border-emerald-300 text-emerald-900'
                                        : 'bg-neutral-100 hover:bg-neutral-200/70 border border-neutral-300 text-neutral-700'
                                    }`}
                                  >
                                    <div className="min-w-0 flex items-center gap-1.5">
                                      {!isAvailable && (
                                        <Lock className="w-3 h-3 text-neutral-500 shrink-0" />
                                      )}
                                      <div className="min-w-0">
                                        <p className="text-xs font-semibold leading-tight truncate tabular-nums">
                                          {timeLabel}
                                        </p>
                                        {!hasStackedOverlay && durationMins >= 120 && (
                                          <p
                                            className={`text-[11px] leading-tight truncate mt-0.5 ${
                                              isAvailable
                                                ? 'text-emerald-700'
                                                : 'text-neutral-500'
                                            }`}
                                          >
                                            {isAvailable
                                              ? 'Lịch rảnh (Mở nhận việc)'
                                              : 'Khóa lịch'}
                                          </p>
                                        )}
                                      </div>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={(e) => handleDeleteSlot(slot, e)}
                                      aria-label="Xóa"
                                      title="Xóa khung lịch"
                                      className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 w-6 h-6 rounded bg-white/90 border border-neutral-200 text-neutral-500 hover:text-red-600 hover:border-red-200 flex items-center justify-center shrink-0 transition-opacity cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )
                              }
                            )}

                            {/* Lớp 2: Khối giờ cụ thể đến làm việc cho khách trên trục giờ (sau khi khách cọc) */}
                            {dayBookings.map(
                              ({
                                booking,
                                key,
                                leftPct,
                                widthPct,
                                timeLabel,
                                statusLabel,
                              }) => {
                                const expandFullRow =
                                  isBookedOnlyTab || daySlots.length === 0

                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    data-testid="timeline-booking"
                                    onClick={() => setDetailBooking(booking)}
                                    title={`Đến làm: ${timeLabel} · ${
                                      booking.serviceTitle || 'Dịch vụ'
                                    } · Khách: ${
                                      booking.recipientName || '—'
                                    } (${statusLabel})`}
                                    style={{
                                      left: `calc(${leftPct}% + 2px)`,
                                      width: `max(calc(${widthPct}% - 4px), 84px)`,
                                    }}
                                    className={`absolute ${
                                      expandFullRow
                                        ? 'top-2 bottom-2 rounded-md px-2.5 py-1.5 flex-col justify-center items-start'
                                        : 'bottom-1.5 h-[26px] rounded px-2 items-center'
                                    } z-20 border text-[11px] font-semibold flex gap-1.5 overflow-hidden shadow-2xs transition-colors cursor-pointer text-left ${getBookingBlockClass(
                                      booking.status
                                    )}`}
                                  >
                                    {expandFullRow ? (
                                      <>
                                        <span className="tabular-nums text-xs font-bold leading-tight truncate w-full">
                                          {timeLabel}
                                          {booking.recipientName
                                            ? ` · ${booking.recipientName}`
                                            : ''}
                                        </span>
                                        <span className="text-[11px] font-medium opacity-95 leading-tight truncate w-full">
                                          {booking.serviceTitle ||
                                            booking.bookingCode}
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <span className="tabular-nums font-bold shrink-0">
                                          {timeLabel}
                                        </span>
                                        <span className="truncate">
                                          {booking.recipientName
                                            ? `${booking.recipientName} · ${booking.serviceTitle || booking.bookingCode}`
                                            : booking.serviceTitle ||
                                              booking.bookingCode}
                                        </span>
                                      </>
                                    )}
                                  </button>
                                )
                              }
                            )}
                          </div>

                          {/* Bảng chi tiết giờ đến làm việc cho khách ngay trong dòng ngày (để nhân viên theo dõi trực tiếp) */}
                          {hasBookings && (
                            <div className="border-t border-primary-100/90 bg-[#f6f9ff] px-3 py-2 space-y-1.5">
                              {dayBookings.map(({ booking, key, timeLabel }) => {
                                const meta = getWorkScheduleStatusMeta(
                                  booking.status
                                )
                                const locationText = formatWorkLocation(booking)

                                return (
                                  <button
                                    key={`detail-${key}`}
                                    type="button"
                                    data-testid="timeline-work-item"
                                    onClick={() => setDetailBooking(booking)}
                                    className="w-full rounded-lg border border-primary-200/80 bg-white hover:border-primary-400 hover:bg-primary-50/40 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-left transition-colors cursor-pointer shadow-2xs"
                                  >
                                    <div className="min-w-0 flex flex-wrap items-center gap-2 text-xs">
                                      <span
                                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums shrink-0 ${meta.timePillClass}`}
                                      >
                                        <Clock className="w-3 h-3 shrink-0" />
                                        <span>Đến làm: {timeLabel}</span>
                                      </span>

                                      <span className="font-semibold text-ink truncate max-w-[280px] sm:max-w-[360px]">
                                        {booking.serviceTitle ||
                                          booking.bookingCode}
                                      </span>

                                      {booking.recipientName && (
                                        <span className="inline-flex items-center gap-1 text-neutral-700 font-medium">
                                          <User className="w-3 h-3 text-primary-600 shrink-0" />
                                          <span>Khách: {booking.recipientName}</span>
                                        </span>
                                      )}

                                      {booking.recipientPhone && (
                                        <span className="inline-flex items-center gap-1 text-neutral-600 tabular-nums">
                                          <Phone className="w-3 h-3 text-neutral-400 shrink-0" />
                                          <span>{booking.recipientPhone}</span>
                                        </span>
                                      )}

                                      {locationText && (
                                        <span className="inline-flex items-center gap-1 text-neutral-600 truncate max-w-[300px]">
                                          <MapPin className="w-3 h-3 text-neutral-400 shrink-0" />
                                          <span className="truncate">
                                            {locationText}
                                          </span>
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                      <span
                                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                                      >
                                        {meta.badgeText}
                                      </span>
                                      <span className="text-[11px] font-semibold text-primary-600 inline-flex items-center gap-0.5">
                                        <span>Chi tiết</span>
                                        <ArrowRight className="w-3 h-3" />
                                      </span>
                                    </div>
                                  </button>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Chú giải rút gọn cho màn hình nhỏ (Mobile) */}
        <div className="sm:hidden px-4 py-2.5 border-t border-neutral-200 bg-neutral-50 flex flex-wrap items-center gap-4 text-xs text-neutral-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-100 border border-emerald-400" />
            <span>Lịch rảnh (Khách xem)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-xs bg-neutral-100 border border-neutral-400"
              style={BLOCKED_STRIPE_STYLE}
            />
            <span>Khóa lịch</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-primary-600" />
            <span>Lịch đến làm (Đã cọc)</span>
          </span>
        </div>
      </section>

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
