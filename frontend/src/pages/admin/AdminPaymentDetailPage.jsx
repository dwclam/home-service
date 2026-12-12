import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  CreditCard,
  ShieldAlert,
  History,
  Eye,
  RotateCcw,
  XCircle,
  Radio,
  Landmark,
  Copy,
  Check,
  Plus,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getAdminPaymentDetail,
  syncAdminPayment,
  reprocessAdminGatewayEvent,
  resolveAdminUnknownPaymentFailed,
  extractRetryAfterSeconds,
} from '../../features/admin/paymentReconciliationApi'
import { createAdminRefund } from '../../features/admin/refundApi'
import {
  BOOKING_STATUS_CONFIG,
  PAYMENT_STATUS_CONFIG,
  PAYMENT_KIND_LABELS,
  PAYMENT_ALLOCATION_CONFIG,
  REFUND_REASON_LABELS,
  REFUND_STATUS_CONFIG,
  REFUND_FAILURE_CODE_LABELS,
  GATEWAY_EVENT_TYPE_LABELS,
  GATEWAY_EVENT_STATUS_CONFIG,
} from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { GatewayEventPayloadModal } from '../../features/admin/components/GatewayEventPayloadModal'
import { AdminResolveUnknownPaymentModal } from '../../features/admin/components/AdminResolveUnknownPaymentModal'
import { AdminCreateRefundModal } from '../../features/admin/components/AdminCreateRefundModal'
import { formatDateTimeVi } from '../../lib/date'

const AUDIT_ACTION_LABELS = {
  ADMIN_SYNC_PAYMENT: 'Đồng bộ giao dịch từ cổng',
  ADMIN_RESOLVE_UNKNOWN_PAYMENT_FAILED: 'Đóng giao dịch chưa thu thành thất bại',
  ADMIN_REPROCESS_GATEWAY_EVENT: 'Xử lý lại sự kiện cổng',
}

const GATEWAY_OUTCOME_LABELS = {
  SUCCEEDED: 'Cổng xác nhận đã thu',
  PENDING: 'Đang chờ tại cổng',
  FAILED: 'Cổng báo thất bại',
  EXPIRED: 'Hết hạn tại cổng',
  NOT_FOUND: 'Không tìm thấy trên cổng',
  UNKNOWN: 'Chưa rõ kết quả',
}

