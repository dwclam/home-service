import { useState, useEffect, useMemo, useRef } from 'react'
import { useParams, useLocation, Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  Calendar,
  Clock,
  MapPin,
  User,
  Phone,
  AlertTriangle,
  ArrowLeft,
  AlertCircle,
  Check,
  CheckCircle2,
  XCircle,
  Loader2,
  X,
  CreditCard,
  Building,
  History,
  LifeBuoy,
  MessageCircle,
  TimerOff,
} from 'lucide-react'

import {
  getBookingDetail,
  cancelBooking,
  evaluateCancellationPolicy,
} from '../../features/booking/api'
import {
  clearBalanceRequestKey,
  clearDepositRequestKey,
  createBalancePayment,
  createDepositPayment,
  getCustomerBookingPayments,
  getOrCreateBalanceRequestKey,
  getOrCreateDepositRequestKey,
  resetBalanceRequestKey,
  resetDepositRequestKey,
} from '../../features/payment/customerPaymentApi'
import { BookingPaymentsPanel } from '../../features/payment/components/BookingPaymentsPanel'
import { openCustomerConversation } from '../../features/chat/customerChatApi'
import {
  isChatSocketConnected,
  subscribeChatEvents,
} from '../../lib/chatSocket'
import { BookingReviewSection } from '../../features/review/components/BookingReviewSection'
import {
  BOOKING_STATUS_CONFIG,
  ACTOR_TYPE_LABELS,
} from '../../constants/status'
import { Button } from '../../components/ui/Button'
import { FormField } from '../../components/ui/FormField'
import { StatusText } from '../../components/ui/StatusText'
import {
  SpotlightCard,
  CountUpVnd,
} from '../../components/motion/MotionPrimitives'
import { formatDateTimeVi } from '../../lib/date'

const BOOKING_PROGRESS_STAGES = [
  { key: 'PENDING_PROVIDER', label: 'Chờ xác nhận' },
  { key: 'PENDING_DEPOSIT', label: 'Chờ đặt cọc' },
  { key: 'CONFIRMED', label: 'Đã xác nhận' },
  { key: 'IN_PROGRESS', label: 'Đang thực hiện' },
  { key: 'COMPLETED', label: 'Hoàn thành' },
]

const DEPOSIT_EXPIRED_STAGES = [
  { key: 'PENDING_PROVIDER', label: 'Chờ xác nhận' },
  { key: 'PENDING_DEPOSIT', label: 'Chờ đặt cọc' },
  { key: 'DEPOSIT_EXPIRED', label: 'Hết hạn đặt cọc' },
]

const STATUS_BADGE_MAP = {
  PENDING_PROVIDER: {
    label: 'Đang chờ thợ xác nhận',
    tone: 'warning',
    icon: Clock,
  },
  PENDING_DEPOSIT: {
    label: 'Chờ đặt cọc',
    tone: 'warning',
    icon: Clock,
  },
  CONFIRMED: {
    label: 'Đã xác nhận',
    tone: 'info',
    icon: CheckCircle2,
  },
  IN_PROGRESS: {
    label: 'Đang thực hiện',
    tone: 'primary',
    icon: Loader2,
    spin: true,
  },
  WAITING_CONFIRMATION: {
    label: 'Chờ xác nhận hoàn thành',
    tone: 'info',
    icon: Clock,
  },
  COMPLETED: {
    label: 'Hoàn thành',
    tone: 'success',
    icon: CheckCircle2,
  },
  CANCELLED: {
    label: 'Đã hủy',
    tone: 'neutral',
    icon: XCircle,
  },
  REJECTED: {
    label: 'Đã từ chối',
    tone: 'danger',
    icon: XCircle,
  },
  EXPIRED: {
    label: 'Đã hết hạn',
    tone: 'neutral',
    icon: Clock,
  },
}

const getStatusBadge = (status) => {
  return (
    STATUS_BADGE_MAP[status] || {
      label: 'Đang cập nhật',
      tone: 'neutral',
      icon: Clock,
    }
  )
}

const formatDateTime = (isoStr) => formatDateTimeVi(isoStr, '-')

const calculateRemainingSeconds = (targetIso, status) => {
  if (!targetIso || status !== 'PENDING_PROVIDER') return 0
  try {
    return Math.max(0, Math.floor((new Date(targetIso).getTime() - Date.now()) / 1000))
  } catch {
    return 0
  }
}

