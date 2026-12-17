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
  RefreshCw,
  ChevronDown,
  BellRing,
  Sparkles,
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
import { RejectBookingModal } from '../../features/booking/components/RejectBookingModal'
import { ProviderCancelBookingModal } from '../../features/booking/components/ProviderCancelBookingModal'
import { ServiceActionModal } from '../../features/booking/components/ServiceActionModal'
import { ProviderBookingDetailModal } from '../../features/booking/components/ProviderBookingDetailModal'
import { notifyNavBadgesRefresh } from '../../features/notifications/useNavBadges'
import { formatTimeVi, toLocalDateInputValue } from '../../lib/date'

const PAGE_SIZE = 10
const SEARCH_DEBOUNCE_MS = 300

const PRIMARY_STATUS_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: BOOKING_STATUS.PENDING_PROVIDER, label: 'Chờ xác nhận' },
  { key: BOOKING_STATUS.PENDING_DEPOSIT, label: 'Chờ đặt cọc' },
  { key: BOOKING_STATUS.CONFIRMED, label: 'Đã xác nhận' },
  { key: BOOKING_STATUS.IN_PROGRESS, label: 'Đang thực hiện' },
  { key: BOOKING_STATUS.COMPLETED, label: 'Hoàn thành' },
]

const HISTORY_STATUS_OPTIONS = [
  { key: BOOKING_STATUS.CANCELLED, label: 'Đã hủy' },
  { key: BOOKING_STATUS.REJECTED, label: 'Từ chối' },
  { key: BOOKING_STATUS.EXPIRED, label: 'Hết hạn' },
]

const VALID_STATUS_KEYS = new Set([
  ...PRIMARY_STATUS_TABS.map((t) => t.key),
  ...HISTORY_STATUS_OPTIONS.map((t) => t.key),
])

const HISTORY_STATUS_KEY_SET = new Set(HISTORY_STATUS_OPTIONS.map((t) => t.key))

const STATUS_LEFT_BORDER = {
  [BOOKING_STATUS.PENDING_PROVIDER]: 'border-l-amber-500',
  [BOOKING_STATUS.PENDING_DEPOSIT]: 'border-l-sky-400',
  [BOOKING_STATUS.CONFIRMED]: 'border-l-primary-600',
  [BOOKING_STATUS.IN_PROGRESS]: 'border-l-orange-500',
  [BOOKING_STATUS.COMPLETED]: 'border-l-emerald-500',
  [BOOKING_STATUS.CANCELLED]: 'border-l-neutral-300',
  [BOOKING_STATUS.REJECTED]: 'border-l-rose-300',
  [BOOKING_STATUS.EXPIRED]: 'border-l-neutral-300',
}

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

const formatDurationVi = (minutes) => {
  const m = Number(minutes || 0)
  if (m <= 0) return ''
  const h = Math.floor(m / 60)
  const rem = m % 60
  if (h > 0 && rem > 0) return `${h}h${String(rem).padStart(2, '0')}p`
  if (h > 0) return `${h}h`
  return `${rem}p`
}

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
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6)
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

