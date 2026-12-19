import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Plus,
  Ban,
  Timer,
  Eye,
  AlertCircle,
  AlertTriangle,
  Star,
  CreditCard,
  Search,
  X,
  MessageCircle,
  Clock,
  MapPin,
  Store,
  ArrowRight,
  Loader2,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getMyCustomerBookings,
  getBookingDetail,
  cancelCustomerBooking,
  evaluateCancellationPolicy,
} from '../../features/booking/api'
import { openCustomerConversation } from '../../features/chat/customerChatApi'
import {
  isChatSocketConnected,
  subscribeChatEvents,
} from '../../lib/chatSocket'
import { BOOKING_STATUS } from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import { CancelBookingModal } from '../../features/booking/components/CancelBookingModal'
import {
  SpotlightCard,
  SlidingTabs,
  StaggerItem,
} from '../../components/motion/MotionPrimitives'
import { formatTimeVi, toLocalDateInputValue } from '../../lib/date'

const PAGE_SIZE = 10
const SEARCH_FETCH_SIZE = 50
const SEARCH_DEBOUNCE_MS = 250

const PRIMARY_STATUS_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: BOOKING_STATUS.PENDING_PROVIDER, label: 'Chờ xác nhận' },
  { key: BOOKING_STATUS.PENDING_DEPOSIT, label: 'Chờ đặt cọc' },
  { key: BOOKING_STATUS.CONFIRMED, label: 'Đã xác nhận' },
  { key: BOOKING_STATUS.COMPLETED, label: 'Hoàn thành' },
]

const SECONDARY_STATUS_OPTIONS = [
  { value: BOOKING_STATUS.IN_PROGRESS, label: 'Đang thực hiện' },
  { value: BOOKING_STATUS.CANCELLED, label: 'Đã hủy' },
  { value: BOOKING_STATUS.REJECTED, label: 'Từ chối' },
  { value: BOOKING_STATUS.EXPIRED, label: 'Hết hạn' },
]

const SECONDARY_STATUS_KEYS = new Set(SECONDARY_STATUS_OPTIONS.map((o) => o.value))

const STATUS_LEFT_BORDER = {
  [BOOKING_STATUS.PENDING_PROVIDER]: 'border-l-amber-500',
  [BOOKING_STATUS.PENDING_DEPOSIT]: 'border-l-amber-600',
  [BOOKING_STATUS.CONFIRMED]: 'border-l-primary-600',
  [BOOKING_STATUS.IN_PROGRESS]: 'border-l-orange-500',
  [BOOKING_STATUS.COMPLETED]: 'border-l-emerald-500',
  [BOOKING_STATUS.CANCELLED]: 'border-l-neutral-300',
  [BOOKING_STATUS.REJECTED]: 'border-l-rose-300',
  [BOOKING_STATUS.EXPIRED]: 'border-l-neutral-300',
}

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

const formatDurationShort = (minutes) => {
  const m = Number(minutes || 0)
  if (m <= 0) return ''
  const h = Math.floor(m / 60)
  const rem = m % 60
  if (h > 0 && rem > 0) return `${h}h${String(rem).padStart(2, '0')}p`
  if (h > 0) return `${h}h`
  return `${rem}p`
}

const isDepositStillPayable = (booking, currentNowMs) => {
  if (!booking || booking.status !== BOOKING_STATUS.PENDING_DEPOSIT) {
    return false
  }
  if (!booking.depositDueAt) return true
  const dueMs = new Date(booking.depositDueAt).getTime()
  if (Number.isNaN(dueMs)) return true
  return dueMs > currentNowMs
}