export const BookingDetailPage = () => {
  const { bookingId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()

  const [booking, setBooking] = useState(location.state?.booking || null)
  const [isLoading, setIsLoading] = useState(!location.state?.booking)
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [isCancelling, setIsCancelling] = useState(false)
  const [isOpeningChat, setIsOpeningChat] = useState(false)
  const [isCreatingPayment, setIsCreatingPayment] = useState(false)
  const [depositNowMs, setDepositNowMs] = useState(() => Date.now())
  const [bookingPayments, setBookingPayments] = useState(null)
  const [paymentsError, setPaymentsError] = useState('')
  const [paymentsReloadTick, setPaymentsReloadTick] = useState(0)
  const [loadedPaymentsKey, setLoadedPaymentsKey] = useState('')

  const depositExpiredRefreshedRef = useRef(false)

  const paymentsQueryKey = bookingId ? `${bookingId}|${paymentsReloadTick}` : ''
  const isLoadingPayments =
    Boolean(bookingId) && loadedPaymentsKey !== paymentsQueryKey

  const handleRefreshPayments = () => {
    setPaymentsReloadTick((prev) => prev + 1)
  }

  const isCompleted = booking?.status === 'COMPLETED'
  const canPayBalance =
    isCompleted &&
    booking?.paymentSummary?.depositPaid === true &&
    booking?.paymentSummary?.balancePaid === false
  const isFullyPaid =
    isCompleted &&
    booking?.paymentSummary?.depositPaid === true &&
    booking?.paymentSummary?.balancePaid === true
  const balanceDueMs =
    canPayBalance && booking?.balanceDueAt
      ? new Date(booking.balanceDueAt).getTime()
      : Number.NaN
  const isBalanceOverdue =
    canPayBalance && !Number.isNaN(balanceDueMs) && balanceDueMs < depositNowMs

  // Tải thông tin đơn hàng
  useEffect(() => {
    depositExpiredRefreshedRef.current = false
    let isMounted = true
    const fetchBooking = async () => {
      try {
        const data = await getBookingDetail(bookingId)
        if (isMounted) {
          setDepositNowMs(Date.now())
          setBooking(data)
        }
      } catch (error) {
        console.warn('Lỗi lấy thông tin đơn:', error)
        if (isMounted) {
          toast.error('Không tìm thấy thông tin đơn đặt lịch.')
        }
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    fetchBooking()
    return () => {
      isMounted = false
    }
  }, [bookingId])

  // Đồng bộ trạng thái tức thì qua STOMP /user/queue/notifications (chỉ poll dự phòng 45s nếu mất WebSocket)
  useEffect(() => {
    const activeStatuses = new Set([
      'PENDING_PROVIDER',
      'PENDING_DEPOSIT',
      'CONFIRMED',
      'IN_PROGRESS',
    ])
    if (!bookingId || !booking?.status || !activeStatuses.has(booking.status)) {
      return undefined
    }

    let isMounted = true
    let inFlight = false
    const currentStatus = booking.status
    const currentVersion = booking.version

    const syncSilently = async () => {
      if (inFlight || !isMounted) return
      if (
        typeof document !== 'undefined' &&
        document.visibilityState !== 'visible'
      ) {
        return
      }
      inFlight = true
      try {
        const fresh = await getBookingDetail(bookingId)
        if (!isMounted || !fresh) return
        setDepositNowMs(Date.now())
        setBooking(fresh)
        if (
          fresh.status !== currentStatus ||
          fresh.version !== currentVersion
        ) {
          setPaymentsReloadTick((prev) => prev + 1)
        }
      } catch {
        // Bỏ qua lỗi mạng thoáng qua khi đồng bộ ngầm
      } finally {
        inFlight = false
      }
    }

    const unsubscribeSocket = subscribeChatEvents({
      onNotification: (event) => {
        const notif = event?.notification
        if (
          notif?.entityType === 'BOOKING' &&
          String(notif?.entityId) === String(bookingId)
        ) {
          syncSilently()
        } else if (notif?.entityType === 'REFUND') {
          syncSilently()
        }
      },
      onReconnect: () => {
        syncSilently()
      },
    })

    const timer = setInterval(() => {
      if (!isChatSocketConnected()) {
        syncSilently()
      }
    }, 45000)

    const handleTabReturn = () => {
      if (
        typeof document === 'undefined' ||
        document.visibilityState === 'visible'
      ) {
        syncSilently()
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
      clearInterval(timer)
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleTabReturn)
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleTabReturn)
      }
    }
  }, [bookingId, booking?.status, booking?.version])

  // Tải lịch sử thanh toán & hoàn tiền của đơn độc lập (không làm trắng trang nếu lỗi phụ)
  useEffect(() => {
    if (!bookingId) return undefined

    const controller = new AbortController()
    let isActive = true

    getCustomerBookingPayments(bookingId, controller.signal)
      .then((data) => {
        if (!isActive) return
        setBookingPayments(data)
        setPaymentsError('')
        setLoadedPaymentsKey(paymentsQueryKey)
      })
      .catch((error) => {
        const aborted =
          error?.code === 'ERR_CANCELED' ||
          error?.name === 'CanceledError' ||
          error?.name === 'AbortError'
        if (!isActive || aborted) return
        setPaymentsError(
          error?.response?.data?.message ||
            'Không thể tải lịch sử thanh toán của đơn đặt lịch.'
        )
        setLoadedPaymentsKey(paymentsQueryKey)
      })

    return () => {
      isActive = false
      controller.abort()
    }
  }, [bookingId, paymentsQueryKey])

  // Cuộn mượt đến mục đánh giá khi điều hướng với #review
  useEffect(() => {
    if (!isLoading && booking?.status === 'COMPLETED' && location.hash === '#review') {
      const reviewEl = document.getElementById('review')
      if (reviewEl) {
        reviewEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }
  }, [isLoading, booking?.status, location.hash])

  // Cuộn mượt đến khối thanh toán cọc khi điều hướng với #deposit
  useEffect(() => {
    if (!isLoading && booking?.status === 'PENDING_DEPOSIT' && location.hash === '#deposit') {
      const depositEl = document.getElementById('deposit')
      if (depositEl) {
        depositEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }
  }, [isLoading, booking?.status, location.hash])

  // Cuộn mượt đến khối thanh toán 70% còn lại khi điều hướng với #balance
  useEffect(() => {
    if (!isLoading && canPayBalance && location.hash === '#balance') {
      const balanceEl = document.getElementById('balance')
      if (balanceEl) {
        balanceEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }
  }, [isLoading, canPayBalance, location.hash])

  // Đóng Modal hủy đơn bằng phím Escape khi không đang gửi yêu cầu
  useEffect(() => {
    if (!cancelModalOpen) return

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isCancelling) {
        setCancelModalOpen(false)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [cancelModalOpen, isCancelling])

  // Đếm ngược thời gian phản hồi của nhà cung cấp (requestExpiresAt)
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    calculateRemainingSeconds(
      location.state?.booking?.requestExpiresAt,
      location.state?.booking?.status
    )
  )

  useEffect(() => {
    if (!booking?.requestExpiresAt || booking.status !== 'PENDING_PROVIDER') {
      return
    }

    const updateRemaining = () => {
      const expires = new Date(booking.requestExpiresAt).getTime()
      return Math.max(0, Math.floor((expires - Date.now()) / 1000))
    }

    const initFrame = requestAnimationFrame(() => {
      setRemainingSeconds(updateRemaining())
    })

    const timer = setInterval(() => {
      setRemainingSeconds(() => {
        const diff = updateRemaining()
        if (diff <= 0) {
          clearInterval(timer)
          return 0
        }
        return diff
      })
    }, 1000)

    return () => {
      cancelAnimationFrame(initFrame)
      clearInterval(timer)
    }
  }, [booking?.requestExpiresAt, booking?.status])

  const countdownFormatted = useMemo(() => {
    const minutes = Math.floor(remainingSeconds / 60)
    const seconds = remainingSeconds % 60
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }, [remainingSeconds])

  // Đếm ngược thời hạn đặt cọc 30% (depositDueAt)
  const depositDueMs =
    booking?.depositDueAt && booking?.status === 'PENDING_DEPOSIT'
      ? new Date(booking.depositDueAt).getTime()
      : Number.NaN
  const depositRemainingSeconds = Number.isNaN(depositDueMs)
    ? 0
    : Math.max(0, Math.floor((depositDueMs - depositNowMs) / 1000))

  const isDepositExpired =
    booking?.status === 'PENDING_DEPOSIT' &&
    Boolean(booking?.depositDueAt) &&
    depositRemainingSeconds <= 0

  useEffect(() => {
    if (!booking?.depositDueAt || booking.status !== 'PENDING_DEPOSIT') {
      return
    }
    const dueMs = new Date(booking.depositDueAt).getTime()
    if (Number.isNaN(dueMs)) return

    const timer = setInterval(() => {
      const current = Date.now()
      setDepositNowMs(current)
      if (dueMs - current <= 0) {
        clearInterval(timer)
      }
    }, 1000)

    return () => clearInterval(timer)
  }, [booking?.depositDueAt, booking?.status])

  // Tự gọi lại chi tiết đơn 1 lần khi đồng hồ đặt cọc về 00:00 để cập nhật trạng thái thực tế
  useEffect(() => {
    if (!isDepositExpired || !booking?.id || depositExpiredRefreshedRef.current) {
      return
    }
    depositExpiredRefreshedRef.current = true
    let isMounted = true
    getBookingDetail(booking.id)
      .then((fresh) => {
        if (isMounted && fresh) {
          setBooking(fresh)
          setPaymentsReloadTick((prev) => prev + 1)
        }
      })
      .catch(() => {
        // Bỏ qua lỗi phụ khi tải lại sau khi hết hạn cọc
      })
    return () => {
      isMounted = false
    }
  }, [isDepositExpired, booking?.id])

  const depositCountdownFormatted = useMemo(() => {
    const minutes = Math.floor(depositRemainingSeconds / 60)
    const seconds = depositRemainingSeconds % 60
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }, [depositRemainingSeconds])

  // Khởi tạo lượt thanh toán cọc 30% qua VNPay
  const handlePayDeposit = async () => {
    if (!booking || isCreatingPayment || isDepositExpired) return
    setIsCreatingPayment(true)
    try {
      const clientRequestKey = getOrCreateDepositRequestKey(booking.id)
      const data = await createDepositPayment(booking.id, clientRequestKey)

      if (data?.paymentUrl) {
        window.location.assign(data.paymentUrl)
        return
      }

      resetDepositRequestKey(booking.id)
      if (data?.id) {
        navigate(`/payments/result?paymentId=${data.id}`)
        return
      }

      toast.error('Không thể khởi tạo thanh toán lúc này.')
    } catch (error) {
      const status = error?.response?.status
      const errorData = error?.response?.data
      const code = errorData?.code
      const message = errorData?.message

      if (
        status === 409 &&
        code === 'PAYMENT_IN_PROGRESS' &&
        errorData?.existingPaymentId
      ) {
        toast('Đơn đang có giao dịch chờ xác minh.')
        navigate(`/payments/result?paymentId=${errorData.existingPaymentId}`)
        return
      }

      if (
        status === 409 &&
        (code === 'BOOKING_EXPIRED' || code === 'BOOKING_NOT_PAYABLE')
      ) {
        clearDepositRequestKey(booking.id)
        toast.error(
          message || 'Đơn đặt lịch không còn trong trạng thái chờ thanh toán cọc.'
        )
        try {
          const fresh = await getBookingDetail(booking.id)
          setDepositNowMs(Date.now())
          setBooking(fresh)
          handleRefreshPayments()
        } catch {
          // Bỏ qua lỗi phụ khi tải lại
        }
        return
      }

      if (status === 409 && code === 'IDEMPOTENCY_KEY_CONFLICT') {
        resetDepositRequestKey(booking.id)
        toast.error(
          message || 'Khóa yêu cầu thanh toán bị trùng. Vui lòng thử lại.'
        )
        return
      }

      if (status === 503 && code === 'PAYMENT_GATEWAY_DISABLED') {
        toast.error(
          'Cổng thanh toán VNPay hiện đang tạm bảo trì. Vui lòng thử lại sau.'
        )
        return
      }

      toast.error(message || 'Không thể khởi tạo thanh toán lúc này.')
    } finally {
      setIsCreatingPayment(false)
    }
  }

  // Khởi tạo lượt thanh toán phần còn lại 70% qua VNPay (vẫn cho phép khi đã quá balanceDueAt)
  const handlePayBalance = async () => {
    if (!booking || isCreatingPayment || !canPayBalance) return
    setIsCreatingPayment(true)
    try {
      const clientRequestKey = getOrCreateBalanceRequestKey(booking.id)
      const data = await createBalancePayment(booking.id, clientRequestKey)

      if (data?.paymentUrl) {
        window.location.assign(data.paymentUrl)
        return
      }

      resetBalanceRequestKey(booking.id)
      if (data?.id) {
        navigate(`/payments/result?paymentId=${data.id}`)
        return
      }

      toast.error('Không thể khởi tạo thanh toán phần còn lại lúc này.')
    } catch (error) {
      const status = error?.response?.status
      const errorData = error?.response?.data
      const code = errorData?.code
      const message = errorData?.message

      if (
        status === 409 &&
        code === 'PAYMENT_IN_PROGRESS' &&
        errorData?.existingPaymentId
      ) {
        toast('Đơn đang có giao dịch chờ xác minh.')
        navigate(`/payments/result?paymentId=${errorData.existingPaymentId}`)
        return
      }

      if (status === 409 && code === 'BOOKING_NOT_PAYABLE') {
        clearBalanceRequestKey(booking.id)
        toast.error(
          message ||
            'Đơn hàng không còn ở trạng thái cần thanh toán phần còn lại.'
        )
        try {
          const fresh = await getBookingDetail(booking.id)
          setDepositNowMs(Date.now())
          setBooking(fresh)
          handleRefreshPayments()
        } catch {
          // Bỏ qua lỗi phụ khi tải lại
        }
        return
      }

      if (status === 409 && code === 'IDEMPOTENCY_KEY_CONFLICT') {
        resetBalanceRequestKey(booking.id)
        toast.error(
          message || 'Khóa yêu cầu thanh toán bị trùng. Vui lòng thử lại.'
        )
        return
      }

      if (status === 503 && code === 'PAYMENT_GATEWAY_DISABLED') {
        toast.error(
          'Cổng thanh toán VNPay hiện đang tạm bảo trì. Vui lòng thử lại sau.'
        )
        return
      }

      toast.error(
        message || 'Không thể khởi tạo thanh toán phần còn lại lúc này.'
      )
    } finally {
      setIsCreatingPayment(false)
    }
  }

  // Xử lý xác nhận hủy đơn (refresh lại BookingViewDetailResponse để cập nhật history & paymentSummary)
  const handleConfirmCancel = async () => {
    if (!booking) return
    setIsCancelling(true)
    try {
      const updated = await cancelBooking(booking.id, {
        version: booking.version ?? 0,
        reason: cancelReason,
      })
      try {
        const fullDetail = await getBookingDetail(booking.id)
        setBooking(fullDetail)
      } catch {
        setBooking(updated)
      }
      handleRefreshPayments()
      setCancelModalOpen(false)
      toast.success('Hủy đơn đặt lịch thành công!')
    } catch (error) {
      const errorData = error.response?.data
      toast.error(errorData?.message || 'Không thể hủy đơn đặt lịch lúc này.')
      if (error.response?.status === 409) {
        try {
          const fresh = await getBookingDetail(booking.id)
          setBooking(fresh)
          handleRefreshPayments()
        } catch {
          // Bỏ qua lỗi phụ khi tải lại
        }
      }
    } finally {
      setIsCancelling(false)
    }
  }

  // Mở phòng chat trực tiếp với nhà cung cấp gắn ngữ cảnh đơn hàng (UC13)
  const handleOpenProviderChat = async () => {
    if (!booking?.providerId) return
    setIsOpeningChat(true)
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
      setIsOpeningChat(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center py-24 font-sans">
        <p className="text-sm text-neutral-500">Đang tải thông tin đơn đặt lịch...</p>
      </div>
    )
  }

  if (!booking) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-20 px-4 font-sans text-center">
        <div className="nestify-card nestify-section-enter max-w-md w-full p-8 space-y-4">
          <AlertCircle className="w-10 h-10 text-neutral-400 mx-auto" />
          <h2 className="text-xl font-bold font-display text-ink">
            Không tìm thấy đơn đặt lịch
          </h2>
          <p className="text-sm text-neutral-600">
            Đơn đặt lịch không tồn tại hoặc đã bị xóa. Vui lòng kiểm tra lại đường dẫn.
          </p>
          <Button
            type="button"
            variant="primary"
            onClick={() => navigate('/customer/bookings')}
          >
            Quay lại danh sách đơn
          </Button>
        </div>
      </div>
    )
  }

  const isPending = booking.status === 'PENDING_PROVIDER'
  const isPendingDeposit = booking.status === 'PENDING_DEPOSIT'
  const isDepositTimeout =
    isDepositExpired ||
    (booking.status === 'EXPIRED' &&
      (booking.terminationReasonCode === 'DEPOSIT_TIMEOUT' ||
        Boolean(booking.depositDueAt) ||
        Boolean(booking.acceptedAt)))
  const cancelEvaluation = evaluateCancellationPolicy(booking, new Date(depositNowMs))
  const canCancel = cancelEvaluation.canCancel && !isDepositTimeout
  const isCancelled = booking.status === 'CANCELLED'
  const statusBadge = isDepositTimeout
    ? {
        label: 'Hết hạn đặt cọc',
        tone: 'danger',
        icon: TimerOff,
      }
    : getStatusBadge(booking.status)
  const stagesToRender = isDepositTimeout
    ? DEPOSIT_EXPIRED_STAGES
    : BOOKING_PROGRESS_STAGES
  const activeStageIndex = isDepositTimeout
    ? DEPOSIT_EXPIRED_STAGES.length - 1
    : BOOKING_PROGRESS_STAGES.findIndex((s) => s.key === booking.status)
  const showProgressStepper = activeStageIndex >= 0
  const progressRatio = showProgressStepper
    ? activeStageIndex / (stagesToRender.length - 1)
    : 0

  return (
    <>
      <div className="flex-1 py-10 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="max-w-4xl mx-auto space-y-6">
          {/* Navigation Breadcrumb */}
          <div className="nestify-section-enter flex items-center">
            <Link
              to="/customer/bookings"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-primary-600 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Quay lại danh sách đơn</span>
            </Link>
          </div>

          {/* Booking Main Header Card */}
          <SpotlightCard
            interactive={false}
            topAccent
            className="is-active nestify-section-enter p-6 sm:p-7 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#edf3fc] pb-4">
              <div>
                <span className="text-xs font-medium text-neutral-500">
                  Mã đơn đặt lịch
                </span>
                <h1 className="text-2xl font-mono font-bold text-ink tracking-tight mt-0.5 tabular-nums">
                  {booking.bookingCode || `BK-${booking.id}`}
                </h1>
              </div>

              <div>
                <StatusText
                  icon={statusBadge.icon}
                  label={statusBadge.label}
                  tone={statusBadge.tone}
                  spin={Boolean(statusBadge.spin)}
                />
              </div>
            </div>

            {/* Architectural Order Progress Stepper (5 bước chuẩn hoặc 3 bước khi Hết hạn đặt cọc) */}
            {showProgressStepper && (
              <div
                aria-label="Tiến độ xử lý đơn đặt lịch"
                className="relative pt-1 pb-1"
              >
                <div
                  aria-hidden="true"
                  className={`hidden sm:block absolute top-[15px] h-[2px] bg-[#e2ecf9] ${
                    isDepositTimeout
                      ? 'left-[16.67%] right-[16.67%]'
                      : 'left-[10%] right-[10%]'
                  }`}
                >
                  <div
                    className={`nestify-line-fill h-full w-full ${
                      isDepositTimeout ? 'bg-red-500' : 'bg-primary-600'
                    }`}
                    style={{ transform: `scaleX(${progressRatio})` }}
                  />
                </div>
                <ol
                  className={`relative z-10 grid gap-1.5 sm:gap-2 ${
                    isDepositTimeout ? 'grid-cols-3' : 'grid-cols-5'
                  }`}
                >
                  {stagesToRender.map((stage, idx) => {
                    const isTerminalDepositExpiredStep =
                      isDepositTimeout && idx === stagesToRender.length - 1
                    const isDone =
                      !isTerminalDepositExpiredStep &&
                      (idx < activeStageIndex || booking.status === 'COMPLETED')
                    const isCurrent =
                      idx === activeStageIndex &&
                      booking.status !== 'COMPLETED' &&
                      !isTerminalDepositExpiredStep
                    return (
                      <li
                        key={stage.key}
                        className="flex flex-col items-center text-center gap-1.5"
                      >
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-[5px] border text-[11px] font-bold tabular-nums transition-colors duration-200 ${
                            isTerminalDepositExpiredStep
                              ? 'bg-red-50 border-red-600 text-red-700 ring-2 ring-red-500/20'
                              : isDone
                                ? 'bg-primary-600 border-primary-600 text-white shadow-[0_4px_10px_-3px_rgba(17,99,237,0.45)]'
                                : isCurrent
                                  ? 'bg-white border-primary-600 text-primary-700 ring-2 ring-primary-500/20'
                                  : 'bg-white border-[#dce7f5] text-neutral-400'
                          }`}
                        >
                          {isDone ? (
                            <Check className="w-3.5 h-3.5 stroke-[2.6]" aria-hidden="true" />
                          ) : (
                            idx + 1
                          )}
                        </span>
                        <span
                          className={`text-[11px] leading-tight ${
                            isTerminalDepositExpiredStep
                              ? 'font-semibold text-red-700'
                              : isDone || isCurrent
                                ? 'font-semibold text-ink'
                                : 'font-medium text-neutral-400'
                          }`}
                        >
                          {stage.label}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              </div>
            )}

            {/* Countdown timer for PENDING_PROVIDER */}
            {isPending && (
              <div className="nestify-note p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-900">
                    <Clock className="w-3.5 h-3.5 text-primary-600 shrink-0" aria-hidden="true" />
                    <span>Thời gian còn lại để thợ phản hồi</span>
                  </p>
                  <p className="text-xs text-neutral-600">
                    Nếu nhà cung cấp không phản hồi trước thời hạn, yêu cầu sẽ tự động hết hạn.
                  </p>
                </div>

                <div className="sm:text-right shrink-0">
                  <span className="font-mono text-xl font-bold text-primary-700 tabular-nums whitespace-nowrap">
                    {countdownFormatted}
                  </span>
                </div>
              </div>
            )}

            {(isCancelled ||
              booking.status === 'REJECTED' ||
              booking.status === 'EXPIRED' ||
              isDepositTimeout) && (
              <div className="border-t border-[#edf3fc] pt-3.5 text-xs text-neutral-600 space-y-1">
                <p className="font-semibold text-ink">
                  {booking.status === 'REJECTED'
                    ? 'Đơn đặt lịch đã bị từ chối.'
                    : isDepositTimeout
                      ? 'Đơn đặt lịch đã hết hạn thanh toán tiền cọc 30% để giữ lịch.'
                      : booking.status === 'EXPIRED'
                        ? 'Đơn đặt lịch đã hết hạn.'
                        : 'Đơn đã được hủy.'}
                </p>
                {(booking.terminationReason || booking.cancelReason) && (
                  <p>
                    Lý do:{' '}
                    <span className="text-neutral-700">
                      {booking.terminationReason || booking.cancelReason}
                    </span>
                  </p>
                )}
              </div>
            )}
          </SpotlightCard>

          {/* Khối Thanh toán tiền cọc 30% qua VNPay (chỉ hiện khi vẫn còn hạn đặt cọc) */}
          {isPendingDeposit && !isDepositTimeout && (
            <SpotlightCard
              as="section"
              id="deposit"
              interactive={false}
              topAccent
              aria-labelledby="deposit-payment-heading"
              className="is-active nestify-section-enter border-primary-300 bg-gradient-to-br from-[#f4f8ff] via-white to-white p-6 sm:p-7"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1.5">
                  <h2
                    id="deposit-payment-heading"
                    className="font-display font-bold text-base text-ink"
                  >
                    Thanh toán tiền cọc 30%
                  </h2>
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <CountUpVnd
                      value={booking.depositAmountVnd}
                      className="text-2xl font-display font-bold text-primary-700 whitespace-nowrap"
                    />
                    {booking.depositDueAt && (
                      <span
                        className={`inline-flex items-center gap-1.5 text-sm font-medium tabular-nums ${
                          isDepositExpired ? 'text-red-600' : 'text-neutral-600'
                        }`}
                      >
                        <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                        {isDepositExpired ? (
                          <span>Đã hết thời hạn giữ lịch</span>
                        ) : (
                          <span>Còn {depositCountdownFormatted} để hoàn tất đặt cọc</span>
                        )}
                      </span>
                    )}
                  </div>
                </div>

                <div className="shrink-0">
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    isLoading={isCreatingPayment}
                    disabled={isDepositExpired}
                    leftIcon={<CreditCard className="w-4 h-4" aria-hidden="true" />}
                    onClick={handlePayDeposit}
                  >
                    Thanh toán cọc qua VNPay
                  </Button>
                </div>
              </div>
            </SpotlightCard>
          )}

          {/* Khối Thanh toán 70% còn lại qua VNPay */}
          {canPayBalance && (
            <SpotlightCard
              as="section"
              id="balance"
              interactive={false}
              topAccent
              aria-labelledby="balance-payment-heading"
              className="is-active nestify-section-enter border-primary-300 bg-gradient-to-br from-[#f4f8ff] via-white to-white p-6 sm:p-7"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1.5">
                  <h2
                    id="balance-payment-heading"
                    className="font-display font-bold text-base text-ink"
                  >
                    Thanh toán 70% còn lại
                  </h2>
                  <CountUpVnd
                    value={booking.balanceAmountVnd}
                    className="text-2xl font-display font-bold text-primary-700 whitespace-nowrap"
                  />
                  {booking.balanceDueAt &&
                    (isBalanceOverdue ? (
                      <div className="space-y-0.5">
                        <p className="inline-flex items-center gap-1.5 text-sm font-medium text-red-600">
                          <AlertTriangle
                            className="w-4 h-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            Quá hạn thanh toán 70% — vui lòng hoàn tất để tiếp tục đặt dịch vụ mới
                          </span>
                        </p>
                        <p className="text-xs text-neutral-500 tabular-nums">
                          Hạn thanh toán: {formatDateTime(booking.balanceDueAt)}
                        </p>
                      </div>
                    ) : (
                      <p className="inline-flex items-center gap-1.5 text-sm text-neutral-600 tabular-nums">
                        <Clock
                          className="w-4 h-4 text-primary-500 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          Hạn thanh toán: {formatDateTime(booking.balanceDueAt)}
                        </span>
                      </p>
                    ))}
                </div>

                <div className="shrink-0">
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    isLoading={isCreatingPayment}
                    leftIcon={<CreditCard className="w-4 h-4" aria-hidden="true" />}
                    onClick={handlePayBalance}
                  >
                    Thanh toán 70% qua VNPay
                  </Button>
                </div>
              </div>
            </SpotlightCard>
          )}

          {/* 2-Column Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 nestify-section-enter" style={{ animationDelay: '60ms' }}>
            {/* Thông tin dịch vụ & Thời gian */}
            <div className="nestify-card p-6 space-y-4">
              <h2 className="font-display font-bold text-base text-ink border-b border-[#edf3fc] pb-2.5">
                Dịch vụ & Lịch hẹn
              </h2>

              <div className="space-y-3 text-sm">
                <div>
                  <p className="text-xs text-neutral-400">Tên gói dịch vụ:</p>
                  <p className="font-bold text-ink text-base mt-0.5">
                    {booking.serviceTitle || 'Dịch vụ tại nhà'}
                  </p>
                </div>

                <div className="flex items-start gap-2 text-neutral-700 min-w-0">
                  <Building className="w-4 h-4 text-primary-500/80 shrink-0 mt-0.5" />
                  <span className="text-neutral-500 whitespace-nowrap shrink-0">
                    Nhà cung cấp:
                  </span>
                  {booking.providerId ? (
                    <Link
                      to={`/providers/${booking.providerId}`}
                      className="font-semibold text-primary-600 hover:underline min-w-0 break-words"
                    >
                      {booking.providerName || 'Xem hồ sơ nhà cung cấp'}
                    </Link>
                  ) : (
                    <span className="font-semibold text-ink min-w-0 break-words">
                      {booking.providerName || '—'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-neutral-700 min-w-0">
                  <Calendar className="w-4 h-4 text-primary-500/80 shrink-0" />
                  <span className="text-neutral-500 whitespace-nowrap shrink-0">
                    Giờ bắt đầu:
                  </span>
                  <span className="font-semibold text-ink tabular-nums whitespace-nowrap">
                    {formatDateTime(booking.startsAt)}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-neutral-700 min-w-0">
                  <Clock className="w-4 h-4 text-primary-500/80 shrink-0" />
                  <span className="text-neutral-500 whitespace-nowrap shrink-0">
                    Dự kiến kết thúc:
                  </span>
                  <span className="font-semibold text-ink tabular-nums whitespace-nowrap">
                    {formatDateTime(booking.endsAt)}
                  </span>
                </div>
              </div>
            </div>

            {/* Địa chỉ thực hiện & Người nhận */}
            <div className="nestify-card p-6 space-y-4">
              <h2 className="font-display font-bold text-base text-ink border-b border-[#edf3fc] pb-2.5">
                Địa chỉ & Người nhận
              </h2>

              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-2 text-neutral-700 min-w-0">
                  <User className="w-4 h-4 text-primary-500/80 shrink-0 mt-0.5" />
                  <span className="text-neutral-500 whitespace-nowrap shrink-0">
                    Người nhận:
                  </span>
                  <span className="font-semibold text-ink min-w-0 break-words">
                    {booking.recipientName}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-neutral-700 min-w-0">
                  <Phone className="w-4 h-4 text-primary-500/80 shrink-0" />
                  <span className="text-neutral-500 whitespace-nowrap shrink-0">
                    Số điện thoại:
                  </span>
                  <span className="font-semibold text-ink tabular-nums whitespace-nowrap">
                    {booking.recipientPhone}
                  </span>
                </div>

                <div className="flex items-start gap-2 text-neutral-700 min-w-0">
                  <MapPin className="w-4 h-4 text-primary-500/80 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <span className="text-neutral-500 whitespace-nowrap">Địa chỉ: </span>
                    <span className="font-medium text-ink break-words">
                      {booking.addressLine}
                      {booking.ward ? `, ${booking.ward}` : ''}
                      {booking.city ? `, ${booking.city}` : ''}
                    </span>
                  </div>
                </div>

                {booking.addressInstructions && (
                  <p className="border-t border-[#edf3fc] pt-3 text-xs text-neutral-600 leading-relaxed">
                    <span className="font-semibold text-neutral-700">Chỉ dẫn: </span>
                    {booking.addressInstructions}
                  </p>
                )}

                {booking.customerNote && (
                  <p className="border-t border-[#edf3fc] pt-3 text-xs text-neutral-600 leading-relaxed">
                    <span className="font-semibold text-neutral-700">Ghi chú: </span>
                    {booking.customerNote}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Financial Breakdown Table Card */}
          <div className="nestify-card nestify-section-enter p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-[#edf3fc] pb-2.5">
              <h2 className="font-display font-bold text-base text-ink">
                Chi tiết thanh toán
              </h2>
              {isFullyPaid ? (
                <StatusText
                  tone="success"
                  icon={CheckCircle2}
                  label="Đã thanh toán đủ 100%"
                />
              ) : (
                <CreditCard
                  className="w-4 h-4 text-primary-500/75"
                  aria-hidden="true"
                />
              )}
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-3 text-neutral-600">
                <span>Tổng giá dịch vụ</span>
                <CountUpVnd
                  value={booking.totalAmountVnd}
                  className="font-bold text-ink text-base whitespace-nowrap shrink-0"
                />
              </div>

              <div className="flex items-center justify-between gap-3 text-neutral-600">
                <span>Cọc giữ lịch ({booking.depositPercent || 30}%)</span>
                <CountUpVnd
                  value={booking.depositAmountVnd}
                  className="font-semibold text-ink whitespace-nowrap shrink-0"
                />
              </div>

              <div className="flex items-center justify-between gap-3 text-neutral-600 border-t border-[#edf3fc] pt-2.5">
                <span>Phần còn lại ({100 - (booking.depositPercent || 30)}%)</span>
                <CountUpVnd
                  value={booking.balanceAmountVnd}
                  className="font-semibold text-ink whitespace-nowrap shrink-0"
                />
              </div>

              {booking.paymentSummary && (
                <div className="border-t border-[#edf3fc] pt-3 mt-2 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-3 text-neutral-600">
                    <span>Đã thanh toán</span>
                    <CountUpVnd
                      value={booking.paymentSummary.paidAmountVnd}
                      className="font-bold text-primary-700 whitespace-nowrap shrink-0"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <BookingPaymentsPanel
            data={
              bookingPayments &&
              Number(bookingPayments.bookingId) === Number(bookingId)
                ? bookingPayments
                : null
            }
            isLoading={isLoadingPayments}
            error={paymentsError}
            onRefresh={handleRefreshPayments}
            showHistoryLink
          />

          {Array.isArray(booking.history) && booking.history.length > 0 && (
            <div className="nestify-card nestify-section-enter p-6 space-y-4">
              <div className="flex items-center gap-2.5 border-b border-[#edf3fc] pb-2.5">
                <span className="nestify-icon-tile flex h-7 w-7 items-center justify-center">
                  <History className="w-4 h-4" />
                </span>
                <h2 className="font-display font-bold text-base text-ink">
                  Lịch sử trạng thái đơn
                </h2>
              </div>
              <div className="divide-y divide-[#edf3fc]">
                {booking.history.map((item, idx) => (
                  <div
                    key={`${item.createdAt}-${idx}`}
                    className="py-3 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-ink">
                        {item.fromStatus
                          ? `${BOOKING_STATUS_CONFIG[item.fromStatus]?.label || item.fromStatus} → `
                          : ''}
                        {item.fromStatus === 'PENDING_DEPOSIT' &&
                        item.toStatus === 'EXPIRED'
                          ? 'Hết hạn đặt cọc'
                          : BOOKING_STATUS_CONFIG[item.toStatus]?.label ||
                            item.toStatus}
                      </p>
                      {item.note && (
                        <p className="text-neutral-600">{item.note}</p>
                      )}
                    </div>
                    <div className="text-neutral-400 sm:text-right shrink-0">
                      <p>{ACTOR_TYPE_LABELS[item.actorType] || 'Hệ thống'}</p>
                      <p className="tabular-nums">{formatDateTime(item.createdAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Mục Đánh giá dịch vụ cho đơn đã hoàn thành (UC12) */}
          {booking.status === 'COMPLETED' && (
            <BookingReviewSection bookingId={booking.id} />
          )}

          {/* Actions Footer */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
              {booking.providerId && (
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  isLoading={isOpeningChat}
                  leftIcon={<MessageCircle className="w-4 h-4" aria-hidden="true" />}
                  onClick={handleOpenProviderChat}
                >
                  Nhắn tin nhà cung cấp
                </Button>
              )}

              <Button
                type="button"
                variant="secondary"
                size="md"
                leftIcon={<LifeBuoy className="w-4 h-4" aria-hidden="true" />}
                onClick={() => navigate(`/customer/complaints?bookingId=${booking.id}`)}
              >
                Gửi yêu cầu hỗ trợ
              </Button>
            </div>

            {/* Action Cancel Order (UC11) */}
            {canCancel && (
              <Button
                type="button"
                variant="danger"
                size="md"
                onClick={() => setCancelModalOpen(true)}
                leftIcon={<AlertTriangle className="w-4 h-4" aria-hidden="true" />}
              >
                Hủy đơn đặt lịch
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Modal Hủy Đơn Đặt Lịch */}
      {cancelModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs font-sans overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-detail-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget && !isCancelling) {
              setCancelModalOpen(false)
            }
          }}
        >
          <div className="nestify-modal-pop bg-white rounded-[8px] shadow-2xl border border-[#dce7f5] w-full max-w-md overflow-hidden overscroll-contain">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#edf3fc]">
              <div className="flex items-center gap-2 text-red-600">
                <AlertTriangle className="w-5 h-5" />
                <h3
                  id="cancel-detail-modal-title"
                  className="font-display font-bold text-base text-ink"
                >
                  Xác nhận hủy đơn đặt lịch
                </h3>
              </div>
              <button
                type="button"
                disabled={isCancelling}
                onClick={() => setCancelModalOpen(false)}
                aria-label="Đóng cửa sổ hủy đơn"
                className="text-neutral-400 hover:text-ink cursor-pointer disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-sm text-neutral-600 leading-relaxed">
                Bạn có chắc chắn muốn hủy đơn đặt lịch{' '}
                <strong className="text-ink">{booking.bookingCode}</strong> không?
              </p>

              {cancelEvaluation.canCancel && (
                <div
                  className={`rounded-xl border p-3.5 flex items-start gap-2.5 text-xs leading-relaxed ${
                    cancelEvaluation.tier === 'LATE_CANCEL'
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : cancelEvaluation.tier === 'FULL_REFUND_CANCEL' ||
                          cancelEvaluation.tier === 'FREE_BEFORE_DEPOSIT'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-sm mb-0.5">
                      {cancelEvaluation.headline}
                    </p>
                    <p>{cancelEvaluation.description}</p>
                  </div>
                </div>
              )}

              <FormField
                label="Lý do hủy đơn (tùy chọn)"
                htmlFor="cancelReason"
              >
                <textarea
                  id="cancelReason"
                  rows={3}
                  value={cancelReason}
                  disabled={isCancelling}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Ví dụ: Tôi có việc bận đột xuất, muốn đổi lịch..."
                  className="w-full rounded-xl border border-[#dce7f5] px-3.5 py-2.5 text-sm font-sans text-ink outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
                />
              </FormField>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#edf3fc]">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={isCancelling}
                  onClick={() => setCancelModalOpen(false)}
                >
                  Giữ lại đơn
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="md"
                  isLoading={isCancelling}
                  onClick={handleConfirmCancel}
                >
                  Xác nhận hủy đơn
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default BookingDetailPage