const RECONCILIATION_STATUS_LABELS = {
  APPLIED: 'Đã áp dụng kết quả',
  ALREADY_CONFIRMED: 'Đã ghi nhận trước đó',
  ORDER_NOT_FOUND: 'Không khớp giao dịch',
  AMOUNT_MISMATCH_RECORDED: 'Ghi nhận sai lệch số tiền',
  AMOUNT_MISMATCH_UNAPPLIED: 'Sai lệch số tiền chưa áp dụng',
  UNKNOWN_OUTCOME_RECORDED: 'Ghi nhận kết quả chưa rõ',
  CONFLICT_NEEDS_REVIEW: 'Xung đột dữ liệu cần kiểm tra',
}

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount))} đ`

const formatVndOrUnknown = (amount, fallback = 'Chưa xác định') =>
  amount === null || amount === undefined ? fallback : formatVnd(amount)

const getPaymentStatusLabel = (status) =>
  PAYMENT_STATUS_CONFIG[status]?.label || status || '—'

const getAllocationLabel = (status) =>
  status ? PAYMENT_ALLOCATION_CONFIG[status]?.label || status : 'Chưa ghi nhận'

export const AdminPaymentDetailPage = () => {
  const { paymentId } = useParams()
  return <AdminPaymentDetailContent key={paymentId} paymentId={paymentId} />
}

const AdminPaymentDetailContent = ({ paymentId }) => {
  const navigate = useNavigate()
  const [payment, setPayment] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  const [isSyncing, setIsSyncing] = useState(false)
  const [syncCooldown, setSyncCooldown] = useState(0)
  const [reprocessingEventId, setReprocessingEventId] = useState(null)
  const [isResolveModalOpen, setIsResolveModalOpen] = useState(false)
  const [isCreateRefundModalOpen, setIsCreateRefundModalOpen] = useState(false)
  const [selectedPayloadEvent, setSelectedPayloadEvent] = useState(null)
  const [copiedAccount, setCopiedAccount] = useState(false)

  const detailAbortRef = useRef(null)
  const activePaymentIdRef = useRef(paymentId)

  useEffect(() => {
    activePaymentIdRef.current = paymentId
  }, [paymentId])

  useEffect(() => {
    if (syncCooldown <= 0) return undefined
    const timer = setInterval(() => {
      setSyncCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [syncCooldown])

  const triggerReload = () => {
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    detailAbortRef.current?.abort()
    const controller = new AbortController()
    detailAbortRef.current = controller

    let isMounted = true
    const fetchDetail = async () => {
      try {
        const data = await getAdminPaymentDetail(paymentId, {
          signal: controller.signal,
        })
        if (!isMounted || controller.signal.aborted) return
        setPayment(data)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted || controller.signal.aborted || error?.code === 'ERR_CANCELED') {
          return
        }
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải chi tiết giao dịch thanh toán.'
        )
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setIsLoading(false)
        }
      }
    }

    fetchDetail()
    return () => {
      isMounted = false
      controller.abort()
    }
  }, [paymentId, reloadTick])

  const handleSync = async () => {
    if (!payment?.id || isSyncing || syncCooldown > 0) return
    const targetId = String(payment.id)
    setIsSyncing(true)
    try {
      const res = await syncAdminPayment(payment.id)
      if (activePaymentIdRef.current !== targetId) return
      // Hủy mọi GET cũ đang bay trước khi áp dụng kết quả POST mới nhất
      detailAbortRef.current?.abort()
      const fresh = res.data
      if (fresh) {
        setPayment(fresh)
        setErrorMessage('')
      }

      if (fresh?.status === 'UNKNOWN') {
        toast('Giao dịch vẫn chưa rõ kết quả từ cổng thanh toán.')
      } else if (
        fresh?.status === 'SUCCEEDED' &&
        (fresh?.allocationStatus === 'RETURN_REQUIRED' ||
          fresh?.allocationStatus === 'UNRESOLVED')
      ) {
        toast('Đã cập nhật từ cổng. Khoản thu cần tiếp tục rà soát hoặc hoàn trả.')
      } else {
        toast.success(res.message)
      }
    } catch (error) {
      if (activePaymentIdRef.current !== targetId) return
      const status = error?.response?.status
      const apiErr = error?.response?.data
      if (status === 429 || apiErr?.code === 'PAYMENT_SYNC_TOO_SOON') {
        const seconds = extractRetryAfterSeconds(error)
        setSyncCooldown(seconds)
        toast.error(
          apiErr?.message ||
            `Bạn vừa đồng bộ giao dịch này. Vui lòng thử lại sau ${seconds} giây.`
        )
        return
      }
      toast.error(
        apiErr?.message || 'Không thể đồng bộ trạng thái giao dịch lúc này.'
      )
    } finally {
      if (activePaymentIdRef.current === targetId) {
        setIsSyncing(false)
      }
    }
  }

  const handleConfirmResolveFailed = async ({ reason }) => {
    if (!payment?.id) return
    const targetId = String(payment.id)
    try {
      const res = await resolveAdminUnknownPaymentFailed(payment.id, { reason })
      if (activePaymentIdRef.current !== targetId) return
      detailAbortRef.current?.abort()
      if (res.data) {
        setPayment(res.data)
        setErrorMessage('')
      }
      setIsResolveModalOpen(false)
      toast.success(res.message)
    } catch (error) {
      if (activePaymentIdRef.current !== targetId) return
      const status = error?.response?.status
      const apiErr = error?.response?.data
      toast.error(
        apiErr?.message || 'Không thể đóng giao dịch chưa thu lúc này.'
      )
      if (status === 409 || apiErr?.code === 'PAYMENT_RESOLUTION_NOT_ALLOWED') {
        setIsResolveModalOpen(false)
        triggerReload()
      }
    }
  }

  const handleReprocessEvent = async (eventRow) => {
    if (!eventRow?.id || reprocessingEventId !== null) return
    const targetPaymentId = String(paymentId)
    setReprocessingEventId(eventRow.id)
    try {
      const res = await reprocessAdminGatewayEvent(eventRow.id)
      if (activePaymentIdRef.current !== targetPaymentId) return
      detailAbortRef.current?.abort()
      const updatedEvent = res.data
      if (updatedEvent?.processingStatus === 'NEEDS_REVIEW') {
        toast.error(
          updatedEvent.processingError ||
            'Sự kiện vẫn cần kiểm tra tiếp sau khi xử lý lại.'
        )
      } else {
        toast.success(res.message)
      }
      triggerReload()
    } catch (error) {
      if (activePaymentIdRef.current !== targetPaymentId) return
      const apiErr = error?.response?.data
      toast.error(
        apiErr?.message || 'Không thể xử lý lại sự kiện cổng thanh toán.'
      )
      if (error?.response?.status === 409) {
        triggerReload()
      }
    } finally {
      if (activePaymentIdRef.current === targetPaymentId) {
        setReprocessingEventId(null)
      }
    }
  }

  const handleConfirmCreateRefund = async ({ note }) => {
    if (!payment?.id) return
    const targetId = String(payment.id)
    try {
      const res = await createAdminRefund(payment.id, { note })
      if (activePaymentIdRef.current !== targetId) return
      detailAbortRef.current?.abort()
      setIsCreateRefundModalOpen(false)
      toast.success(res.message)
      if (res.data?.id) {
        navigate(`/admin/refunds/${res.data.id}`)
      } else {
        triggerReload()
      }
    } catch (error) {
      if (activePaymentIdRef.current !== targetId) return
      const status = error?.response?.status
      const apiErr = error?.response?.data
      toast.error(apiErr?.message || 'Không thể tạo lệnh hoàn tiền lúc này.')
      if (status === 409) {
        setIsCreateRefundModalOpen(false)
        triggerReload()
      }
    }
  }

  const handleCopyAccountNumber = async (accountNumber) => {
    if (!accountNumber) return
    try {
      await navigator.clipboard.writeText(accountNumber)
      setCopiedAccount(true)
      toast.success('Đã sao chép số tài khoản nhận hoàn.')
      setTimeout(() => setCopiedAccount(false), 1800)
    } catch {
      toast.error('Không thể sao chép số tài khoản.')
    }
  }

  if (isLoading && !payment) {
    return (
      <div className="space-y-4 font-sans">
        <div className="h-10 w-72 bg-neutral-200 rounded-md animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="h-64 bg-white border border-neutral-200 rounded-md animate-pulse" />
          <div className="h-64 bg-white border border-neutral-200 rounded-md animate-pulse" />
        </div>
      </div>
    )
  }

  if (errorMessage && !payment) {
    return (
      <div className="bg-white border border-neutral-200 rounded-md p-8 text-center space-y-4 font-sans">
        <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
        <p className="text-sm text-neutral-700">{errorMessage}</p>
        <div className="flex items-center justify-center gap-3">
          <Link to="/admin/payments">
            <Button variant="secondary" size="sm">
              Quay lại danh sách
            </Button>
          </Link>
          <Button variant="primary" size="sm" onClick={triggerReload}>
            Thử lại
          </Button>
        </div>
      </div>
    )
  }

  if (!payment) return null

  const canSync = payment.status !== 'SUCCEEDED'
  const canResolveFailed = payment.status === 'UNKNOWN'
  const openRefund = (payment.refunds || []).find(
    (r) => r.status === 'PENDING' || r.status === 'UNKNOWN'
  )
  const canCreateRefund =
    payment.status === 'SUCCEEDED' &&
    payment.allocationStatus !== 'UNRESOLVED' &&
    payment.remainingRefundVnd > 0 &&
    !payment.hasPendingRefund &&
    !openRefund &&
    Boolean(payment.customerRefundBankAccount)
  const isOverRefunded =
    payment.remainingRefundVnd !== null &&
    payment.remainingRefundVnd !== undefined &&
    payment.remainingRefundVnd < 0

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-2">
          <Link
            to="/admin/payments"
            className="inline-flex items-center gap-1.5 text-sm text-neutral-600 hover:text-primary-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Đối soát giao dịch</span>
          </Link>

          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-bold text-ink">
              Chi tiết giao dịch
            </h1>
            <StatusBadge
              status={payment.status}
              configMap={PAYMENT_STATUS_CONFIG}
            />
            {payment.allocationStatus && (
              <StatusBadge
                status={payment.allocationStatus}
                configMap={PAYMENT_ALLOCATION_CONFIG}
              />
            )}
          </div>

          <p className="font-mono text-xs text-neutral-500 break-all">
            {payment.merchantReference}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canCreateRefund && (
            <Button
              type="button"
              variant="primary"
              size="md"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={() => setIsCreateRefundModalOpen(true)}
            >
              Tạo lệnh hoàn tiền
            </Button>
          )}

          {openRefund && (
            <Link to={`/admin/refunds/${openRefund.id}`}>
              <Button
                type="button"
                variant="primary"
                size="md"
                rightIcon={<ArrowRight className="w-4 h-4" />}
              >
                Xử lý lệnh hoàn đang chờ
              </Button>
            </Link>
          )}

          {canSync && (
            <Button
              type="button"
              variant="primary"
              size="md"
              leftIcon={<Radio className="w-4 h-4" />}
              isLoading={isSyncing}
              disabled={syncCooldown > 0 || isSyncing}
              onClick={handleSync}
            >
              {syncCooldown > 0
                ? `Đồng bộ lại sau ${syncCooldown}s`
                : 'Đồng bộ từ cổng'}
            </Button>
          )}

          {canResolveFailed && (
            <Button
              type="button"
              variant="danger"
              size="md"
              leftIcon={<XCircle className="w-4 h-4" />}
              onClick={() => setIsResolveModalOpen(true)}
            >
              Đóng thất bại
            </Button>
          )}

          <Button
            type="button"
            variant="secondary"
            size="md"
            leftIcon={<RefreshCw className="w-4 h-4" />}
            onClick={triggerReload}
            disabled={isLoading}
          >
            Làm mới
          </Button>
        </div>
      </div>

      {/* Cảnh báo lỗi hoặc sai lệch */}
      {payment.failureReason && (
        <div className="bg-amber-50 border border-amber-200 rounded-md p-4 flex items-start gap-2.5 text-sm text-amber-900">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <p className="font-semibold">Ghi nhận từ cổng / đối soát</p>
            <p className="mt-0.5 text-xs leading-relaxed">
              {payment.failureReason}
            </p>
          </div>
        </div>
      )}

      {isOverRefunded && (
        <div className="bg-red-50 border border-red-200 rounded-md p-4 flex items-start gap-2.5 text-sm text-red-800">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <div>
            <p className="font-semibold">Cảnh báo hoàn vượt nghĩa vụ</p>
            <p className="mt-0.5 text-xs tabular-nums">
              Số tiền thực hoàn đã vượt quá tổng nghĩa vụ hoàn ({formatVnd(payment.remainingRefundVnd)}).
            </p>
          </div>
        </div>
      )}

      {/* Tài khoản nhận hoàn của khách hàng (hiển thị nổi bật ngay đầu trang chi tiết) */}
      {(payment.customerRefundBankAccount ||
        (payment.refundDueVnd != null && payment.refundDueVnd > 0)) && (
        <section
          className={`bg-white border rounded-md p-5 space-y-4 ${
            payment.customerRefundBankAccount && payment.remainingRefundVnd > 0
              ? 'border-primary-200'
              : 'border-neutral-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-primary-600" />
              <h2 className="text-base font-semibold text-ink">
                Tài khoản nhận hoàn của khách hàng
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {payment.customerRefundBankAccount?.updatedAt && (
                <span className="text-xs text-neutral-500 tabular-nums">
                  Cập nhật:{' '}
                  {formatDateTimeVi(payment.customerRefundBankAccount.updatedAt)}
                </span>
              )}
              {canCreateRefund && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus className="w-3.5 h-3.5" />}
                  onClick={() => setIsCreateRefundModalOpen(true)}
                >
                  Tạo lệnh hoàn tiền
                </Button>
              )}
            </div>
          </div>

          {payment.customerRefundBankAccount ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
              <div>
                <p className="text-xs text-neutral-500">Ngân hàng</p>
                <p className="font-semibold text-ink mt-0.5">
                  {payment.customerRefundBankAccount.bankName}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Số tài khoản</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="font-mono font-semibold text-ink tabular-nums break-all">
                    {payment.customerRefundBankAccount.accountNumber ||
                      payment.customerRefundBankAccount.maskedAccountNumber}
                  </span>
                  {payment.customerRefundBankAccount.accountNumber && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyAccountNumber(
                          payment.customerRefundBankAccount.accountNumber
                        )
                      }
                      aria-label="Sao chép số tài khoản"
                      className="p-1 text-neutral-400 hover:text-neutral-600 transition-colors cursor-pointer bg-transparent border-0"
                    >
                      {copiedAccount ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Chủ tài khoản</p>
                <p className="font-semibold text-ink mt-0.5">
                  {payment.customerRefundBankAccount.accountHolderName}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-amber-800">
              Khách hàng chưa cung cấp thông tin tài khoản nhận hoàn cho đơn hàng
              này. Khi khách gửi số tài khoản ở màn lịch sử thanh toán, thông tin
              sẽ hiện tại đây để bạn tạo lệnh hoàn tiền.
            </p>
          )}
        </section>
      )}

      {/* Hai cột thông tin tổng quan */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Thông tin giao dịch & đơn hàng */}
        <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-neutral-100 pb-3">
            <h2 className="text-base font-semibold text-ink">
              Thông tin giao dịch
            </h2>
            <CreditCard className="w-4 h-4 text-neutral-400" />
          </div>

          <dl className="divide-y divide-neutral-100 text-sm">
            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <dt className="text-neutral-500">Đơn đặt lịch</dt>
              <dd className="flex flex-wrap items-center gap-2 sm:justify-end">
                <Link
                  to={`/admin/bookings/${payment.bookingId}`}
                  className="font-semibold text-primary-600 hover:underline tabular-nums"
                >
                  {payment.bookingCode}
                </Link>
                <StatusBadge
                  status={payment.bookingStatus}
                  configMap={BOOKING_STATUS_CONFIG}
                />
              </dd>
            </div>

            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <dt className="text-neutral-500">Loại khoản thu</dt>
              <dd className="font-medium text-ink">
                {PAYMENT_KIND_LABELS[payment.kind] || payment.kind}
              </dd>
            </div>

            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <dt className="text-neutral-500">Cổng thanh toán</dt>
              <dd className="font-medium text-ink">{payment.processor || '—'}</dd>
            </div>

            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <dt className="text-neutral-500">Mã giao dịch phía cổng</dt>
              <dd className="font-mono text-xs font-medium text-ink break-all">
                {payment.externalTransactionId || '—'}
              </dd>
            </div>

            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <dt className="text-neutral-500">Khách hàng</dt>
              <dd className="sm:text-right">
                <p className="font-medium text-ink">
                  {payment.customerDisplayName || '—'}
                </p>
                {payment.customerEmail && (
                  <p className="text-xs text-neutral-500 break-all">
                    {payment.customerEmail}
                  </p>
                )}
              </dd>
            </div>

            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <dt className="text-neutral-500">Thời điểm tạo</dt>
              <dd className="font-medium text-ink tabular-nums">
                {formatDateTimeVi(payment.createdAt)}
              </dd>
            </div>

            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <dt className="text-neutral-500">Hạn thanh toán</dt>
              <dd className="font-medium text-ink tabular-nums">
                {formatDateTimeVi(payment.expiresAt)}
              </dd>
            </div>

            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <dt className="text-neutral-500">Cổng báo thu lúc</dt>
              <dd className="font-medium text-ink tabular-nums">
                {formatDateTimeVi(payment.gatewayPaidAt)}
              </dd>
            </div>

            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <dt className="text-neutral-500">Hệ thống ghi nhận thành công</dt>
              <dd className="font-medium text-ink tabular-nums">
                {formatDateTimeVi(payment.succeededAt)}
              </dd>
            </div>

            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <dt className="text-neutral-500">Cập nhật lần cuối</dt>
              <dd className="font-medium text-ink tabular-nums">
                {formatDateTimeVi(payment.updatedAt)}
              </dd>
            </div>
          </dl>
        </section>

        {/* Số tiền & nghĩa vụ hoàn */}
        <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-neutral-100 pb-3">
            <h2 className="text-base font-semibold text-ink">
              Số tiền & nghĩa vụ hoàn
            </h2>
          </div>

          <dl className="divide-y divide-neutral-100 text-sm">
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Số tiền yêu cầu</dt>
              <dd className="font-semibold text-ink tabular-nums">
                {formatVndOrUnknown(payment.expectedAmountVnd)}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Số tiền thực thu</dt>
              <dd
                className={`font-semibold tabular-nums ${
                  payment.receivedAmountVnd === null ||
                  payment.receivedAmountVnd === undefined
                    ? 'text-neutral-400 font-normal'
                    : 'text-emerald-700'
                }`}
              >
                {formatVndOrUnknown(payment.receivedAmountVnd)}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Phí xử lý cổng</dt>
              <dd
                className={`tabular-nums ${
                  payment.processingFeeVnd === null ||
                  payment.processingFeeVnd === undefined
                    ? 'text-neutral-400'
                    : 'font-medium text-ink'
                }`}
              >
                {formatVndOrUnknown(payment.processingFeeVnd)}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Ghi nhận vào đơn hàng</dt>
              <dd>
                {payment.allocationStatus ? (
                  <StatusBadge
                    status={payment.allocationStatus}
                    configMap={PAYMENT_ALLOCATION_CONFIG}
                  />
                ) : (
                  <span className="text-neutral-400">Chưa ghi nhận</span>
                )}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Tổng nghĩa vụ hoàn</dt>
              <dd
                className={`tabular-nums ${
                  payment.refundDueVnd === null ||
                  payment.refundDueVnd === undefined
                    ? 'text-neutral-400'
                    : payment.refundDueVnd > 0
                      ? 'font-semibold text-red-600'
                      : 'font-medium text-ink'
                }`}
              >
                {formatVndOrUnknown(payment.refundDueVnd)}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Đã thực hoàn thành công</dt>
              <dd className="font-medium text-ink tabular-nums">
                {formatVnd(payment.refundedAmountVnd ?? 0)}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Còn phải hoàn</dt>
              <dd
                className={`tabular-nums font-semibold ${
                  payment.remainingRefundVnd === null ||
                  payment.remainingRefundVnd === undefined
                    ? 'text-neutral-400 font-normal'
                    : payment.remainingRefundVnd < 0
                      ? 'text-red-600'
                      : payment.remainingRefundVnd > 0
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                }`}
              >
                {formatVndOrUnknown(payment.remainingRefundVnd)}
                {isOverRefunded && ' · Hoàn vượt nghĩa vụ'}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Lệnh hoàn đang chờ xử lý</dt>
              <dd className="font-medium text-ink">
                {payment.hasPendingRefund ? (
                  <span className="text-amber-700 font-semibold">Có</span>
                ) : (
                  'Không'
                )}
              </dd>
            </div>

            {payment.refundReason && (
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-neutral-500">Căn cứ phát sinh hoàn</dt>
                <dd className="font-medium text-ink">
                  {REFUND_REASON_LABELS[payment.refundReason] ||
                    payment.refundReason}
                </dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      {/* Các lần hoàn tiền đã ghi nhận */}
      <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-neutral-100 pb-3">
          <h2 className="text-base font-semibold text-ink">
            Lịch sử hoàn tiền
          </h2>
          <span className="text-xs text-neutral-500 tabular-nums">
            {payment.refunds?.length || 0} bản ghi
          </span>
        </div>

        {!payment.refunds || payment.refunds.length === 0 ? (
          <p className="text-sm text-neutral-500">
            Chưa có bản ghi hoàn tiền nào cho giao dịch này.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs text-neutral-500 uppercase">
                  <th className="py-2.5 px-3 font-semibold">Mã hoàn tiền</th>
                  <th className="py-2.5 px-3 font-semibold">Tài khoản nhận</th>
                  <th className="py-2.5 px-3 font-semibold text-right">
                    Yêu cầu hoàn
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right">
                    Thực hoàn
                  </th>
                  <th className="py-2.5 px-3 font-semibold">Trạng thái</th>
                  <th className="py-2.5 px-3 font-semibold">Thời gian</th>
                  <th className="py-2.5 px-3 font-semibold">Người xử lý / Ghi chú</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {payment.refunds.map((refund) => (
                  <tr key={refund.id}>
                    <td className="py-3 px-3 align-top">
                      <Link
                        to={`/admin/refunds/${refund.id}`}
                        className="font-mono text-xs font-semibold text-primary-600 hover:underline break-all"
                      >
                        {refund.merchantRefundReference}
                      </Link>
                      {refund.externalRefundId && (
                        <p className="font-mono text-[11px] text-neutral-500 mt-0.5 break-all">
                          Mã chuyển: {refund.externalRefundId}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-neutral-700 align-top">
                      {refund.bankNameSnapshot ? (
                        <div>
                          <p className="font-medium text-ink">
                            {refund.bankNameSnapshot}
                          </p>
                          <p className="font-mono text-[11px] text-neutral-500">
                            {refund.maskedAccountNumberSnapshot || '—'}
                          </p>
                          {refund.accountHolderNameSnapshot && (
                            <p className="text-[11px] text-neutral-500">
                              {refund.accountHolderNameSnapshot}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-neutral-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-medium text-ink tabular-nums whitespace-nowrap align-top">
                      {formatVnd(refund.amountVnd)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap align-top">
                      <p className="font-medium text-emerald-700">
                        {formatVndOrUnknown(refund.settledAmountVnd, '—')}
                      </p>
                      {refund.processingFeeVnd !== null &&
                        refund.processingFeeVnd !== undefined && (
                          <p className="text-[11px] text-neutral-500">
                            Phí: {formatVnd(refund.processingFeeVnd)}
                          </p>
                        )}
                    </td>
                    <td className="py-3 px-3 align-top whitespace-nowrap space-y-1">
                      <StatusBadge
                        status={refund.status}
                        configMap={REFUND_STATUS_CONFIG}
                      />
                      {refund.failureCode && (
                        <p className="text-[11px] text-red-600">
                          {REFUND_FAILURE_CODE_LABELS[refund.failureCode] ||
                            refund.failureCode}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-neutral-600 tabular-nums whitespace-nowrap align-top">
                      <p>Tạo: {formatDateTimeVi(refund.requestedAt)}</p>
                      {refund.settledAt && (
                        <p className="text-neutral-500 mt-0.5">
                          Xong: {formatDateTimeVi(refund.settledAt)}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-neutral-600 align-top">
                      <p>{refund.processedByAdminEmail || '—'}</p>
                      {refund.failureReason && (
                        <p className="text-red-600 mt-0.5">
                          {refund.failureReason}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right align-top whitespace-nowrap">
                      <Link to={`/admin/refunds/${refund.id}`}>
                        <Button variant="ghost" size="sm">
                          Chi tiết
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Bằng chứng sự kiện cổng liên quan */}
      <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-neutral-100 pb-3">
          <h2 className="text-base font-semibold text-ink">
            Sự kiện cổng liên quan
          </h2>
          <span className="text-xs text-neutral-500 tabular-nums">
            {payment.gatewayEvents?.length || 0} sự kiện
          </span>
        </div>

        {!payment.gatewayEvents || payment.gatewayEvents.length === 0 ? (
          <p className="text-sm text-neutral-500">
            Chưa có sự kiện phản hồi nào từ cổng thanh toán cho giao dịch này.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs text-neutral-500 uppercase">
                  <th className="py-2.5 px-3 font-semibold">Thời điểm</th>
                  <th className="py-2.5 px-3 font-semibold">Loại & Trạng thái</th>
                  <th className="py-2.5 px-3 font-semibold">Tham chiếu</th>
                  <th className="py-2.5 px-3 font-semibold">Ghi chú xử lý</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {payment.gatewayEvents.map((ev) => {
                  const canReprocess =
                    ev.eventType === 'PAYMENT' && ev.processingStatus !== 'APPLIED'
                  const isReprocessing = reprocessingEventId === ev.id

                  return (
                    <tr key={ev.id}>
                      <td className="py-3 px-3 text-xs tabular-nums whitespace-nowrap align-top">
                        <p className="font-medium text-ink">
                          {formatDateTimeVi(ev.receivedAt)}
                        </p>
                        {ev.processedAt && (
                          <p className="text-neutral-500 mt-0.5">
                            Xử lý: {formatDateTimeVi(ev.processedAt)}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 align-top space-y-1">
                        <p className="text-xs font-medium text-ink">
                          {GATEWAY_EVENT_TYPE_LABELS[ev.eventType] || ev.eventType}
                        </p>
                        <StatusBadge
                          status={ev.processingStatus}
                          configMap={GATEWAY_EVENT_STATUS_CONFIG}
                        />
                      </td>
                      <td className="py-3 px-3 align-top">
                        <p className="font-mono text-xs text-ink break-all">
                          {ev.merchantReference || '—'}
                        </p>
                        {ev.externalReference && (
                          <p className="font-mono text-[11px] text-neutral-500 mt-0.5 break-all">
                            Mã cổng: {ev.externalReference}
                          </p>
                        )}
                        {!ev.paymentTransactionId && (
                          <p className="text-[11px] text-amber-700 mt-0.5">
                            Khớp theo mã tham chiếu
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-neutral-700 align-top max-w-xs break-words">
                        {ev.processingError || '—'}
                      </td>
                      <td className="py-3 px-3 text-right align-top whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            leftIcon={<Eye className="w-3.5 h-3.5" />}
                            onClick={() => setSelectedPayloadEvent(ev)}
                          >
                            Bằng chứng
                          </Button>
                          {canReprocess && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                              isLoading={isReprocessing}
                              disabled={reprocessingEventId !== null}
                              onClick={() => handleReprocessEvent(ev)}
                            >
                              Xử lý lại
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Nhật ký đối soát quản trị */}
      <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-neutral-100 pb-3">
          <History className="w-4 h-4 text-primary-600" />
          <h2 className="text-base font-semibold text-ink">
            Nhật ký đối soát quản trị
          </h2>
        </div>

        {!payment.auditLogs || payment.auditLogs.length === 0 ? (
          <p className="text-sm text-neutral-500">
            Chưa có thao tác đối soát quản trị nào trên giao dịch này.
          </p>
        ) : (
          <div className="divide-y divide-neutral-100">
            {payment.auditLogs.map((log) => {
              const changes =
                log.changes && typeof log.changes === 'object' ? log.changes : null
              const beforeStatus = changes?.before?.status
              const afterStatus = changes?.after?.status
              const beforeAllocation = changes?.before?.allocationStatus
              const afterAllocation = changes?.after?.allocationStatus
              const gatewayOutcome = changes?.gatewayOutcome
              const reconciliationStatus = changes?.reconciliationStatus
              const resolvedEventIds = Array.isArray(changes?.resolvedEventIds)
                ? changes.resolvedEventIds
                : null

              return (
                <div key={log.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">
                      {AUDIT_ACTION_LABELS[log.action] || log.action}
                    </p>
                    <span className="text-xs text-neutral-500 tabular-nums">
                      {formatDateTimeVi(log.createdAt)}
                    </span>
                  </div>

                  <p className="text-xs text-neutral-600">
                    Thực hiện bởi:{' '}
                    <span className="font-medium text-ink">
                      {log.adminDisplayName || 'Quản trị viên'}
                    </span>
                  </p>

                  {log.reason && (
                    <p className="text-sm text-neutral-700 leading-relaxed">
                      Lý do: {log.reason}
                    </p>
                  )}

                  {changes && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-600 pt-1">
                      {(beforeStatus || afterStatus) && (
                        <span>
                          Trạng thái:{' '}
                          <strong className="text-ink">
                            {getPaymentStatusLabel(beforeStatus)}
                          </strong>{' '}
                          →{' '}
                          <strong className="text-ink">
                            {getPaymentStatusLabel(afterStatus)}
                          </strong>
                        </span>
                      )}
                      {(beforeAllocation !== undefined ||
                        afterAllocation !== undefined) &&
                        beforeAllocation !== afterAllocation && (
                          <span>
                            Ghi nhận đơn:{' '}
                            <strong className="text-ink">
                              {getAllocationLabel(beforeAllocation)}
                            </strong>{' '}
                            →{' '}
                            <strong className="text-ink">
                              {getAllocationLabel(afterAllocation)}
                            </strong>
                          </span>
                        )}
                      {gatewayOutcome && (
                        <span>
                          Kết quả cổng:{' '}
                          <strong className="text-ink">
                            {GATEWAY_OUTCOME_LABELS[gatewayOutcome] || gatewayOutcome}
                          </strong>
                        </span>
                      )}
                      {reconciliationStatus && (
                        <span>
                          Đối soát:{' '}
                          <strong className="text-ink">
                            {RECONCILIATION_STATUS_LABELS[reconciliationStatus] ||
                              reconciliationStatus}
                          </strong>
                        </span>
                      )}
                      {resolvedEventIds && resolvedEventIds.length > 0 && (
                        <span className="tabular-nums">
                          Sự kiện đã đóng kèm: {resolvedEventIds.length}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      <GatewayEventPayloadModal
        event={selectedPayloadEvent}
        onClose={() => setSelectedPayloadEvent(null)}
      />

      <AdminResolveUnknownPaymentModal
        isOpen={isResolveModalOpen}
        payment={payment}
        onClose={() => setIsResolveModalOpen(false)}
        onConfirm={handleConfirmResolveFailed}
      />

      <AdminCreateRefundModal
        isOpen={isCreateRefundModalOpen}
        payment={payment}
        onClose={() => setIsCreateRefundModalOpen(false)}
        onConfirm={handleConfirmCreateRefund}
      />
    </div>
  )
}

export default AdminPaymentDetailPage
