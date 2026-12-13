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
  CheckCircle2,
  XCircle,
  Loader2,
  X,
  CreditCard,
  Building,
  History,
  LifeBuoy,
  MessageCircle,
} from 'lucide-react'

import { getBookingDetail, cancelBooking } from '../../features/booking/api'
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
import { BookingReviewSection } from '../../features/review/components/BookingReviewSection'
import {
  BOOKING_STATUS_CONFIG,
  ACTOR_TYPE_LABELS,
} from '../../constants/status'
import { Button } from '../../components/ui/Button'
import { FormField } from '../../components/ui/FormField'
import { StatusText } from '../../components/ui/StatusText'
import { formatDateTimeVi } from '../../lib/date'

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

const formatVnd = (amount) => {
  return new Intl.NumberFormat('vi-VN').format(amount || 0) + ' đ'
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
      <div className="min-h-screen flex items-center justify-center bg-neutral-50 font-sans">
        <p className="text-sm text-neutral-500">Đang tải thông tin đơn đặt lịch...</p>
      </div>
    )
  }

  if (!booking) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 px-4 font-sans text-center space-y-4">
        <AlertCircle className="w-12 h-12 text-neutral-400" />
        <h2 className="text-xl font-bold font-display text-ink">
          Không tìm thấy đơn đặt lịch
        </h2>
        <p className="text-sm text-neutral-500 max-w-sm">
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
    )
  }

  const isPending = booking.status === 'PENDING_PROVIDER'
  const isPendingDeposit = booking.status === 'PENDING_DEPOSIT'
  const canCancel = ['PENDING_PROVIDER', 'PENDING_DEPOSIT', 'CONFIRMED'].includes(booking.status)
  const isCancelled = booking.status === 'CANCELLED'
  const statusBadge = getStatusBadge(booking.status)

  return (
    <>
      <div className="min-h-screen bg-neutral-50 py-10 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="max-w-4xl mx-auto space-y-6">
          {/* Navigation Breadcrumb */}
          <div className="flex items-center">
            <Link
              to="/customer/bookings"
              className="inline-flex items-center gap-1.5 text-xs text-neutral-500 hover:text-primary-600 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Quay lại danh sách đơn</span>
            </Link>
          </div>

          {/* Booking Main Header Card */}
          <div className="bg-white p-6 rounded-md border border-neutral-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-100 pb-4">
              <div>
                <span className="text-xs text-neutral-500">
                  Mã đơn đặt lịch
                </span>
                <h1 className="text-2xl font-mono font-bold text-ink tracking-tight mt-0.5 tabular-nums">
                  {booking.bookingCode || `BK-${booking.id}`}
                </h1>
              </div>

              {/* Trạng thái không nền, không viền */}
              <div>
                <StatusText
                  icon={statusBadge.icon}
                  label={statusBadge.label}
                  tone={statusBadge.tone}
                  spin={Boolean(statusBadge.spin)}
                />
              </div>
            </div>

            {/* Countdown timer for PENDING_PROVIDER */}
            {isPending && (
              <div className="p-4 bg-amber-50/80 border border-amber-200 rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-amber-900">
                      Thời gian còn lại để thợ phản hồi:
                    </p>
                    <p className="text-sm text-amber-800">
                      Nếu thợ không phản hồi trước thời hạn, đơn sẽ tự động hủy và hoàn cọc 100%.
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <span className="font-mono text-2xl font-bold text-amber-700 tabular-nums">
                    {countdownFormatted}
                  </span>
                </div>
              </div>
            )}

            {(isCancelled || booking.status === 'REJECTED' || booking.status === 'EXPIRED') && (
              <div className="border-t border-neutral-100 pt-3 text-xs text-neutral-600 space-y-1">
                <p className="font-semibold text-ink">
                  {booking.status === 'REJECTED'
                    ? 'Đơn đặt lịch đã bị từ chối.'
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
          </div>

          {/* Khối Thanh toán tiền cọc 30% qua VNPay */}
          {isPendingDeposit && (
            <section
              id="deposit"
              aria-labelledby="deposit-payment-heading"
              className="bg-white border border-neutral-200 rounded-md p-6 shadow-xs"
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
                    <p className="text-2xl font-display font-bold text-primary-600 tabular-nums">
                      {formatVnd(booking.depositAmountVnd)}
                    </p>
                    {booking.depositDueAt && (
                      <span
                        className={`inline-flex items-center gap-1.5 text-sm font-medium tabular-nums ${
                          isDepositExpired ? 'text-red-600' : 'text-amber-700'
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
            </section>
          )}

          {/* Khối Thanh toán 70% còn lại qua VNPay */}
          {canPayBalance && (
            <section
              id="balance"
              aria-labelledby="balance-payment-heading"
              className="bg-white border border-neutral-200 rounded-md p-6 shadow-xs"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1.5">
                  <h2
                    id="balance-payment-heading"
                    className="font-display font-bold text-base text-ink"
                  >
                    Thanh toán 70% còn lại
                  </h2>
                  <p className="text-2xl font-display font-bold text-primary-600 tabular-nums">
                    {formatVnd(booking.balanceAmountVnd)}
                  </p>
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
                          className="w-4 h-4 text-neutral-400 shrink-0"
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
            </section>
          )}

          {/* 2-Column Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {/* Thông tin dịch vụ & Thời gian */}
            <div className="bg-white p-6 rounded-md border border-neutral-200 shadow-xs space-y-4">
              <h2 className="font-display font-bold text-base text-ink border-b border-neutral-100 pb-2">
                Dịch vụ & Lịch hẹn
              </h2>

              <div className="space-y-3 text-sm">
                <div>
                  <p className="text-xs text-neutral-400">Tên gói dịch vụ:</p>
                  <p className="font-semibold text-ink text-base">
                    {booking.serviceTitle || 'Dịch vụ tại nhà'}
                  </p>
                </div>

                <div className="flex items-center gap-2 text-neutral-700">
                  <Building className="w-4 h-4 text-neutral-400 shrink-0" />
                  <span className="text-neutral-500">Nhà cung cấp:</span>
                  {booking.providerId ? (
                    <Link
                      to={`/providers/${booking.providerId}`}
                      className="font-semibold text-primary-600 hover:underline truncate"
                    >
                      {booking.providerName || 'Xem hồ sơ nhà cung cấp'}
                    </Link>
                  ) : (
                    <span className="font-semibold text-ink">
                      {booking.providerName || '—'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-neutral-700">
                  <Calendar className="w-4 h-4 text-neutral-400 shrink-0" />
                  <span className="text-neutral-500">Giờ bắt đầu:</span>
                  <span className="font-semibold text-ink tabular-nums">
                    {formatDateTime(booking.startsAt)}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-neutral-700">
                  <Clock className="w-4 h-4 text-neutral-400 shrink-0" />
                  <span className="text-neutral-500">Dự kiến kết thúc:</span>
                  <span className="font-semibold text-ink tabular-nums">
                    {formatDateTime(booking.endsAt)}
                  </span>
                </div>
              </div>
            </div>

            {/* Địa chỉ thực hiện & Người nhận */}
            <div className="bg-white p-6 rounded-md border border-neutral-200 shadow-xs space-y-4">
              <h2 className="font-display font-bold text-base text-ink border-b border-neutral-100 pb-2">
                Địa chỉ & Người nhận
              </h2>

              <div className="space-y-3 text-sm">
                <div className="flex items-center gap-2 text-neutral-700">
                  <User className="w-4 h-4 text-neutral-400 shrink-0" />
                  <span className="text-neutral-500">Người nhận:</span>
                  <span className="font-semibold text-ink">{booking.recipientName}</span>
                </div>

                <div className="flex items-center gap-2 text-neutral-700">
                  <Phone className="w-4 h-4 text-neutral-400 shrink-0" />
                  <span className="text-neutral-500">Số điện thoại:</span>
                  <span className="font-semibold text-ink tabular-nums">{booking.recipientPhone}</span>
                </div>

                <div className="flex items-start gap-2 text-neutral-700">
                  <MapPin className="w-4 h-4 text-neutral-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-neutral-500">Địa chỉ: </span>
                    <span className="font-medium text-ink">
                      {booking.addressLine}
                      {booking.ward ? `, ${booking.ward}` : ''}
                      {booking.city ? `, ${booking.city}` : ''}
                    </span>
                  </div>
                </div>

                {booking.addressInstructions && (
                  <p className="border-t border-neutral-100 pt-3 text-xs text-neutral-600 leading-relaxed">
                    <span className="font-semibold text-neutral-700">Chỉ dẫn: </span>
                    {booking.addressInstructions}
                  </p>
                )}

                {booking.customerNote && (
                  <p className="border-t border-neutral-100 pt-3 text-xs text-neutral-600 leading-relaxed">
                    <span className="font-semibold text-neutral-700">Ghi chú: </span>
                    {booking.customerNote}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Financial Breakdown Table Card */}
          <div className="bg-white p-6 rounded-md border border-neutral-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-neutral-100 pb-2">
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
                  className="w-4 h-4 text-neutral-400"
                  aria-hidden="true"
                />
              )}
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between text-neutral-600">
                <span>Tổng giá dịch vụ:</span>
                <span className="font-semibold text-ink text-base tabular-nums">
                  {formatVnd(booking.totalAmountVnd)}
                </span>
              </div>

              <div className="flex items-center justify-between text-neutral-600">
                <span>Tiền cọc giữ lịch ({booking.depositPercent || 30}%):</span>
                <span className="font-bold text-amber-600 text-base tabular-nums">
                  {formatVnd(booking.depositAmountVnd)}
                </span>
              </div>

              <div className="flex items-center justify-between text-neutral-600 border-t border-neutral-100 pt-2.5">
                <span>Số tiền còn lại thanh toán khi hoàn thành:</span>
                <span className="font-semibold text-ink tabular-nums">
                  {formatVnd(booking.balanceAmountVnd)}
                </span>
              </div>

              {booking.paymentSummary && (
                <div className="border-t border-neutral-100 pt-3 mt-2 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-neutral-600">
                    <span>Tổng tiền đã thanh toán:</span>
                    <span className="font-semibold text-emerald-700 tabular-nums">
                      {formatVnd(booking.paymentSummary.paidAmountVnd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-neutral-600">
                    <span>Trạng thái cọc:</span>
                    <span className="font-medium text-ink">
                      {booking.paymentSummary.depositPaid ? 'Đã thanh toán' : 'Chưa thanh toán'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-neutral-600">
                    <span>Trạng thái phần còn lại:</span>
                    <span className="font-medium text-ink">
                      {booking.paymentSummary.balancePaid ? 'Đã thanh toán' : 'Chưa thanh toán'}
                    </span>
                  </div>
                  {canPayBalance && booking.balanceDueAt && (
                    <div className="flex items-center justify-between text-neutral-600">
                      <span>Hạn thanh toán phần còn lại:</span>
                      <span
                        className={`font-medium tabular-nums ${
                          isBalanceOverdue ? 'text-red-600' : 'text-ink'
                        }`}
                      >
                        {formatDateTime(booking.balanceDueAt)}
                      </span>
                    </div>
                  )}
                  {booking.paymentSummary.refundDueVnd === null ? (
                    <div className="flex items-center justify-between text-neutral-600">
                      <span>Khoản cần hoàn:</span>
                      <span className="font-medium text-amber-700">
                        Đang xác minh giao dịch
                      </span>
                    </div>
                  ) : (
                    booking.paymentSummary.refundDueVnd > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-neutral-600">
                          <span>Khoản cần hoàn:</span>
                          <span className="font-semibold text-emerald-700 tabular-nums">
                            {formatVnd(booking.paymentSummary.refundDueVnd)}
                          </span>
                        </div>
                        {bookingPayments &&
                          Number(bookingPayments.bookingId) ===
                            Number(bookingId) &&
                          bookingPayments.canSubmitRefundBankAccount &&
                          !bookingPayments.refundBankAccount && (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => {
                                  document
                                    .getElementById('refund-bank-account')
                                    ?.scrollIntoView({
                                      behavior: 'smooth',
                                      block: 'center',
                                    })
                                }}
                                className="text-xs font-semibold text-amber-700 hover:text-amber-800 hover:underline underline-offset-4 cursor-pointer"
                              >
                                Cung cấp tài khoản ngân hàng nhận hoàn →
                              </button>
                            </div>
                          )}
                      </div>
                    )
                  )}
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
            <div className="bg-white p-6 rounded-md border border-neutral-200 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-neutral-100 pb-2">
                <History className="w-4 h-4 text-primary-600" />
                <h2 className="font-display font-bold text-base text-ink">
                  Lịch sử trạng thái đơn
                </h2>
              </div>
              <div className="divide-y divide-neutral-100">
                {booking.history.map((item, idx) => (
                  <div
                    key={`${item.createdAt}-${idx}`}
                    className="py-2.5 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-ink">
                        {item.fromStatus
                          ? `${BOOKING_STATUS_CONFIG[item.fromStatus]?.label || item.fromStatus} → `
                          : ''}
                        {BOOKING_STATUS_CONFIG[item.toStatus]?.label || item.toStatus}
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
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => navigate('/customer/bookings')}
              >
                Danh sách đơn của tôi
              </Button>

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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs font-sans">
          <div className="bg-white rounded-md shadow-xl border border-neutral-200 w-full max-w-md overflow-hidden animate-in fade-in duration-150">
            <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200">
              <div className="flex items-center gap-2 text-red-600">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="font-display font-bold text-base text-ink">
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
                  className="w-full rounded-md border border-neutral-300 px-3.5 py-2.5 text-sm font-sans text-ink outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
                />
              </FormField>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-neutral-100">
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
