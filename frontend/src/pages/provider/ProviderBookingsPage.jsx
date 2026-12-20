import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Search,
  X,
  Calendar,
  CalendarRange,
  Clock,
  MapPin,
  Phone,
  User,
  Timer,
  Check,
  XCircle,
  Play,
  CheckCircle2,
  Eye,
  Ban,
  MessageSquare,
  AlertCircle,
  SlidersHorizontal,
  LayoutList,
  Table2,
  ChevronDown,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getMyProviderBookings,
  acceptProviderBooking,
  rejectProviderBooking,
  cancelProviderBooking,
  startProviderService,
  completeProviderService,
} from '../../features/booking/api'
import { BOOKING_STATUS } from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { DateInputVi } from '../../components/ui/DateInputVi'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import {
  SlidingTabs,
  SpotlightCard,
  StaggerItem,
} from '../../components/motion/MotionPrimitives'
import { RejectBookingModal } from '../../features/booking/components/RejectBookingModal'
import { ProviderCancelBookingModal } from '../../features/booking/components/ProviderCancelBookingModal'
import { ServiceActionModal } from '../../features/booking/components/ServiceActionModal'
import { ProviderBookingDetailModal } from '../../features/booking/components/ProviderBookingDetailModal'
import { notifyNavBadgesRefresh } from '../../features/notifications/useNavBadges'
import { formatTimeVi, toLocalDateInputValue } from '../../lib/date'

const PAGE_SIZE = 10
const SEARCH_DEBOUNCE_MS = 300

const HISTORY_STATUS_OPTIONS = [
  { key: BOOKING_STATUS.CANCELLED, label: 'Đã hủy' },
  { key: BOOKING_STATUS.REJECTED, label: 'Từ chối' },
  { key: BOOKING_STATUS.EXPIRED, label: 'Hết hạn' },
]

const VALID_STATUS_KEYS = new Set([
  'ALL',
  BOOKING_STATUS.PENDING_PROVIDER,
  BOOKING_STATUS.PENDING_DEPOSIT,
  BOOKING_STATUS.CONFIRMED,
  BOOKING_STATUS.IN_PROGRESS,
  BOOKING_STATUS.COMPLETED,
  ...HISTORY_STATUS_OPTIONS.map((t) => t.key),
])

const HISTORY_STATUS_KEY_SET = new Set(HISTORY_STATUS_OPTIONS.map((t) => t.key))

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

const formatIsoToViShort = (iso) => {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return iso
  return `${d}/${m}/${y}`
}

const localDateRangeToInstants = (fromIso, toIso) => {
  let fromInstant
  let toInstant
  if (fromIso) {
    const [y, m, d] = fromIso.split('-').map(Number)
    if (y && m && d) {
      fromInstant = new Date(y, m - 1, d, 0, 0, 0, 0).toISOString()
    }
  }
  if (toIso) {
    const [y, m, d] = toIso.split('-').map(Number)
    if (y && m && d) {
      toInstant = new Date(y, m - 1, d + 1, 0, 0, 0, 0).toISOString()
    }
  }
  return { from: fromInstant, to: toInstant }
}

const getDatePresetRange = (presetKey) => {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth()
  const d = now.getDate()

  if (presetKey === 'TODAY') {
    const iso = toLocalDateInputValue(now)
    return { key: 'TODAY', label: 'Hôm nay', from: iso, to: iso }
  }
  if (presetKey === 'THIS_WEEK') {
    const dayOfWeek = now.getDay()
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
    const monday = new Date(y, m, d + diffToMon)
    const sunday = new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + 6
    )
    return {
      key: 'THIS_WEEK',
      label: 'Tuần này',
      from: toLocalDateInputValue(monday),
      to: toLocalDateInputValue(sunday),
    }
  }
  if (presetKey === 'THIS_MONTH') {
    const start = new Date(y, m, 1)
    const end = new Date(y, m + 1, 0)
    return {
      key: 'THIS_MONTH',
      label: `Tháng ${m + 1}/${y}`,
      from: toLocalDateInputValue(start),
      to: toLocalDateInputValue(end),
    }
  }
  return { key: 'ALL', label: '', from: '', to: '' }
}

const getCountdownMeta = (
  targetIso,
  nowMs,
  {
    activeSuffix = 'để phản hồi',
    expiredText = 'Đã hết hạn phản hồi',
    showDueClock = false,
  } = {}
) => {
  if (!targetIso) return null
  const dueMs = new Date(targetIso).getTime()
  if (Number.isNaN(dueMs)) return null
  const diffSec = Math.floor((dueMs - nowMs) / 1000)
  if (diffSec <= 0) {
    return {
      expired: true,
      urgent: true,
      text: expiredText,
      shortText: expiredText,
    }
  }
  const mins = Math.floor(diffSec / 60)
  const secs = diffSec % 60
  const mmss = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  const dueClock = showDueClock ? ` (hạn ${formatTimeVi(targetIso)})` : ''
  return {
    expired: false,
    urgent: diffSec <= 180,
    text: `Còn ${mmss} ${activeSuffix}${dueClock}`,
    shortText: `Còn ${mmss}`,
  }
}