const isDepositExpiredBooking = (booking, currentNowMs) => {
  if (!booking) return false
  if (booking.status === BOOKING_STATUS.PENDING_DEPOSIT) {
    if (!booking.depositDueAt) return false
    const dueMs = new Date(booking.depositDueAt).getTime()
    return !Number.isNaN(dueMs) && dueMs <= currentNowMs
  }
  if (booking.status === BOOKING_STATUS.EXPIRED) {
    return (
      booking.terminationReasonCode === 'DEPOSIT_TIMEOUT' ||
      Boolean(booking.depositDueAt) ||
      Boolean(booking.acceptedAt)
    )
  }
  return false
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
    text: `${activePrefix} ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
  }
}

const getScheduleTileMeta = (booking, todayIso, tomorrowIso) => {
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
    booking.durationMinutes ||
    Math.max(0, Math.round((endDate.getTime() - startMs) / 60000))
  const iso = toLocalDateInputValue(startDate)

  let dayTag = null
  if (iso === todayIso) dayTag = 'Hôm nay'
  else if (iso === tomorrowIso) dayTag = 'Ngày mai'

  return {
    dayNum: String(startDate.getDate()).padStart(2, '0'),
    monthLabel: `Th${startDate.getMonth() + 1}`,
    timeRange: `${formatTimeVi(booking.startsAt)} – ${formatTimeVi(endDate.toISOString())}`,
    durationLabel: formatDurationShort(durationMins),
    dayTag,
  }
}

const getCompactAddress = (booking) =>
  [booking.addressLine, booking.ward, booking.city].filter(Boolean).join(', ')

const hasInlineBalanceFields = (booking) =>
  booking.balancePaid !== undefined ||
  booking.paymentSummary?.balancePaid !== undefined ||
  booking.balancePaymentStatus !== undefined ||
  booking.remainingAmountVnd !== undefined ||
  booking.grossCollectedVnd !== undefined

const resolveCompletedBalanceState = (booking, detailSnapshot) => {
  if (booking.status !== BOOKING_STATUS.COMPLETED) {
    return { hasUnpaidBalance: false, remainingAmount: 0 }
  }

  if (
    booking.balancePaid === false ||
    booking.paymentSummary?.balancePaid === false ||
    booking.balancePaymentStatus === 'UNPAID'
  ) {
    const remaining =
      booking.remainingAmountVnd ??
      booking.balanceAmountVnd ??
      (booking.grossCollectedVnd != null && booking.totalAmountVnd != null
        ? Math.max(0, Number(booking.totalAmountVnd) - Number(booking.grossCollectedVnd))
        : Math.max(
            0,
            Number(booking.totalAmountVnd || 0) - Number(booking.depositAmountVnd || 0)
          ))
    return {
      hasUnpaidBalance: Number(remaining) > 0,
      remainingAmount: Number(remaining || 0),
    }
  }

  if (
    booking.remainingAmountVnd != null &&
    Number(booking.remainingAmountVnd) > 0
  ) {
    return {
      hasUnpaidBalance: true,
      remainingAmount: Number(booking.remainingAmountVnd),
    }
  }

  if (
    booking.grossCollectedVnd != null &&
    booking.totalAmountVnd != null &&
    Number(booking.grossCollectedVnd) < Number(booking.totalAmountVnd)
  ) {
    return {
      hasUnpaidBalance: true,
      remainingAmount:
        Number(booking.totalAmountVnd) - Number(booking.grossCollectedVnd),
    }
  }

  if (
    booking.balancePaid === true ||
    booking.paymentSummary?.balancePaid === true
  ) {
    return { hasUnpaidBalance: false, remainingAmount: 0 }
  }

  if (detailSnapshot) {
    const balancePaid = detailSnapshot.paymentSummary?.balancePaid
    const paidAmount = Number(detailSnapshot.paymentSummary?.paidAmountVnd ?? 0)
    const remainingFromDetail =
      detailSnapshot.balanceAmountVnd ??
      Math.max(
        0,
        Number(detailSnapshot.totalAmountVnd ?? booking.totalAmountVnd ?? 0) -
          paidAmount
      )
    return {
      hasUnpaidBalance: balancePaid === false && Number(remainingFromDetail) > 0,
      remainingAmount: Number(remainingFromDetail || 0),
    }
  }

  return { hasUnpaidBalance: false, remainingAmount: 0 }
}

export const CustomerBookingsPage = () => {
  const location = useLocation()
  const navigate = useNavigate()
  const highlightBookingId = location.state?.highlightBookingId || null

  const [pageData, setPageData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 1,
  })
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [currentPage, setCurrentPage] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)
  const [loadedQueryKey, setLoadedQueryKey] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [cancellingBooking, setCancellingBooking] = useState(null)
  const [completedDetailsById, setCompletedDetailsById] = useState({})
  const [externalPendingDeposits, setExternalPendingDeposits] = useState([])
  const [openingChatBookingId, setOpeningChatBookingId] = useState(null)

  const trimmedKeyword = debouncedSearch.trim()
  const effectivePageSize = trimmedKeyword ? SEARCH_FETCH_SIZE : PAGE_SIZE
  const effectivePage = trimmedKeyword ? 0 : currentPage
  const queryKey = `${statusFilter}|${effectivePage}|${effectivePageSize}|${reloadTick}`
  const isLoading = loadedQueryKey !== queryKey

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput)
      setCurrentPage(0)
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  const loadBookings = () => {
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    let isMounted = true
    const fetchBookings = async () => {
      try {
        const res = await getMyCustomerBookings({
          status: statusFilter,
          page: effectivePage,
          size: effectivePageSize,
        })
        if (!isMounted) return
        setPageData(res.pageData)
        setErrorMessage('')
        setLoadedQueryKey(queryKey)
      } catch (error) {
        if (!isMounted) return
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải danh sách đơn đặt lịch.'
        )
        setLoadedQueryKey(queryKey)
      }
    }
    fetchBookings()
    return () => {
      isMounted = false
    }
  }, [statusFilter, effectivePage, effectivePageSize, queryKey])

  // Kiểm tra nhanh đơn chờ đặt cọc khi đang đứng ở tab trạng thái khác để không bỏ lỡ hạn 15 phút
  const shouldFetchExternalPendingDeposits =
    statusFilter !== 'ALL' && statusFilter !== BOOKING_STATUS.PENDING_DEPOSIT

  useEffect(() => {
    if (!shouldFetchExternalPendingDeposits) return undefined
    let isMounted = true
    getMyCustomerBookings({
      status: BOOKING_STATUS.PENDING_DEPOSIT,
      page: 0,
      size: 5,
    })
      .then((res) => {
        if (isMounted) {
          setExternalPendingDeposits(res.items || [])
        }
      })
      .catch(() => {
        // Không làm gián đoạn màn hình chính nếu lỗi thoáng qua
      })
    return () => {
      isMounted = false
    }
  }, [shouldFetchExternalPendingDeposits, reloadTick])

  // Đồng bộ danh sách tức thì qua STOMP /user/queue/notifications (chỉ poll dự phòng 60s khi mất WebSocket)
  useEffect(() => {
    let isMounted = true
    let inFlight = false

    const syncListSilently = async () => {
      if (inFlight || !isMounted) return
      if (
        typeof document !== 'undefined' &&
        document.visibilityState !== 'visible'
      ) {
        return
      }
      inFlight = true
      try {
        const res = await getMyCustomerBookings({
          status: statusFilter,
          page: effectivePage,
          size: effectivePageSize,
        })
        if (isMounted) {
          setPageData(res.pageData)
        }
      } catch {
        // Bỏ qua lỗi mạng thoáng qua
      } finally {
        inFlight = false
      }
    }

    const unsubscribeSocket = subscribeChatEvents({
      onNotification: (event) => {
        const entityType = event?.notification?.entityType
        if (entityType === 'BOOKING' || entityType === 'REFUND') {
          syncListSilently()
        }
      },
      onReconnect: () => {
        syncListSilently()
      },
    })

    const activeStatuses = new Set([
      BOOKING_STATUS.PENDING_PROVIDER,
      BOOKING_STATUS.PENDING_DEPOSIT,
      BOOKING_STATUS.CONFIRMED,
      BOOKING_STATUS.IN_PROGRESS,
    ])
    const hasActiveBooking = (pageData.items || []).some((item) =>
      activeStatuses.has(item.status)
    )

    const timer = hasActiveBooking
      ? setInterval(() => {
          if (!isChatSocketConnected()) {
            syncListSilently()
          }
        }, 60000)
      : null

    const handleTabReturn = () => {
      if (
        typeof document === 'undefined' ||
        document.visibilityState === 'visible'
      ) {
        syncListSilently()
      }
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleTabReturn)
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleTabReturn)
    }
    return () => {
      isMounted = false
      unsubscribeSocket()
      if (timer) clearInterval(timer)
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleTabReturn)
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleTabReturn)
      }
    }
  }, [pageData.items, statusFilter, effectivePage, effectivePageSize])

  // Bổ sung trạng thái thanh toán 70% cho các đơn Hoàn thành nếu DTO danh sách chưa đính kèm sẵn
  useEffect(() => {
    const completedToCheck = (pageData.items || []).filter(
      (item) =>
        item.status === BOOKING_STATUS.COMPLETED && !hasInlineBalanceFields(item)
    )
    if (completedToCheck.length === 0) return undefined

    let isMounted = true
    Promise.allSettled(
      completedToCheck.map((item) => getBookingDetail(item.id))
    ).then((results) => {
      if (!isMounted) return
      const nextMap = {}
      results.forEach((result, index) => {
        if (result.status === 'fulfilled' && result.value) {
          nextMap[completedToCheck[index].id] = result.value
        }
      })
      if (Object.keys(nextMap).length > 0) {
        setCompletedDetailsById((prev) => ({ ...prev, ...nextMap }))
      }
    })

    return () => {
      isMounted = false
    }
  }, [pageData.items, reloadTick])

  const handleConfirmCancel = async (bookingId, { version, reason }) => {
    try {
      const result = await cancelCustomerBooking(bookingId, { version, reason })
      setCancellingBooking(null)
      toast.success(result.message || 'Đã hủy đơn đặt lịch.')
      loadBookings()
    } catch (error) {
      const apiErr = error?.response?.data
      const code = apiErr?.code || error?.code
      if (code === 'DATA_CONFLICT' || error?.response?.status === 409) {
        toast.error(
          'Thông tin đơn đã được cập nhật. Đang tải lại dữ liệu...'
        )
        setCancellingBooking(null)
        loadBookings()
        return
      }
      toast.error(
        apiErr?.message || error?.message || 'Không thể hủy đơn đặt lịch.'
      )
    }
  }

  const handleOpenChat = async (booking) => {
    if (!booking?.providerId) {
      navigate(`/customer/bookings/${booking.id}`)
      return
    }
    setOpeningChatBookingId(booking.id)
    try {
      const conversation = await openCustomerConversation({
        providerId: booking.providerId,
        bookingId: booking.id,
      })
      navigate(`/customer/messages/${conversation.id}`, {
        state: {
          bookingContext: {
            bookingId: booking.id,
            bookingCode: booking.bookingCode || '',
          },
        },
      })
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể mở cuộc trò chuyện với nhà cung cấp lúc này.'
      )
    } finally {
      setOpeningChatBookingId(null)
    }
  }

  const { todayIso, tomorrowIso } = useMemo(() => {
    const today = new Date()
    const tomorrow = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + 1
    )
    return {
      todayIso: toLocalDateInputValue(today),
      tomorrowIso: toLocalDateInputValue(tomorrow),
    }
  }, [])

  const rawBookings = useMemo(() => pageData.items || [], [pageData.items])

  const filteredBookings = useMemo(() => {
    const baseList =
      statusFilter === BOOKING_STATUS.PENDING_DEPOSIT
        ? rawBookings.filter((item) => !isDepositExpiredBooking(item, nowMs))
        : rawBookings
    if (!trimmedKeyword) return baseList
    const kw = trimmedKeyword.toLowerCase()
    return baseList.filter((item) => {
      return (
        (item.bookingCode || '').toLowerCase().includes(kw) ||
        (item.serviceTitle || '').toLowerCase().includes(kw) ||
        (item.providerName || '').toLowerCase().includes(kw) ||
        (item.addressLine || '').toLowerCase().includes(kw) ||
        (item.ward || '').toLowerCase().includes(kw) ||
        (item.city || '').toLowerCase().includes(kw)
      )
    })
  }, [rawBookings, trimmedKeyword, statusFilter, nowMs])

  const pendingDepositList = useMemo(() => {
    const source = shouldFetchExternalPendingDeposits
      ? externalPendingDeposits
      : rawBookings.filter((b) => b.status === BOOKING_STATUS.PENDING_DEPOSIT)
    return [...source]
      .filter((b) => isDepositStillPayable(b, nowMs))
      .sort((a, b) => {
        const aDue = a.depositDueAt ? new Date(a.depositDueAt).getTime() : Number.MAX_SAFE_INTEGER
        const bDue = b.depositDueAt ? new Date(b.depositDueAt).getTime() : Number.MAX_SAFE_INTEGER
        return aDue - bDue
      })
  }, [
    shouldFetchExternalPendingDeposits,
    externalPendingDeposits,
    rawBookings,
    nowMs,
  ])

  const unpaidCompletedEntries = useMemo(() => {
    return rawBookings
      .map((booking) => ({
        booking,
        balanceState: resolveCompletedBalanceState(
          booking,
          completedDetailsById[booking.id]
        ),
      }))
      .filter((entry) => entry.balanceState.hasUnpaidBalance)
  }, [rawBookings, completedDetailsById])

  const firstPendingDeposit = pendingDepositList[0] || null
  const firstPendingDepositCountdown = firstPendingDeposit?.depositDueAt
    ? getCountdownMeta(
        firstPendingDeposit.depositDueAt,
        nowMs,
        'Còn',
        'Sắp hết hạn cọc'
      )
    : null

  const firstUnpaidEntry = unpaidCompletedEntries[0] || null
  const totalUnpaidBalanceVnd = unpaidCompletedEntries.reduce(
    (sum, entry) => sum + Number(entry.balanceState.remainingAmount || 0),
    0
  )

  const isSecondarySelected = SECONDARY_STATUS_KEYS.has(statusFilter)

  return (
    <div className="flex-1 py-10 font-sans">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Header */}
        <div className="nestify-section-enter flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-ink">
              Đơn đặt của tôi
            </h1>
            <p className="mt-1 text-sm text-neutral-600">
              Theo dõi tiến độ lịch hẹn, đặt cọc giữ chỗ, trao đổi trực tiếp và đánh giá dịch vụ.
            </p>
          </div>

          <Button
            type="button"
            variant="primary"
            size="md"
            leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
            onClick={() => navigate('/booking/new')}
          >
            Đặt lịch mới
          </Button>
        </div>

        {/* Urgent Action Banners (Grab / Shopee / Airbnb pattern) */}
        {(firstPendingDeposit || firstUnpaidEntry) && (
          <div className="nestify-section-enter space-y-3">
            {firstPendingDeposit && (
              <div
                role="status"
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3.5 sm:px-5 shadow-xs"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-amber-950">
                        {pendingDepositList.length > 1
                          ? `Bạn có ${pendingDepositList.length} đơn đang chờ đặt cọc 30%`
                          : 'Đơn đã được đối tác tiếp nhận — cần đặt cọc 30% để giữ lịch'}
                      </p>
                      {firstPendingDepositCountdown && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                            firstPendingDepositCountdown.urgent ||
                            firstPendingDepositCountdown.expired
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-200/80 text-amber-950'
                          }`}
                        >
                          <Timer className="h-3 w-3" aria-hidden="true" />
                          {firstPendingDepositCountdown.text}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-amber-900/90 truncate">
                      <span className="font-mono font-semibold">
                        {firstPendingDeposit.bookingCode}
                      </span>{' '}
                      · {firstPendingDeposit.serviceTitle}
                      {firstPendingDeposit.depositAmountVnd != null && (
                        <>
                          {' '}
                          · Cọc:{' '}
                          <strong className="tabular-nums">
                            {formatVnd(firstPendingDeposit.depositAmountVnd)}
                          </strong>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                  onClick={() =>
                    navigate(`/customer/bookings/${firstPendingDeposit.id}#deposit`)
                  }
                  className="shrink-0 bg-amber-600 hover:bg-amber-700 shadow-none"
                >
                  Thanh toán cọc ngay
                </Button>
              </div>
            )}

            {firstUnpaidEntry && (
              <div
                role="status"
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-3.5 sm:px-5 shadow-xs"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
                    <CreditCard className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-bold text-rose-950">
                      {unpaidCompletedEntries.length > 1
                        ? `Bạn có ${unpaidCompletedEntries.length} đơn hoàn thành chưa thanh toán 70% còn lại (${formatVnd(totalUnpaidBalanceVnd)})`
                        : `Đơn ${firstUnpaidEntry.booking.bookingCode} đã hoàn thành — còn thanh toán ${formatVnd(firstUnpaidEntry.balanceState.remainingAmount)}`}
                    </p>
                    <p className="text-xs text-rose-900/85">
                      Vui lòng hoàn tất phần còn lại trong vòng 24 giờ sau khi hoàn thành để không bị tạm khóa đặt đơn mới.
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                  onClick={() =>
                    navigate(
                      `/customer/bookings/${firstUnpaidEntry.booking.id}#balance`
                    )
                  }
                  className="shrink-0 bg-rose-600 hover:bg-rose-700 shadow-none"
                >
                  Thanh toán 70% ngay
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Thanh lọc trạng thái + Ô tìm kiếm gọn cân đối */}
        <div className="nestify-card nestify-section-enter p-4 sm:px-5 sm:py-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <SlidingTabs
              items={PRIMARY_STATUS_TABS}
              value={isSecondarySelected ? '' : statusFilter}
              onChange={(key) => {
                setStatusFilter(key)
                setCurrentPage(0)
              }}
              variant="underline"
              ariaLabel="Lọc theo trạng thái đơn đặt"
              className="border-b-0 flex-1 min-w-0"
            />

            <div className="w-full sm:w-44 shrink-0">
              <Select
                aria-label="Lọc trạng thái khác"
                value={isSecondarySelected ? statusFilter : ''}
                onChange={(e) => {
                  setStatusFilter(e.target.value || 'ALL')
                  setCurrentPage(0)
                }}
                className={`h-9 text-xs ${
                  isSecondarySelected
                    ? 'border-primary-500 text-ink font-semibold'
                    : ''
                }`}
              >
                <option value="">Trạng thái khác</option>
                {SECONDARY_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2.5 border-t border-[#edf3fc]">
            <div className="flex-1 max-w-md">
              <Input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm mã đơn (BK-...), dịch vụ, tên nhà cung cấp..."
                aria-label="Tìm kiếm đơn đặt lịch"
                leftIcon={
                  <Search
                    className="w-4 h-4 text-primary-500/75"
                    aria-hidden="true"
                  />
                }
                rightIcon={
                  searchInput ? (
                    <button
                      type="button"
                      onClick={() => setSearchInput('')}
                      aria-label="Xóa từ khóa tìm kiếm"
                      className="text-neutral-400 hover:text-ink cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : null
                }
              />
            </div>

            {!isLoading && !errorMessage && (
              <p className="text-xs text-neutral-500 tabular-nums shrink-0">
                {trimmedKeyword ? (
                  <>
                    Tìm thấy{' '}
                    <strong className="text-ink">
                      {filteredBookings.length}
                    </strong>{' '}
                    đơn phù hợp
                  </>
                ) : (
                  <>
                    Tổng{' '}
                    <strong className="text-ink">
                      {pageData.totalElements}
                    </strong>{' '}
                    đơn đặt lịch
                  </>
                )}
              </p>
            )}
          </div>
        </div>

        {/* Nội dung danh sách */}
        {errorMessage ? (
          <div className="nestify-card nestify-section-enter p-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
            <p className="text-sm text-neutral-700">{errorMessage}</p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={loadBookings}
            >
              Thử lại
            </Button>
          </div>
        ) : isLoading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="nestify-card h-36 animate-pulse"
              />
            ))}
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="nestify-card nestify-section-enter">
            <EmptyState
              title={
                trimmedKeyword
                  ? `Không tìm thấy đơn nào khớp "${trimmedKeyword}"`
                  : 'Chưa có đơn đặt lịch nào'
              }
              description={
                trimmedKeyword
                  ? 'Hãy thử kiểm tra lại mã đơn hoặc xóa từ khóa để xem toàn bộ danh sách.'
                  : 'Các đơn dịch vụ bạn đã đặt sẽ được hiển thị tại đây.'
              }
              action={
                trimmedKeyword ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setSearchInput('')}
                  >
                    Xóa tìm kiếm
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => navigate('/services')}
                  >
                    Khám phá dịch vụ
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <div key={`${statusFilter}-${effectivePage}-${trimmedKeyword}`} className="space-y-4">
            {filteredBookings.map((booking, index) => {
              const isDepositTimeout = isDepositExpiredBooking(booking, nowMs)
              const policy = evaluateCancellationPolicy(booking, new Date(nowMs))
              const providerCountdown =
                booking.status === BOOKING_STATUS.PENDING_PROVIDER
                  ? getCountdownMeta(
                      booking.requestExpiresAt,
                      nowMs,
                      'Đối tác phản hồi trong',
                      'Đã hết hạn phản hồi'
                    )
                  : null
              const depositCountdown =
                booking.status === BOOKING_STATUS.PENDING_DEPOSIT &&
                !isDepositTimeout
                  ? getCountdownMeta(
                      booking.depositDueAt,
                      nowMs,
                      'Đặt cọc trong',
                      'Đã hết hạn đặt cọc'
                    )
                  : null
              const activeCountdown = depositCountdown || providerCountdown

              const isHighlighted =
                highlightBookingId &&
                String(highlightBookingId) === String(booking.id)
              const balanceState = resolveCompletedBalanceState(
                booking,
                completedDetailsById[booking.id]
              )
              const schedule = getScheduleTileMeta(booking, todayIso, tomorrowIso)
              const leftBorderClass = isDepositTimeout
                ? 'border-l-rose-300'
                : STATUS_LEFT_BORDER[booking.status] || 'border-l-primary-500'
              const compactAddress = getCompactAddress(booking)
              const isChatLoading = openingChatBookingId === booking.id

              return (
                <StaggerItem key={booking.id} index={index}>
                  <SpotlightCard
                    as="article"
                    className={`border-l-4 ${leftBorderClass} p-5 sm:p-6 transition-shadow ${
                      isHighlighted
                        ? 'is-active !border-primary-400 ring-2 ring-primary-500/20'
                        : ''
                    }`}
                  >
                    <div className="flex flex-col md:flex-row gap-4 sm:gap-5">
                      {/* Cột trái: Ô lịch hẹn nổi bật (Date/Time Tile) đồng bộ ngôn ngữ ProviderBookingsPage */}
                      <div className="flex md:flex-col items-center md:items-center justify-between md:justify-center gap-3 md:gap-1.5 rounded-xl border border-[#e1ebf7] bg-[#f7faff] px-4 py-3 md:w-[116px] md:px-3 md:py-3.5 shrink-0 text-center">
                        <div className="flex md:flex-col items-baseline md:items-center gap-1.5 md:gap-0">
                          <span className="font-display text-2xl font-bold leading-none text-ink tabular-nums">
                            {schedule.dayNum}
                          </span>
                          <span className="text-xs font-semibold uppercase tracking-wide text-primary-700">
                            {schedule.monthLabel}
                          </span>
                        </div>

                        {schedule.dayTag && (
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              schedule.dayTag === 'Hôm nay'
                                ? 'bg-primary-600 text-white'
                                : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {schedule.dayTag}
                          </span>
                        )}

                        <div className="flex flex-col items-end md:items-center gap-0.5">
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink tabular-nums whitespace-nowrap">
                            <Clock
                              className="h-3 w-3 text-primary-500 shrink-0 hidden sm:inline"
                              aria-hidden="true"
                            />
                            {schedule.timeRange}
                          </span>
                          {schedule.durationLabel && (
                            <span className="text-[11px] font-medium text-neutral-500 tabular-nums">
                              {schedule.durationLabel}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Cột giữa + phải: Thông tin đơn, giá & hành động */}
                      <div className="flex-1 min-w-0 flex flex-col justify-between gap-4">
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-neutral-600 tabular-nums">
                                {booking.bookingCode}
                              </span>
                              <StatusBadge
                                status={
                                  isDepositTimeout
                                    ? BOOKING_STATUS.EXPIRED
                                    : booking.status
                                }
                                customLabel={
                                  isDepositTimeout ? 'Hết hạn đặt cọc' : ''
                                }
                                className={
                                  isDepositTimeout
                                    ? '!text-red-600 [&>svg]:!text-red-600'
                                    : ''
                                }
                              />
                              {activeCountdown && (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                                    activeCountdown.urgent ||
                                    activeCountdown.expired
                                      ? 'bg-red-50 text-red-700 border border-red-200'
                                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                                  }`}
                                >
                                  <Timer className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  {activeCountdown.text}
                                </span>
                              )}
                            </div>

                            <h2 className="text-base font-bold text-ink leading-snug">
                              <Link
                                to={`/customer/bookings/${booking.id}`}
                                className="hover:text-primary-600 transition-colors"
                              >
                                {booking.serviceTitle}
                              </Link>
                            </h2>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600">
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <Store
                                  className="h-3.5 w-3.5 shrink-0 text-primary-500/80"
                                  aria-hidden="true"
                                />
                                {booking.providerId ? (
                                  <Link
                                    to={`/providers/${booking.providerId}`}
                                    className="truncate font-medium text-neutral-700 hover:text-primary-600 transition-colors"
                                  >
                                    {booking.providerName || '—'}
                                  </Link>
                                ) : (
                                  <strong className="font-medium text-neutral-700">
                                    {booking.providerName || '—'}
                                  </strong>
                                )}
                              </span>

                              {compactAddress && (
                                <span className="inline-flex items-center gap-1 min-w-0 text-neutral-500">
                                  <MapPin
                                    className="h-3.5 w-3.5 shrink-0 text-neutral-400"
                                    aria-hidden="true"
                                  />
                                  <span className="truncate max-w-[320px]">
                                    {compactAddress}
                                  </span>
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="sm:text-right shrink-0 space-y-0.5">
                            <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">
                              Tổng giá trị
                            </p>
                            <p className="text-lg font-bold text-ink tabular-nums">
                              {formatVnd(booking.totalAmountVnd)}
                            </p>
                            {booking.depositAmountVnd != null && (
                              <p className="text-xs text-neutral-500 tabular-nums">
                                Cọc 30%: {formatVnd(booking.depositAmountVnd)}
                              </p>
                            )}
                            {balanceState.hasUnpaidBalance && (
                              <p className="text-xs font-semibold text-red-600 tabular-nums">
                                Còn lại: {formatVnd(balanceState.remainingAmount)}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Hàng nút thao tác nhanh */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf3fc] pt-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {isDepositStillPayable(booking, nowMs) && (
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                leftIcon={
                                  <CreditCard className="w-4 h-4" aria-hidden="true" />
                                }
                                onClick={() =>
                                  navigate(`/customer/bookings/${booking.id}#deposit`)
                                }
                              >
                                Thanh toán cọc
                              </Button>
                            )}

                            {balanceState.hasUnpaidBalance && (
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                leftIcon={
                                  <CreditCard className="w-4 h-4" aria-hidden="true" />
                                }
                                onClick={() =>
                                  navigate(`/customer/bookings/${booking.id}#balance`)
                                }
                              >
                                Thanh toán 70%
                              </Button>
                            )}

                            {booking.status === BOOKING_STATUS.COMPLETED && (
                              <Button
                                type="button"
                                variant={
                                  balanceState.hasUnpaidBalance
                                    ? 'secondary'
                                    : 'primary'
                                }
                                size="sm"
                                leftIcon={<Star className="w-4 h-4" aria-hidden="true" />}
                                onClick={() =>
                                  navigate(`/customer/bookings/${booking.id}#review`)
                                }
                              >
                                Đánh giá
                              </Button>
                            )}

                            {booking.providerId && (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={isChatLoading}
                                leftIcon={
                                  isChatLoading ? (
                                    <Loader2
                                      className="w-4 h-4 animate-spin"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <MessageCircle
                                      className="w-4 h-4"
                                      aria-hidden="true"
                                    />
                                  )
                                }
                                onClick={() => handleOpenChat(booking)}
                              >
                                Nhắn tin
                              </Button>
                            )}

                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              leftIcon={<Eye className="w-4 h-4" aria-hidden="true" />}
                              onClick={() => navigate(`/customer/bookings/${booking.id}`)}
                            >
                              Chi tiết
                            </Button>
                          </div>

                          {policy.canCancel &&
                            !isDepositTimeout &&
                            !activeCountdown?.expired && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              leftIcon={<Ban className="w-4 h-4" aria-hidden="true" />}
                              onClick={() => setCancellingBooking(booking)}
                              className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            >
                              Hủy đơn
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </SpotlightCard>
                </StaggerItem>
              )
            })}

            {!trimmedKeyword && pageData.totalPages > 1 && (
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
        )}
      </div>

      <CancelBookingModal
        isOpen={Boolean(cancellingBooking)}
        booking={cancellingBooking}
        onClose={() => setCancellingBooking(null)}
        onConfirmCancel={handleConfirmCancel}
      />
    </div>
  )
}

export default CustomerBookingsPage