const getCountdownMeta = (targetIso, nowMs, activePrefix, expiredLabel) => {
  if (!targetIso) return null
  const diffSec = Math.floor((new Date(targetIso).getTime() - nowMs) / 1000)
  if (diffSec <= 0) {
    return { expired: true, urgent: false, text: expiredLabel }
  }
  const mins = Math.floor(diffSec / 60)
  const secs = diffSec % 60
  return {
    expired: false,
    urgent: diffSec <= 180,
    text: `${activePrefix}: ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
  }
}

const getScheduleDisplayMeta = (booking, todayIso, tomorrowIso) => {
  const startDate = booking.startsAt ? new Date(booking.startsAt) : null
  if (!startDate || Number.isNaN(startDate.getTime())) {
    return {
      dayNum: '--',
      monthLabel: '',
      timeRange: '—',
      durationLabel: '',
      dayTag: null,
    }
  }

  const startMs = startDate.getTime()
  const endDate = booking.endsAt
    ? new Date(booking.endsAt)
    : new Date(startMs + (booking.durationMinutes || 60) * 60000)

  const durationMins =
    booking.durationMinutes || Math.max(0, Math.round((endDate.getTime() - startMs) / 60000))
  const iso = toLocalDateInputValue(startDate)

  let dayTag = null
  if (iso === todayIso) dayTag = 'Hôm nay'
  else if (iso === tomorrowIso) dayTag = 'Ngày mai'

  return {
    dayNum: String(startDate.getDate()).padStart(2, '0'),
    monthLabel: `Th${startDate.getMonth() + 1}`,
    timeRange: `${formatTimeVi(booking.startsAt)} – ${formatTimeVi(endDate.toISOString())}`,
    durationLabel: formatDurationVi(durationMins),
    dayTag,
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
    [BOOKING_STATUS.PENDING_PROVIDER]: 0,
    [BOOKING_STATUS.CONFIRMED]: 0,
    [BOOKING_STATUS.IN_PROGRESS]: 0,
    [BOOKING_STATUS.COMPLETED]: 0,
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

  // Đóng menu "Lịch sử khác" khi bấm ra ngoài
  useEffect(() => {
    if (!showHistoryMenu) return
    const handleOutsideClick = (event) => {
      if (historyMenuRef.current && !historyMenuRef.current.contains(event.target)) {
        setShowHistoryMenu(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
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

  // Tải số đếm 4 trạng thái vận hành chính song song (size=1 siêu nhẹ)
  useEffect(() => {
    let isMounted = true
    const { from, to } = localDateRangeToInstants(
      appliedDateRange.from,
      appliedDateRange.to
    )

    const fetchStatusCounts = async () => {
      const targetStatuses = [
        BOOKING_STATUS.PENDING_PROVIDER,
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
            : 0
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

  const handleSummaryCardClick = (targetStatus) => {
    handleStatusChange(statusFilter === targetStatus ? 'ALL' : targetStatus)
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

  const bookings = pageData.items || []
  const isDateFiltered = Boolean(appliedDateRange.from || appliedDateRange.to)
  const activeHistoryOption = HISTORY_STATUS_OPTIONS.find(
    (opt) => opt.key === statusFilter
  )

  const summaryCards = [
    {
      status: BOOKING_STATUS.PENDING_PROVIDER,
      label: 'Chờ xác nhận',
      hint: 'Cần phản hồi trong 15p',
      count: statusCounts[BOOKING_STATUS.PENDING_PROVIDER],
      icon: BellRing,
      urgent: statusCounts[BOOKING_STATUS.PENDING_PROVIDER] > 0,
      accentRing: 'ring-amber-400 border-amber-300 bg-amber-50/40',
      iconTile: 'bg-amber-50 border-amber-200/80 text-amber-600',
      countColor:
        statusCounts[BOOKING_STATUS.PENDING_PROVIDER] > 0
          ? 'text-amber-700'
          : 'text-ink',
    },
    {
      status: BOOKING_STATUS.CONFIRMED,
      label: 'Sắp đến làm',
      hint: 'Khách đã đặt cọc',
      count: statusCounts[BOOKING_STATUS.CONFIRMED],
      icon: Calendar,
      urgent: false,
      accentRing: 'ring-primary-400 border-primary-300 bg-primary-50/35',
      iconTile: 'bg-primary-50 border-primary-200/80 text-primary-600',
      countColor: 'text-primary-700',
    },
    {
      status: BOOKING_STATUS.IN_PROGRESS,
      label: 'Đang thực hiện',
      hint: 'Ca đang triển khai',
      count: statusCounts[BOOKING_STATUS.IN_PROGRESS],
      icon: Play,
      urgent: statusCounts[BOOKING_STATUS.IN_PROGRESS] > 0,
      accentRing: 'ring-orange-400 border-orange-300 bg-orange-50/40',
      iconTile: 'bg-orange-50 border-orange-200/80 text-orange-600',
      countColor:
        statusCounts[BOOKING_STATUS.IN_PROGRESS] > 0
          ? 'text-orange-700'
          : 'text-ink',
    },
    {
      status: BOOKING_STATUS.COMPLETED,
      label: 'Hoàn thành',
      hint: 'Đã kết thúc dịch vụ',
      count: statusCounts[BOOKING_STATUS.COMPLETED],
      icon: CheckCircle2,
      urgent: false,
      accentRing: 'ring-emerald-400 border-emerald-300 bg-emerald-50/40',
      iconTile: 'bg-emerald-50 border-emerald-200/80 text-emerald-600',
      countColor: 'text-emerald-700',
    },
  ]

  const renderRowActions = (booking, { compact = false } = {}) => {
    const isBusy = processingId === booking.id
    const requestCountdown =
      booking.status === BOOKING_STATUS.PENDING_PROVIDER
        ? getCountdownMeta(
            booking.requestExpiresAt,
            nowMs,
            'Còn lại để phản hồi',
            'Đã hết hạn phản hồi'
          )
        : null

    const isTooEarlyToStart =
      booking.status === BOOKING_STATUS.CONFIRMED &&
      booking.startsAt &&
      nowMs < new Date(booking.startsAt).getTime()

    const canCancelAccepted =
      booking.status === BOOKING_STATUS.PENDING_DEPOSIT ||
      booking.status === BOOKING_STATUS.CONFIRMED

    return (
      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
        <Link
          to={`/provider/messages?bookingId=${booking.id}`}
          onClick={(e) => e.stopPropagation()}
          title="Nhắn tin với khách hàng"
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg text-xs font-semibold text-neutral-600 hover:bg-[#f4f8ff] hover:text-primary-700 transition-colors ${
            compact ? 'px-2' : 'px-2.5'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
          {!compact && <span>Nhắn tin</span>}
        </Link>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setDetailBooking(booking)
          }}
          title="Xem chi tiết đơn"
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg text-xs font-semibold text-neutral-600 hover:bg-neutral-100 hover:text-ink transition-colors cursor-pointer ${
            compact ? 'px-2' : 'px-2.5'
          }`}
        >
          <Eye className="w-3.5 h-3.5 shrink-0" />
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
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 hover:border-red-300 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Từ chối</span>
            </button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<Check className="w-3.5 h-3.5" />}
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
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 hover:border-red-300 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Ban className="w-3.5 h-3.5 shrink-0" />
            <span>Hủy đơn</span>
          </button>
        )}

        {booking.status === BOOKING_STATUS.CONFIRMED && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            leftIcon={<Play className="w-3.5 h-3.5" />}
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
            leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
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
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 nestify-section-enter">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
            Quản lý đơn đặt lịch
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            Tiếp nhận yêu cầu mới, xem nhanh địa chỉ & giờ hẹn và cập nhật tiến độ thực hiện.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadBookings}
            disabled={isLoading}
            title="Tải lại danh sách đơn"
            aria-label="Tải lại danh sách đơn"
            className="h-9 w-9 rounded-xl border border-[#dce7f5] bg-white flex items-center justify-center text-neutral-600 hover:bg-[#f4f8ff] hover:text-primary-700 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          <Link
            to="/provider/availability"
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#dce7f5] bg-white px-3.5 text-xs font-semibold text-ink hover:bg-[#f4f8ff] hover:border-primary-300 hover:text-primary-700 transition-colors"
          >
            <CalendarRange className="w-4 h-4 text-primary-600" />
            <span>Xem lịch làm việc</span>
          </Link>
        </div>
      </div>

      {/* Dải 4 thẻ tóm tắt trạng thái chính — bấm trực tiếp để lọc */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 nestify-section-enter">
        {summaryCards.map((card) => {
          const Icon = card.icon
          const isSelected = statusFilter === card.status
          return (
            <button
              key={card.status}
              type="button"
              onClick={() => handleSummaryCardClick(card.status)}
              className={`text-left rounded-xl border p-4 transition-all cursor-pointer flex items-center gap-3.5 shadow-xs ${
                isSelected
                  ? `ring-1 ${card.accentRing}`
                  : 'bg-white border-[#dce7f5] hover:border-primary-300/80 hover:bg-[#fafcff]'
              }`}
            >
              <div
                className={`relative w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${card.iconTile}`}
              >
                <Icon className="w-4 h-4" />
                {card.urgent && (
                  <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500" />
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <p className="text-xs font-medium text-neutral-500 truncate">
                  {card.label}
                </p>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span
                    className={`font-display text-xl font-bold tabular-nums ${card.countColor}`}
                  >
                    {card.count}
                  </span>
                  <span className="hidden sm:inline text-[11px] text-neutral-400 truncate">
                    {card.hint}
                  </span>
                </div>
              </div>
            </button>
          )
        })}
      </div>

      {/* Thanh bộ lọc cân đối 2 tầng: Hàng 1 nhóm trạng thái toàn chiều rộng, Hàng 2 tìm kiếm + công cụ đồng chiều cao */}
      <div className="nestify-card nestify-section-enter p-4 space-y-3">
        {/* Hàng 1: Toàn bộ tab trạng thái nằm gọn trên 1 hàng + tổng số đơn bên phải */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRIMARY_STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.key
              const tabCount =
                tab.key === BOOKING_STATUS.PENDING_PROVIDER
                  ? statusCounts[BOOKING_STATUS.PENDING_PROVIDER]
                  : null

              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => handleStatusChange(tab.key)}
                  className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary-600 text-white shadow-xs'
                      : 'bg-[#f4f8ff] border border-[#dce7f5] text-neutral-700 hover:bg-[#e8f1ff] hover:text-primary-700'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tabCount > 0 && (
                    <span
                      className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold tabular-nums ${
                        active
                          ? 'bg-white/25 text-white'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {tabCount}
                    </span>
                  )}
                </button>
              )
            })}

            {/* Dropdown gom gọn các trạng thái lịch sử (Đã hủy / Từ chối / Hết hạn) */}
            <div className="relative" ref={historyMenuRef}>
              <button
                type="button"
                onClick={() => setShowHistoryMenu((prev) => !prev)}
                aria-expanded={showHistoryMenu}
                className={`inline-flex items-center gap-1 h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  HISTORY_STATUS_KEY_SET.has(statusFilter)
                    ? 'bg-primary-600 text-white shadow-xs'
                    : 'bg-white border border-[#dce7f5] text-neutral-600 hover:bg-[#f4f8ff] hover:text-primary-700'
                }`}
              >
                <span>
                  {activeHistoryOption ? activeHistoryOption.label : 'Đã đóng khác'}
                </span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {showHistoryMenu && (
                <div className="absolute left-0 mt-1.5 w-40 rounded-xl bg-white border border-[#dce7f5] shadow-lg py-1 z-30">
                  {HISTORY_STATUS_OPTIONS.map((opt) => {
                    const active = statusFilter === opt.key
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => handleStatusChange(opt.key)}
                        className={`w-full text-left px-3 py-2 text-xs font-semibold transition-colors cursor-pointer flex items-center justify-between ${
                          active
                            ? 'bg-primary-50 text-primary-700'
                            : 'text-neutral-700 hover:bg-neutral-50'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && <Check className="w-3.5 h-3.5" />}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {!isLoading && !errorMessage && (
            <span className="text-xs font-medium text-neutral-500 tabular-nums shrink-0">
              {pageData.totalElements} đơn hàng
            </span>
          )}
        </div>

        {/* Hàng 2: Thanh tìm kiếm rộng rãi + nút Lọc ngày + chuyển chế độ xem đồng chiều cao h-10 */}
        <div className="pt-3 border-t border-[#edf3fc] flex flex-col sm:flex-row sm:items-center gap-2.5">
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
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowDateFilter((prev) => !prev)}
              aria-expanded={showDateFilter}
              className={`inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                showDateFilter || isDateFiltered
                  ? 'bg-primary-50 border border-primary-300 text-primary-700'
                  : 'bg-white border border-[#dce7f5] text-neutral-700 hover:bg-[#f4f8ff] hover:text-primary-700'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>{isDateFiltered ? appliedDateRange.label : 'Lọc ngày'}</span>
            </button>

            <div
              className="inline-flex items-center h-10 rounded-lg border border-[#dce7f5] bg-[#f4f8ff] p-1 shrink-0"
              role="group"
              aria-label="Chế độ hiển thị danh sách đơn"
            >
              <button
                type="button"
                onClick={() => setViewMode('card')}
                title="Hiển thị dạng thẻ"
                aria-label="Hiển thị dạng thẻ"
                className={`h-8 w-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === 'card'
                    ? 'bg-white text-primary-700 shadow-2xs'
                    : 'text-neutral-500 hover:text-ink'
                }`}
              >
                <LayoutList className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                title="Hiển thị dạng bảng gọn"
                aria-label="Hiển thị dạng bảng gọn"
                className={`h-8 w-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white text-primary-700 shadow-2xs'
                    : 'text-neutral-500 hover:text-ink'
                }`}
              >
                <Table2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Khung chọn khoảng ngày (chỉ xổ xuống khi bấm "Lọc ngày") */}
        {showDateFilter && (
          <form
            onSubmit={handleApplyDateFilter}
            className="pt-3 border-t border-[#edf3fc] flex flex-col lg:flex-row lg:items-end justify-between gap-3"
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
                  className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    appliedDateRange.key === preset.key
                      ? 'bg-primary-600 text-white'
                      : 'bg-[#f4f8ff] border border-[#dce7f5] text-neutral-700 hover:bg-[#e8f1ff]'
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
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowDateFilter(false)}
                >
                  Đóng
                </Button>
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
        <div className="space-y-3.5">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-36 nestify-card animate-pulse" />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="nestify-card nestify-section-enter">
          <EmptyState
            title="Chưa có đơn đặt lịch phù hợp"
            description={
              debouncedKeyword || isDateFiltered || statusFilter !== 'ALL'
                ? 'Thử thay đổi trạng thái lọc, khoảng thời gian hoặc từ khóa tìm kiếm.'
                : 'Các yêu cầu đặt dịch vụ từ khách hàng sẽ xuất hiện tại đây.'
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
        /* ==================== CHẾ ĐỘ THẺ PHIẾU CÔNG VIỆC (MẶC ĐỊNH) ==================== */
        <div className="space-y-3.5 nestify-section-enter">
          {bookings.map((booking) => {
            const schedule = getScheduleDisplayMeta(booking, todayIso, tomorrowIso)
            const fullAddress = getFullAddress(booking)
            const leftBorderClass =
              STATUS_LEFT_BORDER[booking.status] || 'border-l-neutral-300'

            const requestCountdown =
              booking.status === BOOKING_STATUS.PENDING_PROVIDER
                ? getCountdownMeta(
                    booking.requestExpiresAt,
                    nowMs,
                    'Còn lại để phản hồi',
                    'Đã hết hạn phản hồi'
                  )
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
              <article
                key={booking.id}
                onClick={() => setDetailBooking(booking)}
                className={`nestify-card-interactive border-l-4 ${leftBorderClass} overflow-hidden cursor-pointer`}
              >
                <div className="p-4 sm:p-5 space-y-3.5">
                  <div className="flex flex-col md:flex-row md:items-start gap-4">
                    {/* Cột trái: Ô lịch ngày/giờ trực quan */}
                    <div className="flex md:flex-col items-center md:items-stretch gap-3 md:gap-1.5 md:w-36 shrink-0">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-11 h-11 rounded-lg flex flex-col items-center justify-center shrink-0 tabular-nums border ${
                            schedule.dayTag === 'Hôm nay'
                              ? 'bg-primary-600 text-white border-primary-600 shadow-xs'
                              : 'bg-[#f4f8ff] text-ink border-[#dce7f5]'
                          }`}
                        >
                          <span className="text-sm font-bold leading-none">
                            {schedule.dayNum}
                          </span>
                          <span
                            className={`text-[10px] font-medium leading-none mt-0.5 ${
                              schedule.dayTag === 'Hôm nay'
                                ? 'text-primary-100'
                                : 'text-neutral-500'
                            }`}
                          >
                            {schedule.monthLabel}
                          </span>
                        </div>

                        <div className="min-w-0">
                          {schedule.dayTag && (
                            <span
                              className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded mb-0.5 ${
                                schedule.dayTag === 'Hôm nay'
                                  ? 'bg-primary-50 text-primary-700'
                                  : 'bg-neutral-100 text-neutral-600'
                              }`}
                            >
                              {schedule.dayTag}
                            </span>
                          )}
                          <p className="text-xs font-bold text-ink tabular-nums whitespace-nowrap">
                            {schedule.timeRange}
                          </p>
                          {schedule.durationLabel && (
                            <p className="text-[11px] text-neutral-400 tabular-nums">
                              Thời lượng {schedule.durationLabel}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Cột giữa: Dịch vụ, Khách hàng, SĐT & Địa chỉ đầy đủ */}
                    <div className="flex-1 min-w-0 md:border-l md:border-[#edf3fc] md:pl-4 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-neutral-500 tabular-nums">
                          {booking.bookingCode}
                        </span>
                        <StatusBadge status={booking.status} />
                      </div>

                      <h2 className="text-[15px] font-bold text-ink leading-snug hover:text-primary-700 transition-colors">
                        {booking.serviceTitle}
                      </h2>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-neutral-600">
                        <span className="inline-flex items-center gap-1.5 font-medium text-neutral-700">
                          <User className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                          <span>{booking.recipientName || 'Khách hàng'}</span>
                        </span>

                        {booking.recipientPhone && (
                          <a
                            href={`tel:${booking.recipientPhone}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 font-semibold text-primary-700 hover:underline tabular-nums"
                          >
                            <Phone className="w-3.5 h-3.5 shrink-0" />
                            <span>{booking.recipientPhone}</span>
                          </a>
                        )}
                      </div>

                      {fullAddress && (
                        <div className="flex items-start gap-1.5 text-xs text-neutral-500">
                          <MapPin className="w-3.5 h-3.5 text-primary-500/80 shrink-0 mt-0.5" />
                          <span className="leading-relaxed">{fullAddress}</span>
                        </div>
                      )}
                    </div>

                    {/* Cột phải: Giá trị đơn */}
                    <div className="flex items-baseline justify-between md:flex-col md:items-end md:text-right shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-[#edf3fc]">
                      <span className="text-xs text-neutral-500">Giá trị đơn</span>
                      <span className="font-display text-lg font-bold text-ink tabular-nums">
                        {formatVnd(booking.totalAmountVnd)}
                      </span>
                    </div>
                  </div>

                  {/* Thanh chân thẻ: Cảnh báo thời gian / trạng thái + Nhóm nút hành động phân cấp */}
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-3 border-t border-[#edf3fc]">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {requestCountdown && (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold tabular-nums ${
                            requestCountdown.expired
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : requestCountdown.urgent
                              ? 'bg-red-50 text-red-700 border border-red-200 animate-pulse'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          <Timer className="w-3.5 h-3.5 shrink-0" />
                          <span>{requestCountdown.text}</span>
                        </span>
                      )}

                      {isReadyToStart && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-emerald-700 font-semibold">
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>Đã tới giờ hẹn — có thể bắt đầu ngay</span>
                        </span>
                      )}

                      {booking.status === BOOKING_STATUS.CONFIRMED &&
                        isTooEarlyToStart && (
                          <span className="inline-flex items-center gap-1.5 text-primary-700 font-medium">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>Chờ tới giờ hẹn để bắt đầu</span>
                          </span>
                        )}

                      {booking.status === BOOKING_STATUS.IN_PROGRESS && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 border border-orange-200 px-2.5 py-1 text-orange-700 font-semibold">
                          <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75" />
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-orange-500" />
                          </span>
                          <span>Đang thực hiện dịch vụ</span>
                        </span>
                      )}
                    </div>

                    {renderRowActions(booking)}
                  </div>
                </div>
              </article>
            )
          })}

          <div className="nestify-card overflow-hidden">
            <Pagination
              page={pageData.page}
              size={pageData.size}
              totalElements={pageData.totalElements}
              totalPages={pageData.totalPages}
              onPageChange={(nextPage) => setCurrentPage(nextPage)}
            />
          </div>
        </div>
      ) : (
        /* ==================== CHẾ ĐỘ BẢNG GỌN (TABLE VIEW) ==================== */
        <div className="nestify-card overflow-hidden nestify-section-enter">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[900px]">
              <thead>
                <tr className="border-b border-[#e1ebf7] bg-[#f8fbff] text-[11px] font-bold uppercase tracking-wider text-neutral-500">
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
                      <td className="px-4 py-3.5 max-w-[220px]">
                        <p className="font-mono text-[11px] font-semibold text-neutral-500 tabular-nums">
                          {booking.bookingCode}
                        </p>
                        <p className="font-bold text-ink mt-0.5 line-clamp-1">
                          {booking.serviceTitle}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-ink tabular-nums">
                            {schedule.dayNum}/{schedule.monthLabel.replace('Th', '')}
                          </span>
                          {schedule.dayTag && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary-50 text-primary-700">
                              {schedule.dayTag}
                            </span>
                          )}
                        </div>
                        <p className="text-neutral-600 tabular-nums mt-0.5">
                          {schedule.timeRange}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 max-w-[240px]">
                        <p className="font-semibold text-neutral-800 truncate">
                          {booking.recipientName || '—'}
                          {booking.recipientPhone && (
                            <span className="font-normal text-primary-700 ml-1.5 tabular-nums">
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

                      <td className="px-4 py-3.5 text-right font-bold text-ink tabular-nums whitespace-nowrap">
                        {formatVnd(booking.totalAmountVnd)}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusBadge status={booking.status} />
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

          <div className="border-t border-[#edf3fc]">
            <Pagination
              page={pageData.page}
              size={pageData.size}
              totalElements={pageData.totalElements}
              totalPages={pageData.totalPages}
              onPageChange={(nextPage) => setCurrentPage(nextPage)}
            />
          </div>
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