const getScheduleDisplayMeta = (booking, todayIso, tomorrowIso) => {
  const startDate = booking.startsAt ? new Date(booking.startsAt) : null
  if (!startDate || Number.isNaN(startDate.getTime())) {
    return {
      dateLabel: '—',
      timeRange: '',
      isToday: false,
    }
  }

  const startMs = startDate.getTime()
  const endDate = booking.endsAt
    ? new Date(booking.endsAt)
    : new Date(startMs + (booking.durationMinutes || 60) * 60000)

  const iso = toLocalDateInputValue(startDate)
  const dd = String(startDate.getDate()).padStart(2, '0')
  const mm = String(startDate.getMonth() + 1).padStart(2, '0')
  const yyyy = startDate.getFullYear()

  let dateLabel = `${dd}/${mm}/${yyyy}`
  if (iso === todayIso) dateLabel = `Hôm nay (${dd}/${mm})`
  else if (iso === tomorrowIso) dateLabel = `Ngày mai (${dd}/${mm})`

  return {
    dateLabel,
    timeRange: `${formatTimeVi(booking.startsAt)} – ${formatTimeVi(endDate.toISOString())}`,
    isToday: iso === todayIso,
  }
}

const getFullAddress = (booking) =>
  [booking.addressLine, booking.ward, booking.city].filter(Boolean).join(', ')

