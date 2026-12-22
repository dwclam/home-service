import { useState, useEffect, useMemo, useRef } from 'react'
import { useParams, useLocation, Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  Clock,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Copy,
  Landmark,
  Star,
  AlertTriangle,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Loader2,
  X,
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
  REFUND_STATUS_CONFIG,
} from '../../constants/status'
import { Button } from '../../components/ui/Button'
import { FormField } from '../../components/ui/FormField'
import { StatusText } from '../../components/ui/StatusText'
import { CountUpVnd } from '../../components/motion/MotionPrimitives'
import { formatDateVi, formatDateTimeVi, formatTimeVi } from '../../lib/date'
import { HistoryHeader } from '../../components/customer/HistoryLayout'
import { ServiceIcon } from '../../components/customer/ServiceIcon'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { RefundBankAccountSection } from '../../features/payment/components/RefundBankAccountSection'
import { money } from '../../features/payment/history/paymentDisplay'
import calendar from '../../assets/booking-calendar.svg'
import './BookingDetailPage.css'

const panelTitles = {
  history: 'Lịch sử trạng thái đơn',
  transactions: 'Giao dịch của đơn',
  refund: 'Chi tiết khoản hoàn',
  review: 'Đánh giá dịch vụ',
}

const statusHints = {
  PENDING_PROVIDER: 'Bạn chỉ cần đặt cọc sau khi đối tác nhận đơn.',
  PENDING_DEPOSIT: 'Đối tác đã nhận đơn. Hãy đặt cọc để giữ lịch.',
  CONFIRMED: 'Đối tác đã nhận lịch hẹn của bạn.',
  IN_PROGRESS: 'Thanh toán phần còn lại sau khi hoàn thành dịch vụ.',
  COMPLETED: 'Dịch vụ đã hoàn thành.',
  CANCELLED: 'Lịch hẹn đã được hủy.',
  REJECTED: 'Đối tác đã từ chối yêu cầu đặt lịch.',
  EXPIRED: 'Đã hết thời gian chờ đối tác phản hồi.',
}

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
  const dialogRef = useRef(null)
  const [panel, setPanel] = useState(null)
  const [showRecipient, setShowRecipient] = useState(false)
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

  const activePanel = isCompleted && location.hash === '#review' ? 'review' : panel
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (activePanel && !dialog.open) dialog.showModal()
    if (!activePanel && dialog.open) dialog.close()
  }, [activePanel, isLoading, booking?.id])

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

  const code = booking.bookingCode || `BK-${booking.id}`
  const history = Array.isArray(booking.history) ? booking.history : []
  const cancelledFrom = isCancelled && history.find(item => item.toStatus === 'CANCELLED')?.fromStatus
  const previousStatus = BOOKING_STATUS_CONFIG[cancelledFrom]?.label
  const ended = isCancelled || isDepositTimeout || ['EXPIRED', 'REJECTED'].includes(booking.status)
  const reason = booking.terminationReason || booking.cancelReason
  const start = new Date(booking.startsAt)
  const date = formatDateVi(booking.startsAt)
  const endTime = date === formatDateVi(booking.endsAt) ? formatTimeVi(booking.endsAt) : formatDateTime(booking.endsAt)
  const depositPercent = booking.depositPercent || 30
  const payments = Number(bookingPayments?.bookingId) === Number(bookingId) ? bookingPayments : null
  const transactions = Array.isArray(payments?.payments) ? payments.payments : []
  const pending = transactions.find(item => ['PENDING', 'CREATED', 'UNKNOWN'].includes(item.status))
  const transfers = transactions.flatMap(item => item.refunds ?? [])
  const account = payments?.refundBankAccount
  const remaining = payments?.remainingRefundVnd
  const refunded = remaining === 0 && payments?.totalRefundedVnd > 0
  const showRefund = Boolean(remaining || payments?.totalRefundedVnd || account || transfers.length ||
    payments?.hasPendingRefund || payments?.canSubmitRefundBankAccount)
  let refundLabel = 'Chờ hoàn tiền'
  if (remaining == null || transfers.some(item => item.status === 'UNKNOWN')) refundLabel = 'Chờ đối soát hoàn tiền'
  else if (remaining < 0) refundLabel = 'Hoàn vượt nghĩa vụ'
  else if (payments.hasPendingRefund) refundLabel = 'Đang xử lý hoàn tiền'
  else if (remaining === 0) refundLabel = refunded ? 'Đã hoàn tiền' : 'Không còn khoản cần hoàn'

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code)
      toast.success('Đã sao chép mã đơn.')
    } catch {
      toast.error('Không thể sao chép mã đơn.')
    }
  }

  function closePanel() {
    setPanel(null)
    if (location.hash === '#review') {
      navigate(location.pathname + location.search, { replace: true, state: location.state })
    }
  }

  return (
    <>
      <div className="ph-history customer-booking-detail nestify-section-enter">
        <HistoryHeader title="Chi tiết đơn đặt" artwork={calendar}>
          <div className="cbd-crumbs">
            <Link to="/customer/bookings"><ArrowLeft size={15} />Đơn đặt của tôi</Link>
            <button onClick={copyCode} aria-label={'Sao chép mã đơn ' + code}>{code}<Copy size={14} /></button>
          </div>
        </HistoryHeader>

        <article className="ph-sheet" aria-label="Lịch hẹn và thanh toán">
          <header className="cbd-bar">
            <StatusText {...statusBadge} className="ph-state"
              label={previousStatus ? previousStatus + ' → ' + statusBadge.label : statusBadge.label} />
            <p>{reason || (isDepositTimeout ? 'Đã hết thời hạn đặt cọc để giữ lịch.' : statusHints[booking.status])}</p>
            <button onClick={() => setPanel('history')}>
              <History size={16} />Lịch sử trạng thái đơn<ChevronRight size={15} />
            </button>
          </header>

          <div className="cbd-columns">
            <section aria-label="Lịch hẹn" className="cbd-appointment">
              <div className="cbd-service">
                <ServiceIcon title={booking.serviceTitle} />
                <div>
                  <h2 className="font-display font-bold text-ink">{booking.serviceTitle || 'Dịch vụ tại nhà'}</h2>
                  {booking.providerId ? (
                    <Link to={`/providers/${booking.providerId}`} className="ph-link">
                      {booking.providerName || 'Xem hồ sơ nhà cung cấp'} <ArrowUpRight size={14} />
                    </Link>
                  ) : <span>{booking.providerName || '—'}</span>}
                </div>
                {booking.providerId && (
                  <button className="ph-btn" aria-label="Nhắn tin nhà cung cấp" disabled={isOpeningChat} onClick={handleOpenProviderChat}>
                    {isOpeningChat ? <Loader2 size={16} className="animate-spin" /> : <MessageCircle size={16} />}Nhắn tin
                  </button>
                )}
              </div>

              <div className="cbd-slot">
                <time className="cbd-date" dateTime={booking.startsAt} aria-label={date} title={date}>
                  <b className="font-display">{date.slice(0, 5)}</b>
                  {date !== '—' && start.toLocaleDateString('vi-VN', { weekday: 'long' })}
                </time>
                <div className="grid gap-1">
                  <div className="cbd-hours">
                    <strong>{formatTimeVi(booking.startsAt)} – {endTime}</strong>
                    {booking.durationMinutes > 0 && <span>· {booking.durationMinutes} phút</span>}
                  </div>
                  <p>{[booking.addressLine, booking.ward, booking.city].filter(Boolean).join(', ')}</p>
                  {booking.addressInstructions && <p className="ph-meta">{booking.addressInstructions}</p>}
                </div>
              </div>

              <button className="cbd-toggle" aria-expanded={showRecipient} aria-controls="cbd-recipient"
                onClick={() => setShowRecipient(!showRecipient)}>
                Người nhận và ghi chú <ChevronDown size={16} />
              </button>
              <dl id="cbd-recipient" className="cbd-recipient">
                <dt>Người nhận</dt>
                <dd className="font-medium">{[booking.recipientName, booking.recipientPhone].filter(Boolean).join(' · ')}</dd>
                {booking.customerNote && <><dt>Ghi chú</dt><dd>{booking.customerNote}</dd></>}
              </dl>
            </section>

            <section className="cbd-cost" aria-label="Thanh toán">
              <div className="cbd-pair">
                <h2 className="text-base font-semibold text-ink">Thanh toán</h2>
                <button className="ph-link" onClick={() => setPanel('transactions')}>Xem giao dịch <ChevronRight size={15} /></button>
              </div>
              <dl className="cbd-bill">
                <dt>Giá dịch vụ</dt>
                <dd className="font-display"><CountUpVnd value={booking.totalAmountVnd} /></dd>
                {(!ended || booking.paymentSummary?.depositPaid) && (
                  <>
                    <dt>{booking.paymentSummary?.depositPaid ? 'Đã cọc' : 'Cọc giữ lịch'} ({depositPercent}%)
                      {booking.paymentSummary?.depositPaid && <CheckCircle2 size={14} />}
                    </dt>
                    <dd><CountUpVnd value={booking.depositAmountVnd} /></dd>
                  </>
                )}
                {!ended && (
                  <>
                    <dt>{isFullyPaid ? 'Đã trả phần còn lại' : 'Phần còn lại'} ({100 - depositPercent}%)
                      {isFullyPaid && <CheckCircle2 size={14} />}
                    </dt>
                    <dd><CountUpVnd value={booking.balanceAmountVnd} /></dd>
                  </>
                )}
              </dl>

              <div className="cbd-payment">
                {booking.paymentSummary && (ended || isCompleted || booking.paymentSummary.paidAmountVnd > 0) && (
                  <div className={'cbd-pair font-semibold' + (isFullyPaid ? ' text-emerald-700' : '')}>
                    <span>{isFullyPaid ? 'Đã thanh toán đủ 100%' : 'Đã thanh toán'}</span>
                    <span>{money(booking.paymentSummary.paidAmountVnd)}</span>
                  </div>
                )}
                {isPending && (
                  <div className="cbd-pair text-amber-700">
                    <span><Clock size={15} />Thời gian chờ đối tác</span><b>{countdownFormatted}</b>
                  </div>
                )}
                {isLoadingPayments && <p className="ph-meta" role="status">Đang tải giao dịch…</p>}
                {paymentsError && <p role="alert">{paymentsError} <button className="ph-link" onClick={handleRefreshPayments}>Thử lại</button></p>}
                {pending && !paymentsError && (
                  <Link className="ph-link" to={'/payments/result?paymentId=' + pending.id}>
                    Đang xác minh giao dịch · Xem trạng thái <ChevronRight size={15} />
                  </Link>
                )}
                {isPendingDeposit && !isDepositTimeout && (
                  <section id="deposit" aria-labelledby="deposit-payment-heading" className="cbd-pay-action">
                    <h3 className="sr-only" id="deposit-payment-heading">Thanh toán tiền cọc 30%</h3>
                    {booking.depositDueAt && (
                      <div className="cbd-pair text-amber-700">
                        <span><Clock size={15} />Thời gian còn lại</span><b>{depositCountdownFormatted}</b>
                      </div>
                    )}
                    <button className="ph-btn ph-primary" aria-label="Thanh toán cọc qua VNPay"
                      disabled={isCreatingPayment || isDepositExpired} onClick={handlePayDeposit}>
                      Đặt cọc {money(booking.depositAmountVnd)}
                      {isCreatingPayment ? <Loader2 className="animate-spin" size={16} /> : <ArrowUpRight size={16} />}
                    </button>
                    <span className="ph-meta text-center">Thanh toán qua VNPay</span>
                  </section>
                )}
                {canPayBalance && (
                  <section id="balance" aria-labelledby="balance-payment-heading" className="cbd-pay-action">
                    <h3 className="sr-only" id="balance-payment-heading">Thanh toán 70% còn lại</h3>
                    {booking.balanceDueAt && (
                      <div className={isBalanceOverdue ? 'text-red-600' : 'text-amber-700'}>
                        {isBalanceOverdue && <p className="font-medium">Quá hạn thanh toán 70% — vui lòng hoàn tất để tiếp tục đặt dịch vụ mới</p>}
                        <span><Clock size={15} />Hạn thanh toán: {formatDateTime(booking.balanceDueAt)}</span>
                      </div>
                    )}
                    <button className="ph-btn ph-primary" aria-label="Thanh toán 70% qua VNPay"
                      disabled={isCreatingPayment} onClick={handlePayBalance}>
                      Thanh toán {money(booking.balanceAmountVnd)}
                      {isCreatingPayment ? <Loader2 className="animate-spin" size={16} /> : <ArrowUpRight size={16} />}
                    </button>
                    <span className="ph-meta text-center">Thanh toán phần còn lại qua VNPay</span>
                  </section>
                )}
                {isFullyPaid && (
                  <button className="ph-btn ph-primary" onClick={() => setPanel('review')}><Star size={16} />Đánh giá dịch vụ</button>
                )}
                {showRefund && !paymentsError && (
                  <>
                    <div className={`cbd-pair font-semibold ${refunded ? 'text-emerald-700' : 'text-amber-700'}`}>
                      <span>{refundLabel}</span>
                      <span>{money(refunded ? payments.totalRefundedVnd : remaining)}</span>
                    </div>
                    {account && (
                      <div className="cbd-bank" role="group" aria-label="Tài khoản nhận hoàn">
                        <Landmark size={20} />
                        <div>
                          <p className="font-medium">{account.bankName} · {account.maskedAccountNumber?.replace(/^\*+/, '•••• ')}</p>
                          <p className="ph-meta">{account.accountHolderName}</p>
                        </div>
                      </div>
                    )}
                    <button className="ph-link justify-self-start" onClick={() => setPanel('refund')}>
                      {!account && payments.canSubmitRefundBankAccount ? 'Thêm tài khoản nhận hoàn' : 'Chi tiết khoản hoàn'}
                      <ChevronRight size={15} />
                    </button>
                  </>
                )}
              </div>
            </section>
          </div>

          <footer className="cbd-bar cbd-actions">
            <button onClick={() => navigate(`/customer/complaints?bookingId=${booking.id}`)}>
              <LifeBuoy size={16} />Gửi yêu cầu hỗ trợ
            </button>
            {canCancel && <button className="text-red-700" onClick={() => setCancelModalOpen(true)}>Hủy đơn đặt lịch</button>}
            {isCompleted && !isFullyPaid && (
              <button className="ph-link" onClick={() => setPanel('review')}><Star size={16} />Đánh giá dịch vụ</button>
            )}
          </footer>
        </article>

        <dialog ref={dialogRef} className="ph-dialog cbd-dialog" data-panel={activePanel}
          aria-label={panelTitles[activePanel]} onClose={closePanel}
          onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
          <div>
            <header>
              <h2 className="font-semibold">{activePanel === 'review' ? booking.serviceTitle : panelTitles[activePanel]}</h2>
              <button className="ph-icon-btn shrink-0" aria-label="Đóng" onClick={() => dialogRef.current.close()}><X size={18} /></button>
            </header>

            {activePanel === 'history' && (
              <div className="cbd-content">
                {showProgressStepper && (
                  <div>
                    <div className="h-1 rounded-full bg-slate-100">
                      <div className={'h-full rounded-full ' + (isDepositTimeout ? 'bg-red-500' : 'bg-primary-600')}
                        style={{ width: (progressRatio * 100) + '%' }} />
                    </div>
                    <div className="cbd-pair ph-meta mt-2">
                      <span>{stagesToRender[activeStageIndex].label}</span>
                      <span>Bước {activeStageIndex + 1}/{stagesToRender.length}</span>
                    </div>
                  </div>
                )}
                {!history.length && <p className="ph-meta">Chưa có lịch sử thay đổi trạng thái.</p>}
                {history.map((item, idx) => (
                  <div className="cbd-event" key={`${item.createdAt}-${idx}`}>
                    <strong>
                      {item.fromStatus && (BOOKING_STATUS_CONFIG[item.fromStatus]?.label || item.fromStatus) + ' → '}
                      {item.fromStatus === 'PENDING_DEPOSIT' && item.toStatus === 'EXPIRED'
                        ? 'Hết hạn đặt cọc' : BOOKING_STATUS_CONFIG[item.toStatus]?.label || item.toStatus}
                    </strong>
                    <p className="ph-meta">{ACTOR_TYPE_LABELS[item.actorType] || 'Hệ thống'} · {formatDateTime(item.createdAt)}</p>
                    {item.note && <p>{item.note}</p>}
                  </div>
                ))}
              </div>
            )}

            {activePanel === 'transactions' && (
              <BookingPaymentsPanel data={payments} isLoading={isLoadingPayments} error={paymentsError}
                onRefresh={handleRefreshPayments} showHistoryLink />
            )}

            {activePanel === 'refund' && (
              <div className="cbd-content">
                {isLoadingPayments ? <p role="status">Đang tải giao dịch…</p> : paymentsError ? (
                  <p role="alert">{paymentsError} <button className="ph-link" onClick={handleRefreshPayments}>Thử lại</button></p>
                ) : payments && (
                  <>
                    <dl className="cbd-bill">
                      <dt>Tổng cần hoàn</dt><dd className="font-display">{money(payments.totalRefundDueVnd)}</dd>
                      <dt>Đã hoàn</dt><dd>{money(payments.totalRefundedVnd)}</dd>
                      <dt>{remaining < 0 ? 'Hoàn vượt nghĩa vụ' : 'Còn chờ hoàn'}</dt><dd>{money(remaining)}</dd>
                    </dl>
                    <RefundBankAccountSection key={payments.bookingId} bookingId={payments.bookingId}
                      refundBankAccount={account} canSubmitRefundBankAccount={Boolean(payments.canSubmitRefundBankAccount)}
                      hasPendingRefund={Boolean(payments.hasPendingRefund)} remainingRefundVnd={remaining}
                      onSaved={handleRefreshPayments} onConflictRefresh={handleRefreshPayments} />
                    {transfers.map(item => (
                      <div className="cbd-event" key={item.id}>
                        <div className="cbd-pair">
                          <StatusBadge status={item.status} configMap={REFUND_STATUS_CONFIG} />
                          <strong>{money(item.settledAmountVnd ?? item.amountVnd)}</strong>
                        </div>
                        <p>Tài khoản của lần hoàn này · {[item.bankNameSnapshot, item.maskedAccountNumberSnapshot,
                          item.accountHolderNameSnapshot].filter(Boolean).join(' · ') || 'Chưa có thông tin'}</p>
                        <p className="ph-meta">{item.merchantRefundReference} · {formatDateTime(item.settledAt || item.requestedAt)}</p>
                        {item.externalRefundId && <p>Mã chuyển khoản: {item.externalRefundId}</p>}
                        {item.failureReason && <p className="text-red-700">{item.failureReason}</p>}
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}

            {isCompleted && (
              <div hidden={activePanel !== 'review'}>
                <BookingReviewSection bookingId={booking.id} />
              </div>
            )}
          </div>
        </dialog>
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
