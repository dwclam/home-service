import { useState, useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  LifeBuoy,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react'

import {
  REFUND_REASON_LABELS,
  clearBalanceRequestKey,
  clearDepositRequestKey,
  createBalancePayment,
  createDepositPayment,
  getCustomerPaymentDetail,
  resetBalanceRequestKey,
  resetDepositRequestKey,
  syncCustomerPayment,
} from '../../features/payment/customerPaymentApi'
import { BOOKING_STATUS, BOOKING_STATUS_CONFIG } from '../../constants/status'
import { formatDateTimeVi } from '../../lib/date'
import { Button } from '../../components/ui/Button'
import { StatusText } from '../../components/ui/StatusText'
import {
  AnimatedCheckmark,
  CountUpVnd,
  SpotlightCard,
} from '../../components/motion/MotionPrimitives'

const POLL_INTERVAL_MS = 3000
const MAX_POLL_ATTEMPTS = 10
const EXPIRY_POLL_INTERVAL_MS = 10_000
const EXPIRY_POLL_WINDOW_MS = 90_000

// Sau đợt kiểm tra ban đầu, chờ đến hạn rồi cho tác vụ nền ở backend thời gian xử lý.
const getNextPollDelay = (expiresAtMs, attempts) => {
  const initialDelay = attempts < MAX_POLL_ATTEMPTS ? POLL_INTERVAL_MS : null
  if (!Number.isFinite(expiresAtMs)) return initialDelay

  const remaining = expiresAtMs - Date.now()
  if (remaining > 0) return Math.min(initialDelay ?? remaining, remaining)

  const windowLeft = EXPIRY_POLL_WINDOW_MS + remaining
  return windowLeft > 0 ? Math.min(EXPIRY_POLL_INTERVAL_MS, windowLeft) : null
}

const SYNCABLE_STATUSES = new Set([
  'CREATED',
  'PENDING',
  'UNKNOWN',
  'FAILED',
  'EXPIRED',
])

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

const formatVerifiedAmount = (amount) =>
  amount != null ? formatVnd(amount) : 'Chưa xác định'

const parsePositivePaymentId = (rawValue) => {
  if (!rawValue || typeof rawValue !== 'string') return null
  const trimmed = rawValue.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const numeric = Number(trimmed)
  return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : null
}

const getBookingStatusLabel = (bookingStatus) =>
  BOOKING_STATUS_CONFIG[bookingStatus]?.label || 'Đang cập nhật'

const InfoRow = ({ label, value, valueClassName = 'text-ink font-medium' }) => (
  <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-sm">
    <span className="text-neutral-500">{label}</span>
    <span className={`sm:text-right break-words ${valueClassName}`}>
      {value}
    </span>
  </div>
)

export const PaymentResultPage = () => {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  // Tuyệt đối không dùng returnStatus trên URL để kết luận đã thanh toán thành công
  const paymentId = parsePositivePaymentId(searchParams.get('paymentId'))

  const [payment, setPayment] = useState(null)
  const [loadedPaymentId, setLoadedPaymentId] = useState(null)
  const [reloadTick, setReloadTick] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [isSyncing, setIsSyncing] = useState(false)
  const [isRetrying, setIsRetrying] = useState(false)
  const [syncCooldownSeconds, setSyncCooldownSeconds] = useState(0)

  const pollAttemptsRef = useRef(0)

  const isLoading = Boolean(paymentId) && loadedPaymentId !== paymentId
  const isPendingVerification =
    payment?.status === 'CREATED' || payment?.status === 'PENDING'
  const expiresAt = payment?.expiresAt

  const triggerReload = () => {
    setLoadedPaymentId(null)
    setReloadTick((prev) => prev + 1)
  }

  // Tải trạng thái giao dịch đã xác minh từ Backend khi có paymentId hợp lệ
  useEffect(() => {
    if (!paymentId) return
    pollAttemptsRef.current = 0
    let isActive = true

    getCustomerPaymentDetail(paymentId)
      .then((detail) => {
        if (!isActive) return
        setPayment(detail)
        setLoadError('')
        setLoadedPaymentId(paymentId)
      })
      .catch((error) => {
        if (!isActive) return
        setPayment(null)
        setLoadError(
          error?.response?.data?.message ||
            'Không thể tải thông tin giao dịch thanh toán.'
        )
        setLoadedPaymentId(paymentId)
      })

    return () => {
      isActive = false
    }
  }, [paymentId, reloadTick])

  // Xóa khóa idempotency tương ứng sau khi khoản thanh toán đã được áp dụng thành công
  useEffect(() => {
    if (
      payment?.status === 'SUCCEEDED' &&
      payment?.allocationStatus === 'APPLIED' &&
      payment?.bookingId
    ) {
      if (payment.kind === 'BALANCE') {
        clearBalanceRequestKey(payment.bookingId)
      } else {
        clearDepositRequestKey(payment.bookingId)
      }
    }
  }, [
    payment?.status,
    payment?.allocationStatus,
    payment?.bookingId,
    payment?.kind,
  ])

  // Chỉ đọc trạng thái từ backend. Việc tra cứu VNPay qua /sync do khách chủ động.
  useEffect(() => {
    if (!paymentId || loadedPaymentId !== paymentId || !isPendingVerification || isSyncing) {
      return
    }

    const expiresAtMs = Date.parse(expiresAt)
    let isActive = true
    let inFlight = false
    let timer

    function scheduleNextPoll() {
      if (!isActive || document.hidden) return
      const delay = getNextPollDelay(expiresAtMs, pollAttemptsRef.current)
      if (delay === null) return
      timer = setTimeout(() => {
        pollAttemptsRef.current += 1
        refreshPayment()
      }, delay)
    }

    async function refreshPayment() {
      clearTimeout(timer)
      if (!isActive || document.hidden || inFlight) return
      inFlight = true
      try {
        const latest = await getCustomerPaymentDetail(paymentId)
        if (isActive) setPayment(latest)
      } catch {
        // Giữ kết quả gần nhất khi mạng lỗi và tiếp tục theo lịch.
      } finally {
        inFlight = false
        scheduleNextPoll()
      }
    }

    scheduleNextPoll()
    document.addEventListener('visibilitychange', refreshPayment)

    return () => {
      isActive = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refreshPayment)
    }
  }, [paymentId, loadedPaymentId, isPendingVerification, isSyncing, expiresAt])

  // Đếm ngược khóa nút đồng bộ khi gặp 429 PAYMENT_SYNC_TOO_SOON
  useEffect(() => {
    if (syncCooldownSeconds <= 0) return

    const timer = setInterval(() => {
      setSyncCooldownSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer)
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(timer)
  }, [syncCooldownSeconds])

  const handleSyncPayment = async () => {
    if (!paymentId || isSyncing || syncCooldownSeconds > 0) return
    setIsSyncing(true)
    try {
      const updated = await syncCustomerPayment(paymentId)
      setPayment(updated)
      setLoadedPaymentId(paymentId)
      toast.success('Đã cập nhật trạng thái giao dịch.')
    } catch (error) {
      const status = error?.response?.status
      const errorData = error?.response?.data
      const code = errorData?.code

      if (status === 429 || code === 'PAYMENT_SYNC_TOO_SOON') {
        const retryHeader =
          error?.response?.headers?.['retry-after'] ||
          error?.response?.headers?.['Retry-After']
        const seconds = Math.max(1, parseInt(retryHeader, 10) || 10)
        setSyncCooldownSeconds(seconds)
        toast.error(
          errorData?.message ||
            `Bạn thao tác quá nhanh. Vui lòng đồng bộ lại sau ${seconds} giây.`
        )
        return
      }

      if (
        status === 503 ||
        code === 'PAYMENT_GATEWAY_UNAVAILABLE' ||
        code === 'PAYMENT_GATEWAY_DISABLED'
      ) {
        toast.error(
          errorData?.message ||
            'Cổng thanh toán VNPay tạm thời không phản hồi. Vui lòng thử lại sau.'
        )
        return
      }

      toast.error(
        errorData?.message || 'Không thể đồng bộ trạng thái giao dịch lúc này.'
      )
    } finally {
      setIsSyncing(false)
    }
  }

  const handleRetryPayment = async () => {
    if (!payment?.bookingId || isRetrying) return
    const retryIsBalance = payment.kind === 'BALANCE'
    const resetRequestKey = retryIsBalance
      ? resetBalanceRequestKey
      : resetDepositRequestKey
    const clearRequestKey = retryIsBalance
      ? clearBalanceRequestKey
      : clearDepositRequestKey
    const createPaymentAttempt = retryIsBalance
      ? createBalancePayment
      : createDepositPayment

    setIsRetrying(true)
    try {
      const freshKey = resetRequestKey(payment.bookingId)
      const data = await createPaymentAttempt(payment.bookingId, freshKey)

      if (data?.paymentUrl) {
        window.location.assign(data.paymentUrl)
        return
      }

      resetRequestKey(payment.bookingId)
      if (data?.id) {
        if (Number(data.id) === paymentId) {
          triggerReload()
        } else {
          navigate(`/payments/result?paymentId=${data.id}`, { replace: true })
        }
        return
      }

      toast.error('Không thể khởi tạo đường dẫn thanh toán mới.')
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
        if (Number(errorData.existingPaymentId) === paymentId) {
          triggerReload()
        } else {
          navigate(`/payments/result?paymentId=${errorData.existingPaymentId}`, {
            replace: true,
          })
        }
        return
      }

      if (
        status === 409 &&
        (code === 'BOOKING_EXPIRED' || code === 'BOOKING_NOT_PAYABLE')
      ) {
        clearRequestKey(payment.bookingId)
        toast.error(
          message ||
            (retryIsBalance
              ? 'Đơn đặt lịch hiện không thể thanh toán phần còn lại.'
              : 'Đơn đặt lịch không còn trong thời hạn thanh toán cọc.')
        )
        if (paymentId) {
          triggerReload()
        }
        return
      }

      if (status === 409 && code === 'IDEMPOTENCY_KEY_CONFLICT') {
        resetRequestKey(payment.bookingId)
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

      toast.error(message || 'Không thể khởi tạo lượt thanh toán mới lúc này.')
    } finally {
      setIsRetrying(false)
    }
  }

  // Thiếu hoặc sai định dạng paymentId (ví dụ returnStatus=unverified khi chữ ký không hợp lệ)
  if (!paymentId) {
    return (
      <div className="flex-1 py-14 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="nestify-card nestify-section-enter max-w-2xl mx-auto p-6 sm:p-8 space-y-5">
          <StatusText
            tone="danger"
            icon={XCircle}
            label="Chưa thể xác minh giao dịch"
          />
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-bold text-ink">
              Không thể xác minh thông tin giao dịch
            </h1>
            <p className="text-sm text-neutral-600 leading-relaxed">
              Đường dẫn trả về không chứa mã giao dịch hợp lệ hoặc chưa được xác thực. Vui lòng kiểm tra trạng thái thanh toán trực tiếp trong danh sách đơn đặt của bạn.
            </p>
          </div>
          <div className="pt-2">
            <Button
              type="button"
              variant="primary"
              size="md"
              leftIcon={<ArrowLeft className="w-4 h-4" aria-hidden="true" />}
              onClick={() => navigate('/customer/bookings')}
            >
              Về danh sách đơn đặt
            </Button>
          </div>
        </div>
      </div>
    )
  }

  if (isLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-24 px-4 font-sans">
        <Loader2 className="w-8 h-8 text-primary-600 animate-spin mb-3" />
        <p className="text-sm font-medium text-neutral-500">
          Đang kiểm tra trạng thái giao dịch...
        </p>
      </div>
    )
  }

  if (loadError || !payment) {
    return (
      <div className="flex-1 py-14 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="nestify-card nestify-section-enter max-w-2xl mx-auto p-6 sm:p-8 space-y-5">
          <StatusText
            tone="danger"
            icon={XCircle}
            label="Không tải được giao dịch"
          />
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-bold text-ink">
              Không thể lấy thông tin giao dịch
            </h1>
            <p className="text-sm text-neutral-600 leading-relaxed">
              {loadError || 'Giao dịch không tồn tại hoặc không thuộc tài khoản hiện tại.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button
              type="button"
              variant="primary"
              size="md"
              leftIcon={<RefreshCw className="w-4 h-4" aria-hidden="true" />}
              onClick={triggerReload}
            >
              Tải lại
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => navigate('/customer/bookings')}
            >
              Về danh sách đơn đặt
            </Button>
          </div>
        </div>
      </div>
    )
  }

  const {
    kind,
    status,
    allocationStatus,
    bookingId,
    bookingStatus,
    merchantReference,
    expectedAmountVnd,
    receivedAmountVnd,
    refundDueVnd,
    refundReason,
    environment,
    gatewayPaidAt,
    succeededAt,
    failureReason,
  } = payment

  const isBalance = kind === 'BALANCE'
  const isAppliedSuccess =
    status === 'SUCCEEDED' && allocationStatus === 'APPLIED'
  const isReturnRequired =
    status === 'SUCCEEDED' && allocationStatus === 'RETURN_REQUIRED'
  const isUnresolvedSuccess =
    status === 'SUCCEEDED' && !isAppliedSuccess && !isReturnRequired
  const isUnknown = status === 'UNKNOWN'
  const isFailedOrExpired = status === 'FAILED' || status === 'EXPIRED'

  const canSync = SYNCABLE_STATUSES.has(status)
  const canRetryPayment = isBalance
    ? isFailedOrExpired && bookingStatus === BOOKING_STATUS.COMPLETED
    : isFailedOrExpired && bookingStatus === BOOKING_STATUS.PENDING_DEPOSIT

  let statusIndicator = {
    tone: 'warning',
    icon: Loader2,
    spin: true,
    label: 'Đang chờ xác minh từ VNPay',
  }
  let heading = 'Giao dịch đang chờ xác nhận'
  let summaryText = ''

  if (isPendingVerification) {
    statusIndicator = {
      tone: 'warning',
      icon: Loader2,
      spin: true,
      label: 'Đang chờ xác minh từ VNPay',
    }
    heading = 'Giao dịch đang chờ xác nhận'
    summaryText =
      'Hệ thống đang chờ kết quả chính thức từ cổng thanh toán VNPay. Bạn có thể đợi cập nhật tự động hoặc bấm đồng bộ.'
  } else if (isAppliedSuccess) {
    statusIndicator = {
      tone: 'success',
      icon: CheckCircle2,
      spin: false,
      label: isBalance
        ? 'Thanh toán 70% phần còn lại thành công'
        : 'Thanh toán cọc 30% thành công',
    }
    heading = isBalance
      ? 'Đơn đã thanh toán đủ 100%'
      : 'Đã ghi nhận tiền đặt cọc'
    summaryText = isBalance
      ? 'Khoản thanh toán phần còn lại đã được xác nhận.'
      : 'Đơn đặt lịch của bạn đã được xác nhận.'
  } else if (isReturnRequired) {
    statusIndicator = {
      tone: 'warning',
      icon: AlertTriangle,
      spin: false,
      label: 'Đã ghi nhận tiền, phát sinh nghĩa vụ hoàn',
    }
    heading = 'Khoản thanh toán cần hoàn lại'
    summaryText =
      'Hệ thống đã ghi nhận số tiền thực thu nhưng không áp dụng xác nhận cho đơn hàng này. Khoản hoàn tiền sẽ được xử lý theo ghi nhận bên dưới.'
  } else if (isUnresolvedSuccess) {
    statusIndicator = {
      tone: 'warning',
      icon: AlertTriangle,
      spin: false,
      label: 'Đã ghi nhận tiền, đang chờ đối soát hoàn tiền',
    }
    heading = 'Đang đối soát khoản hoàn tiền'
    summaryText =
      'Hệ thống đã ghi nhận tiền thực thu và đang kiểm tra phương án hoàn lại phù hợp cho giao dịch này.'
  } else if (isUnknown) {
    statusIndicator = {
      tone: 'warning',
      icon: AlertTriangle,
      spin: false,
      label: 'Giao dịch đang chờ đối soát',
    }
    heading = 'Cần xác minh thêm với cổng thanh toán'
    summaryText =
      'Hệ thống tạm giữ không tạo lượt thanh toán mới để tránh trừ tiền hai lần. Vui lòng đồng bộ lại trạng thái sau ít phút.'
  } else if (isFailedOrExpired) {
    statusIndicator = {
      tone: 'danger',
      icon: XCircle,
      spin: false,
      label:
        status === 'EXPIRED'
          ? 'Phiên thanh toán đã hết hạn'
          : 'Thanh toán chưa thành công',
    }
    heading = isBalance
      ? 'Chưa hoàn tất thanh toán 70%'
      : 'Chưa hoàn tất đặt cọc'
    summaryText = failureReason || ''
  }

  const bookingDetailUrl = bookingId
    ? `/customer/bookings/${bookingId}`
    : '/customer/bookings'

  const syncButtonLabel =
    syncCooldownSeconds > 0
      ? `Đồng bộ lại sau ${syncCooldownSeconds}s`
      : 'Đồng bộ trạng thái'

  return (
    <div className="flex-1 py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-2xl mx-auto space-y-6">
        <SpotlightCard
          interactive={false}
          topAccent
          className="is-active nestify-section-enter p-7 sm:p-8 space-y-6"
        >
          {/* Header trạng thái đã xác minh */}
          <div className="flex items-start gap-4 border-b border-[#edf3fc] pb-5">
            {isAppliedSuccess && (
              <AnimatedCheckmark size={52} className="mt-0.5" />
            )}
            <div className="space-y-2 min-w-0 flex-1">
              <StatusText
                tone={statusIndicator.tone}
                icon={statusIndicator.icon}
                spin={statusIndicator.spin}
                label={statusIndicator.label}
              />
              <h1 className="font-display text-2xl font-bold text-ink tracking-tight">
                {heading}
              </h1>
              {summaryText && (
                <p className="text-sm text-neutral-600 leading-relaxed">
                  {summaryText}
                </p>
              )}
              {isFailedOrExpired && !canRetryPayment && (
                <p className="text-sm text-neutral-500">
                  {isBalance
                    ? 'Đơn đặt lịch hiện không thể thanh toán phần còn lại.'
                    : 'Đơn đặt lịch không còn trong thời hạn đặt cọc.'}
                </p>
              )}
            </div>
          </div>

          {/* Danh sách thông tin giao dịch phân tách bằng hairline */}
          <div className="divide-y divide-[#edf3fc]">
            <InfoRow
              label="Loại thanh toán"
              value={isBalance ? 'Phần còn lại (70%)' : 'Tiền cọc (30%)'}
              valueClassName="text-ink font-medium"
            />

            {isAppliedSuccess && (
              <InfoRow
                label="Số tiền đã thanh toán"
                value={
                  receivedAmountVnd != null ? (
                    <CountUpVnd value={receivedAmountVnd} />
                  ) : (
                    formatVerifiedAmount(receivedAmountVnd)
                  )
                }
                valueClassName="text-emerald-700 font-bold text-base tabular-nums"
              />
            )}

            {(isReturnRequired || isUnresolvedSuccess) && (
              <InfoRow
                label="Số tiền đã ghi nhận"
                value={formatVerifiedAmount(receivedAmountVnd)}
                valueClassName="text-ink font-semibold tabular-nums"
              />
            )}

            {(isPendingVerification || isUnknown || isFailedOrExpired) && (
              <InfoRow
                label={
                  isBalance ? 'Số tiền còn lại yêu cầu' : 'Số tiền cọc yêu cầu'
                }
                value={formatVnd(expectedAmountVnd)}
                valueClassName="text-ink font-semibold tabular-nums"
              />
            )}

            {isReturnRequired && refundDueVnd != null && (
              <InfoRow
                label="Số tiền cần hoàn lại"
                value={formatVnd(refundDueVnd)}
                valueClassName="text-amber-700 font-bold text-base tabular-nums"
              />
            )}

            {isAppliedSuccess && refundDueVnd > 0 && (
              <InfoRow
                label="Khoản hoàn theo chính sách"
                value={formatVnd(refundDueVnd)}
                valueClassName="text-emerald-700 font-semibold tabular-nums"
              />
            )}

            {(isReturnRequired || (isAppliedSuccess && refundDueVnd > 0)) &&
              refundReason && (
                <InfoRow
                  label="Lý do hoàn tiền"
                  value={
                    REFUND_REASON_LABELS[refundReason] ||
                    'Cần đối soát hoàn tiền'
                  }
                  valueClassName="text-ink font-medium"
                />
              )}

            <InfoRow
              label="Mã giao dịch"
              value={merchantReference || '—'}
              valueClassName="text-ink font-mono text-xs sm:text-sm font-semibold tabular-nums"
            />

            {(isAppliedSuccess || isReturnRequired || isUnresolvedSuccess) && (
              <InfoRow
                label="Thời gian thanh toán"
                value={formatDateTimeVi(gatewayPaidAt || succeededAt)}
                valueClassName="text-ink font-medium tabular-nums"
              />
            )}

            {isPendingVerification && expiresAt && (
              <InfoRow
                label="Hạn xác nhận giao dịch"
                value={formatDateTimeVi(expiresAt)}
                valueClassName="text-ink font-medium tabular-nums"
              />
            )}

            {isUnknown && failureReason && (
              <InfoRow
                label="Ghi nhận từ cổng thanh toán"
                value={failureReason}
                valueClassName="text-neutral-700"
              />
            )}

            <InfoRow
              label="Trạng thái đơn hàng"
              value={getBookingStatusLabel(bookingStatus)}
              valueClassName="text-ink font-semibold"
            />

            {environment === 'sandbox' && (
              <InfoRow
                label="Môi trường cổng thanh toán"
                value="Môi trường thử nghiệm VNPay Sandbox"
                valueClassName="text-neutral-500 text-xs sm:text-sm"
              />
            )}
          </div>

          {/* Cụm nút hành động */}
          {(() => {
            const hasSupportAction = Boolean(
              (isReturnRequired || isUnresolvedSuccess) && bookingId
            )
            const actionCount =
              2 +
              (canRetryPayment ? 1 : 0) +
              (canSync ? 1 : 0) +
              (hasSupportAction ? 1 : 0) +
              (isAppliedSuccess ? 1 : 0)
            const gridColsClass =
              actionCount === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
            const spanPrimaryTwoCols = actionCount === 5

            return (
              <div
                className={`grid grid-cols-1 ${gridColsClass} gap-2.5 pt-3 border-t border-neutral-100`}
              >
                {canRetryPayment && (
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    fullWidth
                    isLoading={isRetrying}
                    disabled={isSyncing}
                    leftIcon={<CreditCard className="w-4 h-4" aria-hidden="true" />}
                    onClick={handleRetryPayment}
                    className={`whitespace-nowrap ${
                      spanPrimaryTwoCols ? 'sm:col-span-2' : ''
                    }`}
                  >
                    Thử thanh toán lại
                  </Button>
                )}

                {canSync && (
                  <Button
                    type="button"
                    variant={canRetryPayment ? 'secondary' : 'primary'}
                    size="md"
                    fullWidth
                    isLoading={isSyncing}
                    disabled={syncCooldownSeconds > 0 || isRetrying}
                    leftIcon={<RefreshCw className="w-4 h-4" aria-hidden="true" />}
                    onClick={handleSyncPayment}
                    className={`whitespace-nowrap ${
                      !canRetryPayment && spanPrimaryTwoCols ? 'sm:col-span-2' : ''
                    }`}
                  >
                    {syncButtonLabel}
                  </Button>
                )}

                <Button
                  type="button"
                  variant={canSync || canRetryPayment ? 'secondary' : 'primary'}
                  size="md"
                  fullWidth
                  onClick={() => navigate(bookingDetailUrl)}
                  className="whitespace-nowrap"
                >
                  Xem chi tiết đơn hàng
                </Button>

                {hasSupportAction && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    fullWidth
                    leftIcon={<LifeBuoy className="w-4 h-4" aria-hidden="true" />}
                    onClick={() =>
                      navigate(`/customer/complaints?bookingId=${bookingId}`)
                    }
                    className="whitespace-nowrap"
                  >
                    Gửi yêu cầu hỗ trợ
                  </Button>
                )}

                {isAppliedSuccess && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    fullWidth
                    onClick={() => navigate('/customer/bookings')}
                    className="whitespace-nowrap"
                  >
                    Danh sách đơn đặt
                  </Button>
                )}

                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  fullWidth
                  onClick={() =>
                    navigate(
                      bookingId
                        ? `/customer/payments?bookingId=${bookingId}`
                        : '/customer/payments'
                    )
                  }
                  className="whitespace-nowrap"
                >
                  Lịch sử thanh toán
                </Button>
              </div>
            )
          })()}
        </SpotlightCard>
      </div>
    </div>
  )
}

export default PaymentResultPage