export const ProviderBookingsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const statusParam = searchParams.get('status')
  const initialStatus = VALID_STATUS_KEYS.has(statusParam) ? statusParam : 'ALL'

  const [pageData, setPageData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 1,
  })
  const [statusCounts, setStatusCounts] = useState({
    [BOOKING_STATUS.PENDING_PROVIDER]: null,
    [BOOKING_STATUS.PENDING_DEPOSIT]: null,
    [BOOKING_STATUS.CONFIRMED]: null,
    [BOOKING_STATUS.IN_PROGRESS]: null,
    [BOOKING_STATUS.COMPLETED]: null,
  })
  const [statusFilter, setStatusFilter] = useState(initialStatus)
  const [keyword, setKeyword] = useState('')
  const [debouncedKeyword, setDebouncedKeyword] = useState('')
  const [viewMode, setViewMode] = useState('card') // 'card' | 'table'

  const [showDateFilter, setShowDateFilter] = useState(false)
  const [fromInput, setFromInput] = useState('')
  const [toInput, setToInput] = useState('')
  const [appliedDateRange, setAppliedDateRange] = useState({
    key: 'ALL',
    label: '',
    from: '',
    to: '',
  })

  const [showHistoryMenu, setShowHistoryMenu] = useState(false)
  const historyMenuRef = useRef(null)
  const expiredReloadedIdsRef = useRef(new Set())

  const [currentPage, setCurrentPage] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [processingId, setProcessingId] = useState(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const [rejectingBooking, setRejectingBooking] = useState(null)
  const [cancellingBooking, setCancellingBooking] = useState(null)
  const [serviceActionTarget, setServiceActionTarget] = useState(null)
  const [detailBooking, setDetailBooking] = useState(null)

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  // Debounce tìm kiếm 300ms & tự reset về trang 0 khi đổi từ khóa
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(keyword.trim())
      setCurrentPage(0)
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [keyword])

  // Đóng menu "Đã đóng khác" khi bấm ra ngoài hoặc nhấn Escape
  useEffect(() => {
    if (!showHistoryMenu) return
    const handleOutsideClick = (event) => {
      if (
        historyMenuRef.current &&
        !historyMenuRef.current.contains(event.target)
      ) {
        setShowHistoryMenu(false)
      }
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setShowHistoryMenu(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [showHistoryMenu])

  const todayIso = useMemo(() => toLocalDateInputValue(new Date(nowMs)), [nowMs])
  const tomorrowIso = useMemo(() => {
    const base = new Date(nowMs)
    return toLocalDateInputValue(
      new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1)
    )
  }, [nowMs])

  const loadBookings = () => {
    setIsLoading(true)
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  // Tải số lượng đơn theo 4 trạng thái chính để gắn gọn trực tiếp lên tab lọc
  useEffect(() => {
    let isMounted = true
    const { from, to } = localDateRangeToInstants(
      appliedDateRange.from,
      appliedDateRange.to
    )

    const fetchStatusCounts = async () => {
      const targetStatuses = [
        BOOKING_STATUS.PENDING_PROVIDER,
        BOOKING_STATUS.PENDING_DEPOSIT,
        BOOKING_STATUS.CONFIRMED,
        BOOKING_STATUS.IN_PROGRESS,
        BOOKING_STATUS.COMPLETED,
      ]
      const results = await Promise.allSettled(
        targetStatuses.map((st) =>
          getMyProviderBookings({
            status: st,
            from,
            to,
            page: 0,
            size: 1,
          })
        )
      )
      if (!isMounted) return

      const nextCounts = {}
      targetStatuses.forEach((st, idx) => {
        const r = results[idx]
        nextCounts[st] =
          r.status === 'fulfilled'
            ? Number(r.value?.pageData?.totalElements ?? 0)
            : null
      })
      setStatusCounts(nextCounts)
    }

    fetchStatusCounts()
    return () => {
      isMounted = false
    }
  }, [appliedDateRange.from, appliedDateRange.to, reloadTick])

  // Tải danh sách đơn theo bộ lọc hiện tại
  useEffect(() => {
    let isMounted = true
    const { from, to } = localDateRangeToInstants(
      appliedDateRange.from,
      appliedDateRange.to
    )

    const fetchBookings = async () => {
      setIsLoading(true)
      try {
        const res = await getMyProviderBookings({
          status: statusFilter,
          keyword: debouncedKeyword,
          from,
          to,
          page: currentPage,
          size: PAGE_SIZE,
        })
        if (!isMounted) return
        setPageData(res.pageData)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted) return
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải danh sách đơn đặt lịch. Vui lòng thử lại.'
        )
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    fetchBookings()
    return () => {
      isMounted = false
    }
  }, [
    statusFilter,
    debouncedKeyword,
    appliedDateRange.from,
    appliedDateRange.to,
    currentPage,
    reloadTick,
  ])

  const handleStatusChange = (nextStatus) => {
    setStatusFilter(nextStatus)
    setCurrentPage(0)
    setShowHistoryMenu(false)
    if (nextStatus === 'ALL') {
      setSearchParams({}, { replace: true })
    } else {
      setSearchParams({ status: nextStatus }, { replace: true })
    }
  }

  const handleSelectDatePreset = (presetKey) => {
    const next = getDatePresetRange(presetKey)
    setFromInput(next.from)
    setToInput(next.to)
    setAppliedDateRange(next)
    setCurrentPage(0)
    if (presetKey === 'ALL') {
      setShowDateFilter(false)
    }
  }

  const handleApplyDateFilter = (e) => {
    e.preventDefault()
    if (fromInput && toInput && fromInput > toInput) {
      toast.error('Ngày bắt đầu không được lớn hơn ngày kết thúc.')
      return
    }
    if (!fromInput && !toInput) {
      handleSelectDatePreset('ALL')
      return
    }
    const label =
      fromInput && toInput
        ? `${formatIsoToViShort(fromInput)} – ${formatIsoToViShort(toInput)}`
        : fromInput
        ? `Từ ${formatIsoToViShort(fromInput)}`
        : `Đến ${formatIsoToViShort(toInput)}`

    setAppliedDateRange({
      key: 'CUSTOM',
      label,
      from: fromInput,
      to: toInput,
    })
    setCurrentPage(0)
    setShowDateFilter(false)
  }

  const handleApiErrorWithConflictReload = async (error, defaultMsg) => {
    const apiErr = error?.response?.data
    const code = apiErr?.code || error?.code
    const status = error?.response?.status || error?.status
    if (code === 'DATA_CONFLICT' || status === 409) {
      toast.error(
        apiErr?.message ||
          'Đơn hàng đã thay đổi trạng thái. Đang tải lại dữ liệu...'
      )
      loadBookings()
      notifyNavBadgesRefresh()
      return
    }
    toast.error(apiErr?.message || error?.message || defaultMsg)
  }

  const handleAcceptBooking = async (booking) => {
    setProcessingId(booking.id)
    try {
      const res = await acceptProviderBooking(booking.id, {
        version: booking.version,
      })
      toast.success(res.message || 'Đã chấp nhận đơn đặt lịch.')
      loadBookings()
      notifyNavBadgesRefresh()
    } catch (error) {
      await handleApiErrorWithConflictReload(
        error,
        'Không thể chấp nhận đơn đặt lịch.'
      )
    } finally {
      setProcessingId(null)
    }
  }

  const handleConfirmReject = async (bookingId, { reason, version }) => {
    setProcessingId(bookingId)
    try {
      const res = await rejectProviderBooking(bookingId, { reason, version })
      setRejectingBooking(null)
      toast.success(res.message || 'Đã từ chối đơn đặt lịch.')
      loadBookings()
      notifyNavBadgesRefresh()
    } catch (error) {
      await handleApiErrorWithConflictReload(
        error,
        'Không thể từ chối đơn đặt lịch.'
      )
    } finally {
      setProcessingId(null)
    }
  }

  const handleConfirmCancel = async (bookingId, { reason, version }) => {
    setProcessingId(bookingId)
    try {
      const res = await cancelProviderBooking(bookingId, { reason, version })
      setCancellingBooking(null)
      toast.success(res.message || 'Đã hủy đơn đặt lịch.')
      loadBookings()
      notifyNavBadgesRefresh()
    } catch (error) {
      await handleApiErrorWithConflictReload(
        error,
        'Không thể hủy đơn đặt lịch.'
      )
    } finally {
      setProcessingId(null)
    }
  }

  const handleConfirmServiceAction = async (
    bookingId,
    mode,
    { note, version }
  ) => {
    setProcessingId(bookingId)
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
      loadBookings()
      notifyNavBadgesRefresh()
    } catch (error) {
      await handleApiErrorWithConflictReload(
        error,
        mode === 'START'
          ? 'Không thể bắt đầu dịch vụ.'
          : 'Không thể hoàn thành dịch vụ.'
      )
    } finally {
      setProcessingId(null)
    }
  }

  const bookings = useMemo(() => pageData.items || [], [pageData.items])

  // Tự tải lại danh sách 1 lần khi đồng hồ phản hồi hoặc đặt cọc chạm 00:00
  useEffect(() => {
    let shouldReload = false
    for (const b of bookings) {
      const deadlineIso =
        b.status === BOOKING_STATUS.PENDING_PROVIDER
          ? b.requestExpiresAt
          : b.status === BOOKING_STATUS.PENDING_DEPOSIT
            ? b.depositDueAt
            : null
      if (!deadlineIso) continue
      const dueMs = new Date(deadlineIso).getTime()
      if (
        !Number.isNaN(dueMs) &&
        dueMs <= nowMs &&
        !expiredReloadedIdsRef.current.has(`${b.id}-${b.status}`)
      ) {
        expiredReloadedIdsRef.current.add(`${b.id}-${b.status}`)
        shouldReload = true
      }
    }
    if (!shouldReload) return undefined
    const timer = setTimeout(() => {
      setReloadTick((prev) => prev + 1)
      notifyNavBadgesRefresh()
    }, 1500)
    return () => clearTimeout(timer)
  }, [bookings, nowMs])
  const isDateFiltered = Boolean(appliedDateRange.from || appliedDateRange.to)
  const isHistorySelected = HISTORY_STATUS_KEY_SET.has(statusFilter)
  const activeHistoryOption = HISTORY_STATUS_OPTIONS.find(
    (opt) => opt.key === statusFilter
  )

  const primaryTabs = useMemo(
    () => [
      { key: 'ALL', label: 'Tất cả' },
      {
        key: BOOKING_STATUS.PENDING_PROVIDER,
        label: 'Chờ xác nhận',
        count: statusCounts[BOOKING_STATUS.PENDING_PROVIDER],
      },
      {
        key: BOOKING_STATUS.PENDING_DEPOSIT,
        label: 'Chờ đặt cọc',
        count: statusCounts[BOOKING_STATUS.PENDING_DEPOSIT],
      },
      {
        key: BOOKING_STATUS.CONFIRMED,
        label: 'Đã xác nhận',
        count: statusCounts[BOOKING_STATUS.CONFIRMED],
      },
      {
        key: BOOKING_STATUS.IN_PROGRESS,
        label: 'Đang thực hiện',
        count: statusCounts[BOOKING_STATUS.IN_PROGRESS],
      },
      {
        key: BOOKING_STATUS.COMPLETED,
        label: 'Hoàn thành',
        count: statusCounts[BOOKING_STATUS.COMPLETED],
      },
    ],
    [statusCounts]
  )

  const renderRowActions = (booking, { compact = false } = {}) => {
    const isBusy = processingId === booking.id
    const requestCountdown =
      booking.status === BOOKING_STATUS.PENDING_PROVIDER
        ? getCountdownMeta(booking.requestExpiresAt, nowMs)
        : null

    const isTooEarlyToStart =
      booking.status === BOOKING_STATUS.CONFIRMED &&
      booking.startsAt &&
      nowMs < new Date(booking.startsAt).getTime()

    const canCancelAccepted =
      booking.status === BOOKING_STATUS.PENDING_DEPOSIT ||
      booking.status === BOOKING_STATUS.CONFIRMED

    return (
      <div
        className={`flex items-center justify-end gap-1.5 shrink-0 ${
          compact ? 'flex-nowrap' : 'flex-wrap'
        }`}
      >
        <Link
          to={`/provider/messages?bookingId=${booking.id}`}
          onClick={(e) => e.stopPropagation()}
          title="Nhắn tin với khách hàng"
          className={`inline-flex h-8 items-center gap-1.5 rounded-[6px] text-xs font-medium text-neutral-600 hover:bg-neutral-100 hover:text-ink transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 ${
            compact ? 'px-2' : 'px-2.5'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {!compact && <span>Nhắn tin</span>}
        </Link>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setDetailBooking(booking)
          }}
          title="Xem chi tiết đơn"
          className={`inline-flex h-8 items-center gap-1.5 rounded-[6px] text-xs font-medium text-neutral-600 hover:bg-neutral-100 hover:text-ink transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 ${
            compact ? 'px-2' : 'px-2.5'
          }`}
        >
          <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {!compact && <span>Chi tiết</span>}
        </button>

        {booking.status === BOOKING_STATUS.PENDING_PROVIDER && (
          <>
            <button
              type="button"
              disabled={isBusy || Boolean(requestCountdown?.expired)}
              onClick={(e) => {
                e.stopPropagation()
                setRejectingBooking(booking)
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 hover:border-red-300 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-red-500/25"
            >
              <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Từ chối</span>
            </button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              className="whitespace-nowrap"
              leftIcon={<Check className="w-3.5 h-3.5" aria-hidden="true" />}
              isLoading={isBusy}
              disabled={Boolean(requestCountdown?.expired)}
              onClick={(e) => {
                e.stopPropagation()
                handleAcceptBooking(booking)
              }}
            >
              Chấp nhận
            </Button>
          </>
        )}

        {canCancelAccepted && (
          <button
            type="button"
            disabled={isBusy}
            onClick={(e) => {
              e.stopPropagation()
              setCancellingBooking(booking)
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 hover:border-red-300 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-red-500/25"
          >
            <Ban className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Hủy đơn</span>
          </button>
        )}

        {booking.status === BOOKING_STATUS.CONFIRMED && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="whitespace-nowrap"
            leftIcon={<Play className="w-3.5 h-3.5" aria-hidden="true" />}
            disabled={isBusy || Boolean(isTooEarlyToStart)}
            onClick={(e) => {
              e.stopPropagation()
              setServiceActionTarget({ booking, mode: 'START' })
            }}
          >
            Bắt đầu
          </Button>
        )}

        {booking.status === BOOKING_STATUS.IN_PROGRESS && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="whitespace-nowrap"
            leftIcon={<CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}
            disabled={isBusy}
            onClick={(e) => {
              e.stopPropagation()
              setServiceActionTarget({ booking, mode: 'COMPLETE' })
            }}
          >
            Hoàn thành
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5 font-sans">
      {/* Header tối giản: Tiêu đề + 1 liên kết lịch làm việc */}
      <div className="flex items-center justify-between gap-3 nestify-section-enter">
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
          Quản lý đơn đặt lịch
        </h1>

        <Link
          to="/provider/availability"
          className="inline-flex h-9 items-center gap-2 rounded-[6px] border border-[#dce7f5] bg-white px-3.5 text-xs font-semibold text-ink hover:bg-[#f4f8ff] hover:border-primary-300 hover:text-primary-700 transition-colors shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25"
        >
          <CalendarRange className="w-4 h-4 text-primary-600" aria-hidden="true" />
          <span>Xem lịch làm việc</span>
        </Link>
      </div>

      {/* Thanh điều khiển thống nhất: Hàng 1 Tab gạch chân trượt + Đã đóng khác; Hàng 2 Tìm kiếm + Lọc ngày + Chế độ xem */}
      <div className="nestify-card nestify-section-enter overflow-visible">
        <div className="px-4 sm:px-5 pt-1.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 border-b border-[#edf3fc]">
          <div className="flex items-center gap-2 min-w-0 overflow-x-auto">
            <SlidingTabs
              items={primaryTabs}
              value={isHistorySelected ? '' : statusFilter}
              onChange={handleStatusChange}
              variant="underline"
              ariaLabel="Lọc theo trạng thái đơn đặt lịch"
              className="border-b-0 shrink-0"
            />
          </div>

          <div className="flex items-center justify-between lg:justify-end gap-3 pb-2 lg:pb-1.5 shrink-0">
            <div className="relative" ref={historyMenuRef}>
              <button
                type="button"
                onClick={() => setShowHistoryMenu((prev) => !prev)}
                aria-expanded={showHistoryMenu}
                className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-[6px] text-xs font-medium border transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 ${
                  isHistorySelected
                    ? 'border-primary-300 bg-[#f0f6ff] text-primary-700 font-semibold'
                    : 'border-[#dce7f5] bg-white text-neutral-600 hover:bg-[#f8fbff] hover:text-ink'
                }`}
              >
                <span>
                  {activeHistoryOption ? activeHistoryOption.label : 'Đã đóng khác'}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    showHistoryMenu ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {showHistoryMenu && (
                <div className="nestify-modal-pop absolute right-0 mt-1.5 w-40 rounded-[8px] bg-white border border-[#dce7f5] shadow-lg py-1 z-30">
                  {HISTORY_STATUS_OPTIONS.map((opt) => {
                    const active = statusFilter === opt.key
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => handleStatusChange(opt.key)}
                        className={`w-full text-left px-3 py-2 text-xs font-medium transition-colors cursor-pointer flex items-center justify-between ${
                          active
                            ? 'bg-[#f0f6ff] text-primary-700 font-semibold'
                            : 'text-neutral-700 hover:bg-neutral-50'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {!isLoading && !errorMessage && (
              <span className="text-xs text-neutral-500 tabular-nums whitespace-nowrap">
                {pageData.totalElements} đơn
              </span>
            )}
          </div>
        </div>

        {/* Hàng 2: Ô tìm kiếm + Lọc ngày + Chuyển chế độ Thẻ / Bảng */}
        <div className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Tìm mã đơn, dịch vụ, khách hàng, SĐT, địa chỉ..."
              leftIcon={<Search className="w-4 h-4" />}
              className={keyword ? 'pr-8' : ''}
            />
            {keyword && (
              <button
                type="button"
                onClick={() => setKeyword('')}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-[4px] text-neutral-400 hover:text-ink hover:bg-neutral-100 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center">
              <button
                type="button"
                onClick={() => setShowDateFilter((prev) => !prev)}
                aria-expanded={showDateFilter}
                className={`inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-semibold border transition-colors cursor-pointer shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 ${
                  isDateFiltered ? 'rounded-l-[6px] border-r-0' : 'rounded-[6px]'
                } ${
                  showDateFilter || isDateFiltered
                    ? 'bg-[#f0f6ff] border-primary-300 text-primary-700'
                    : 'bg-white border-[#dce7f5] text-neutral-700 hover:bg-[#f8fbff] hover:text-ink'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">
                  {isDateFiltered ? appliedDateRange.label : 'Lọc ngày'}
                </span>
              </button>
              {isDateFiltered && (
                <button
                  type="button"
                  onClick={() => handleSelectDatePreset('ALL')}
                  title="Xóa lọc ngày"
                  aria-label="Xóa lọc ngày"
                  className="inline-flex items-center justify-center h-10 w-8 rounded-r-[6px] border border-primary-300 bg-[#f0f6ff] text-primary-700 hover:bg-primary-100 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div
              className="inline-flex items-center h-10 rounded-[6px] border border-[#dce7f5] bg-[#f4f8ff] p-1 shrink-0"
              role="group"
              aria-label="Chế độ hiển thị danh sách đơn"
            >
              <button
                type="button"
                onClick={() => setViewMode('card')}
                title="Hiển thị dạng thẻ"
                aria-label="Hiển thị dạng thẻ"
                aria-pressed={viewMode === 'card'}
                className={`h-8 w-8 rounded-[4px] flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === 'card'
                    ? 'bg-white text-ink shadow-xs'
                    : 'text-neutral-500 hover:text-ink'
                }`}
              >
                <LayoutList className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                title="Hiển thị dạng bảng"
                aria-label="Hiển thị dạng bảng"
                aria-pressed={viewMode === 'table'}
                className={`h-8 w-8 rounded-[4px] flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white text-ink shadow-xs'
                    : 'text-neutral-500 hover:text-ink'
                }`}
              >
                <Table2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Khung chọn khoảng ngày (xổ xuống khi bấm "Lọc ngày") */}
        {showDateFilter && (
          <form
            onSubmit={handleApplyDateFilter}
            className="nestify-panel-switch px-4 pb-4 sm:px-5 pt-3 border-t border-[#edf3fc] flex flex-col lg:flex-row lg:items-end justify-between gap-3 bg-[#fafcff]"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'TODAY', label: 'Hôm nay' },
                { key: 'THIS_WEEK', label: 'Tuần này' },
                { key: 'THIS_MONTH', label: 'Tháng này' },
              ].map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => handleSelectDatePreset(preset.key)}
                  className={`h-8 px-3 rounded-[6px] text-xs font-semibold border transition-colors cursor-pointer ${
                    appliedDateRange.key === preset.key
                      ? 'bg-primary-600 border-primary-600 text-white'
                      : 'bg-white border-[#dce7f5] text-neutral-700 hover:border-primary-300 hover:text-primary-700'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
              <div className="w-full sm:w-44">
                <label
                  htmlFor="provider-bookings-from"
                  className="block text-[11px] font-semibold text-neutral-600 mb-1"
                >
                  Từ ngày
                </label>
                <DateInputVi
                  id="provider-bookings-from"
                  max={toInput || undefined}
                  value={fromInput}
                  onChange={(nextIso) => setFromInput(nextIso)}
                  placeholder="dd/mm/yyyy"
                />
              </div>

              <div className="w-full sm:w-44">
                <label
                  htmlFor="provider-bookings-to"
                  className="block text-[11px] font-semibold text-neutral-600 mb-1"
                >
                  Đến ngày
                </label>
                <DateInputVi
                  id="provider-bookings-to"
                  min={fromInput || undefined}
                  value={toInput}
                  onChange={(nextIso) => setToInput(nextIso)}
                  placeholder="dd/mm/yyyy"
                />
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Button type="submit" variant="primary" size="sm">
                  Áp dụng
                </Button>
                {isDateFiltered && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleSelectDatePreset('ALL')}
                  >
                    Xóa lọc
                  </Button>
                )}
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Nội dung danh sách đơn */}
      {errorMessage ? (
        <div className="nestify-card p-10 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
          <p className="text-sm text-neutral-700">{errorMessage}</p>
          <Button type="button" variant="secondary" size="sm" onClick={loadBookings}>
            Thử lại
          </Button>
        </div>
      ) : isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-32 nestify-card animate-pulse" />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="nestify-card nestify-section-enter">
          <EmptyState
            title="Chưa có đơn đặt lịch phù hợp"
            description={
              debouncedKeyword || isDateFiltered || statusFilter !== 'ALL'
                ? 'Thử đổi trạng thái lọc, khoảng ngày hoặc từ khóa tìm kiếm.'
                : 'Các yêu cầu đặt dịch vụ từ khách hàng sẽ hiển thị tại đây.'
            }
            action={
              (debouncedKeyword || isDateFiltered || statusFilter !== 'ALL') && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setKeyword('')
                    setDebouncedKeyword('')
                    handleSelectDatePreset('ALL')
                    handleStatusChange('ALL')
                  }}
                >
                  Đặt lại bộ lọc
                </Button>
              )
            }
          />
        </div>
      ) : viewMode === 'card' ? (
        /* ==================== CHẾ ĐỘ THẺ KIẾN TRÚC GỌN SẠCH ==================== */
        <div
          key={`${statusFilter}-${currentPage}-${debouncedKeyword}-${appliedDateRange.key}`}
          className="space-y-3"
        >
          {bookings.map((booking, index) => {
            const schedule = getScheduleDisplayMeta(booking, todayIso, tomorrowIso)
            const fullAddress = getFullAddress(booking)

            const requestCountdown =
              booking.status === BOOKING_STATUS.PENDING_PROVIDER
                ? getCountdownMeta(booking.requestExpiresAt, nowMs, {
                    activeSuffix: 'để phản hồi',
                    expiredText: 'Đã hết hạn phản hồi',
                  })
                : null

            const depositCountdown =
              booking.status === BOOKING_STATUS.PENDING_DEPOSIT
                ? getCountdownMeta(booking.depositDueAt, nowMs, {
                    activeSuffix: 'để khách đặt cọc',
                    expiredText: 'Đã hết hạn đặt cọc',
                    showDueClock: true,
                  })
                : null

            const isTooEarlyToStart =
              booking.status === BOOKING_STATUS.CONFIRMED &&
              booking.startsAt &&
              nowMs < new Date(booking.startsAt).getTime()

            const isReadyToStart =
              booking.status === BOOKING_STATUS.CONFIRMED &&
              booking.startsAt &&
              nowMs >= new Date(booking.startsAt).getTime()

            return (
              <StaggerItem key={booking.id} index={index} stepMs={35}>
                <SpotlightCard
                  as="article"
                  topAccent
                  onClick={() => setDetailBooking(booking)}
                  className="p-5 sm:px-6 sm:py-5 space-y-3.5 cursor-pointer"
                >
                  {/* Phần trên: Thông tin đơn bên trái, Giá trị đơn bên phải */}
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="font-mono text-xs font-semibold text-neutral-500 tabular-nums">
                          {booking.bookingCode}
                        </span>
                        <StatusBadge status={booking.status} />
                      </div>

                      <h2 className="text-[15px] font-bold text-ink leading-snug">
                        {booking.serviceTitle}
                      </h2>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600 pt-0.5">
                        <span className="inline-flex items-center gap-1.5 tabular-nums whitespace-nowrap">
                          <Calendar
                            className="w-3.5 h-3.5 text-neutral-400 shrink-0"
                            aria-hidden="true"
                          />
                          <span
                            className={
                              schedule.isToday
                                ? 'font-semibold text-primary-700'
                                : 'font-semibold text-ink'
                            }
                          >
                            {schedule.dateLabel}
                          </span>
                          {schedule.timeRange && (
                            <span className="text-neutral-600">
                              {schedule.timeRange}
                            </span>
                          )}
                        </span>

                        <span className="inline-flex items-center gap-1.5 text-neutral-700">
                          <User
                            className="w-3.5 h-3.5 text-neutral-400 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{booking.recipientName || 'Khách hàng'}</span>
                        </span>

                        {booking.recipientPhone && (
                          <a
                            href={`tel:${booking.recipientPhone}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 font-medium text-ink hover:text-primary-700 hover:underline tabular-nums whitespace-nowrap"
                          >
                            <Phone
                              className="w-3.5 h-3.5 text-neutral-400 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{booking.recipientPhone}</span>
                          </a>
                        )}
                      </div>

                      {fullAddress && (
                        <p className="flex items-start gap-1.5 text-xs text-neutral-500">
                          <MapPin
                            className="w-3.5 h-3.5 text-neutral-400 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                          <span className="leading-relaxed">{fullAddress}</span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-baseline justify-between sm:flex-col sm:items-end sm:text-right shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#edf3fc]">
                      <span className="text-xs text-neutral-500">Giá trị đơn</span>
                      <span className="font-display text-lg font-bold text-ink tabular-nums whitespace-nowrap">
                        {formatVnd(booking.totalAmountVnd)}
                      </span>
                    </div>
                  </div>

                  {/* Phần chân thẻ: Ghi chú mốc giờ tinh gọn (không pill/sparkle) + Thao tác */}
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-3 border-t border-[#edf3fc]">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      {requestCountdown && (
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium tabular-nums ${
                            requestCountdown.expired || requestCountdown.urgent
                              ? 'text-red-600 font-semibold'
                              : 'text-amber-700'
                          }`}
                        >
                          <Timer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{requestCountdown.text}</span>
                        </span>
                      )}

                      {depositCountdown && (
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium tabular-nums ${
                            depositCountdown.expired || depositCountdown.urgent
                              ? 'text-red-600 font-semibold'
                              : 'text-amber-700'
                          }`}
                        >
                          <Timer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{depositCountdown.text}</span>
                        </span>
                      )}

                      {isReadyToStart && (
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Đã tới giờ hẹn, sẵn sàng bắt đầu</span>
                        </span>
                      )}

                      {booking.status === BOOKING_STATUS.CONFIRMED &&
                        isTooEarlyToStart && (
                          <span className="inline-flex items-center gap-1.5 text-neutral-500">
                            <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Chờ tới giờ hẹn để bắt đầu</span>
                          </span>
                        )}
                    </div>

                    {renderRowActions(booking)}
                  </div>
                </SpotlightCard>
              </StaggerItem>
            )
          })}

          {pageData.totalPages > 1 && (
            <div className="nestify-card overflow-hidden">
              <Pagination
                page={pageData.page}
                size={pageData.size}
                totalElements={pageData.totalElements}
                totalPages={pageData.totalPages}
                onPageChange={(nextPage) => setCurrentPage(nextPage)}
              />
            </div>
          )}
        </div>
      ) : (
        /* ==================== CHẾ ĐỘ BẢNG GỌN (TABLE VIEW) ==================== */
        <div className="nestify-card overflow-hidden nestify-section-enter">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[900px]">
              <thead>
                <tr className="border-b border-[#e1ebf7] bg-[#f8fbff] text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  <th className="px-4 py-3">Đơn / Dịch vụ</th>
                  <th className="px-4 py-3">Lịch hẹn</th>
                  <th className="px-4 py-3">Khách hàng & Địa chỉ</th>
                  <th className="px-4 py-3 text-right">Giá trị</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf3fc] text-xs">
                {bookings.map((booking) => {
                  const schedule = getScheduleDisplayMeta(
                    booking,
                    todayIso,
                    tomorrowIso
                  )
                  const fullAddress = getFullAddress(booking)

                  return (
                    <tr
                      key={booking.id}
                      onClick={() => setDetailBooking(booking)}
                      className="hover:bg-[#f8fbff] transition-colors cursor-pointer"
                    >
                      <td className="px-4 py-3.5 max-w-[200px]">
                        <p className="font-mono text-[11px] font-semibold text-neutral-500 tabular-nums">
                          {booking.bookingCode}
                        </p>
                        <p className="font-semibold text-ink mt-0.5 line-clamp-1">
                          {booking.serviceTitle}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">
                        <p
                          className={
                            schedule.isToday
                              ? 'font-semibold text-primary-700'
                              : 'font-semibold text-ink'
                          }
                        >
                          {schedule.dateLabel}
                        </p>
                        {schedule.timeRange && (
                          <p className="text-neutral-500 mt-0.5">
                            {schedule.timeRange}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3.5 max-w-[215px]">
                        <p className="font-medium text-ink truncate">
                          {booking.recipientName || '—'}
                          {booking.recipientPhone && (
                            <span className="font-normal text-neutral-500 ml-1.5 tabular-nums">
                              · {booking.recipientPhone}
                            </span>
                          )}
                        </p>
                        {fullAddress && (
                          <p className="text-neutral-500 truncate mt-0.5">
                            {fullAddress}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right font-semibold text-ink tabular-nums whitespace-nowrap">
                        {formatVnd(booking.totalAmountVnd)}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusBadge status={booking.status} />
                        {booking.status === BOOKING_STATUS.PENDING_PROVIDER &&
                          booking.requestExpiresAt && (() => {
                            const cd = getCountdownMeta(booking.requestExpiresAt, nowMs, {
                              activeSuffix: 'để phản hồi',
                              expiredText: 'Đã hết hạn phản hồi',
                            })
                            return cd ? (
                              <p
                                className={`mt-1 inline-flex items-center gap-1 text-[11px] tabular-nums ${
                                  cd.expired || cd.urgent
                                    ? 'text-red-600 font-semibold'
                                    : 'text-amber-700 font-medium'
                                }`}
                              >
                                <Timer className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span>{cd.shortText}</span>
                              </p>
                            ) : null
                          })()}
                        {booking.status === BOOKING_STATUS.PENDING_DEPOSIT &&
                          booking.depositDueAt && (() => {
                            const cd = getCountdownMeta(booking.depositDueAt, nowMs, {
                              activeSuffix: 'để khách đặt cọc',
                              expiredText: 'Đã hết hạn đặt cọc',
                            })
                            return cd ? (
                              <p
                                className={`mt-1 inline-flex items-center gap-1 text-[11px] tabular-nums ${
                                  cd.expired || cd.urgent
                                    ? 'text-red-600 font-semibold'
                                    : 'text-amber-700 font-medium'
                                }`}
                              >
                                <Timer className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span>{cd.shortText}</span>
                              </p>
                            ) : null
                          })()}
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        {renderRowActions(booking, { compact: true })}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {pageData.totalPages > 1 && (
            <div className="border-t border-[#edf3fc]">
              <Pagination
                page={pageData.page}
                size={pageData.size}
                totalElements={pageData.totalElements}
                totalPages={pageData.totalPages}
                onPageChange={(nextPage) => setCurrentPage(nextPage)}
              />
            </div>
          )}
        </div>
      )}

      <RejectBookingModal
        isOpen={Boolean(rejectingBooking)}
        booking={rejectingBooking}
        onClose={() => setRejectingBooking(null)}
        onConfirmReject={handleConfirmReject}
      />

      <ProviderCancelBookingModal
        isOpen={Boolean(cancellingBooking)}
        booking={cancellingBooking}
        onClose={() => setCancellingBooking(null)}
        onConfirmCancel={handleConfirmCancel}
      />

      <ServiceActionModal
        isOpen={Boolean(serviceActionTarget)}
        booking={serviceActionTarget?.booking || null}
        actionType={serviceActionTarget?.mode || 'START'}
        onClose={() => setServiceActionTarget(null)}
        onConfirmAction={(bookingId, payload) =>
          handleConfirmServiceAction(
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
        onAccept={handleAcceptBooking}
        onOpenReject={(target) => setRejectingBooking(target)}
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

export default ProviderBookingsPage
