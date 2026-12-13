import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  ArrowLeft,
  Calendar,
  MapPin,
  User,
  Store,
  Wallet,
  Ban,
  PauseCircle,
  PlayCircle,
  History,
  CreditCard,
  ShieldAlert,
  RefreshCw,
  AlertCircle,
  Landmark,
  Copy,
  Check,
  ArrowRight,
  ShieldCheck,
  RotateCcw,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getAdminBookingDetail,
  adminCancelBooking,
  adminHoldSettlement,
  adminReleaseSettlement,
} from '../../features/booking/api'
import {
  getAdminBookingSettlement,
  finalizeAdminBookingSettlement,
  reopenAdminBookingSettlement,
  createAdminPayout,
  finalizeSettlementSchema,
  reopenSettlementSchema,
} from '../../features/admin/settlementAndPayoutApi'
import {
  BOOKING_STATUS,
  BOOKING_STATUS_CONFIG,
  SETTLEMENT_STATUS,
  SETTLEMENT_STATUS_CONFIG,
  BANK_VERIFICATION_CONFIG,
  PAYMENT_DISPLAY_STATUS_CONFIG,
  ACTOR_TYPE_LABELS,
  TERMINATION_REASON_LABELS,
  getPaymentDisplayStatus,
} from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { FormField } from '../../components/ui/FormField'
import { AdminBookingActionModal } from '../../features/booking/components/AdminBookingActionModal'
import { formatDateTimeVi } from '../../lib/date'

const AUDIT_ACTION_LABELS = {
  ADMIN_CANCEL_BOOKING: 'Can thiệp hủy đơn',
  HOLD_SETTLEMENT: 'Tạm giữ đối soát',
  RELEASE_SETTLEMENT: 'Mở lại đối soát',
  FINALIZE_SETTLEMENT: 'Chốt đối soát đơn hàng',
  ADMIN_FINALIZE_SETTLEMENT: 'Chốt đối soát đơn hàng',
  REOPEN_SETTLEMENT: 'Thu hồi chốt đối soát',
  ADMIN_REOPEN_SETTLEMENT: 'Thu hồi chốt đối soát',
  CREATE_PAYOUT: 'Lập phiếu chi trả Nhà cung cấp',
  ADMIN_CREATE_PAYOUT: 'Lập phiếu chi trả Nhà cung cấp',
  CONFIRM_PAYOUT_SUCCEEDED: 'Xác nhận đã chuyển tiền chi trả',
  ADMIN_CONFIRM_PAYOUT_SUCCEEDED: 'Xác nhận đã chuyển tiền chi trả',
  MARK_PAYOUT_FAILED: 'Đánh dấu phiếu chi trả thất bại',
  ADMIN_MARK_PAYOUT_FAILED: 'Đánh dấu phiếu chi trả thất bại',
}

const HISTORY_STATUS_LABELS = {
  FINALIZE_SETTLEMENT: 'Đã chốt đối soát',
  REOPEN_SETTLEMENT: 'Thu hồi về chờ đối soát',
  HOLD_SETTLEMENT: 'Tạm giữ đối soát',
  RELEASE_SETTLEMENT: 'Mở lại đối soát',
}

const PAYMENT_KIND_LABELS = {
  DEPOSIT: 'Đặt cọc',
  BALANCE: 'Thanh toán phần còn lại',
}

const TERMINAL_BOOKING_STATUSES = [
  BOOKING_STATUS.COMPLETED,
  BOOKING_STATUS.CANCELLED,
  BOOKING_STATUS.REJECTED,
  BOOKING_STATUS.EXPIRED,
]

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

const getHistoryStatusLabel = (code) =>
  BOOKING_STATUS_CONFIG[code]?.label ||
  SETTLEMENT_STATUS_CONFIG[code]?.label ||
  HISTORY_STATUS_LABELS[code] ||
  'Cập nhật trạng thái'

const getAuditActionLabel = (action) =>
  AUDIT_ACTION_LABELS[action] || 'Thao tác quản trị'

const FinalizeSettlementModal = ({
  bookingCode,
  settlementInfo,
  onClose,
  onConfirm,
}) => {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(finalizeSettlementSchema),
    defaultValues: { note: '' },
  })

  const noteVal = useWatch({ control, name: 'note' }) || ''

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="finalize-settlement-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <h3
            id="finalize-settlement-title"
            className="text-[17px] font-semibold text-ink"
          >
            Chốt đối soát đơn {bookingCode}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 cursor-pointer disabled:opacity-50"
            aria-label="Đóng hộp thoại"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit(onConfirm)} className="p-6 space-y-4">
          <div className="p-4 rounded-md bg-neutral-50 border border-neutral-200 space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-neutral-500">Đã thu thực tế</span>
              <span className="font-semibold text-emerald-700 tabular-nums">
                {formatVnd(settlementInfo?.computedGrossCollectedVnd)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-neutral-500">Đã hoàn khách</span>
              <span className="font-semibold text-red-600 tabular-nums">
                {formatVnd(settlementInfo?.computedRefundedVnd)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-neutral-500">
                Phí nền tảng ({settlementInfo?.platformFeePercent ?? 20}%)
              </span>
              <span className="font-semibold text-ink tabular-nums">
                {formatVnd(settlementInfo?.computedPlatformFeeVnd)}
              </span>
            </div>
            <div className="flex justify-between gap-2 pt-2 border-t border-neutral-200 text-sm">
              <span className="font-semibold text-ink">
                Nghĩa vụ trả Nhà cung cấp
              </span>
              <span className="font-bold text-primary-600 tabular-nums">
                {formatVnd(settlementInfo?.computedProviderDueVnd)}
              </span>
            </div>
          </div>

          <FormField
            label="Ghi chú đối soát (tùy chọn)"
            htmlFor="finalize-settlement-note"
            error={errors.note?.message}
          >
            <textarea
              id="finalize-settlement-note"
              rows={2}
              {...register('note')}
              placeholder="Ghi chú xác nhận chốt số liệu đối soát..."
              className="w-full rounded-md border border-neutral-200 px-3.5 py-2.5 text-sm text-ink placeholder:text-neutral-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
            />
            <div className="mt-1 flex justify-end text-[11px] text-neutral-400 tabular-nums">
              {noteVal.trim().length}/500
            </div>
          </FormField>

          <div className="pt-2 flex items-center justify-end gap-3">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={isSubmitting}
            >
              Xác nhận chốt đối soát
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

const ReopenSettlementModal = ({ bookingCode, onClose, onConfirm }) => {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(reopenSettlementSchema),
    defaultValues: { reason: '' },
  })

  const reasonVal = useWatch({ control, name: 'reason' }) || ''

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reopen-settlement-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <h3
            id="reopen-settlement-title"
            className="text-[17px] font-semibold text-ink"
          >
            Thu hồi chốt đối soát {bookingCode}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 cursor-pointer disabled:opacity-50"
            aria-label="Đóng hộp thoại"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit(onConfirm)} className="p-6 space-y-4">
          <p className="text-xs text-neutral-600 leading-relaxed">
            Đơn hàng sẽ quay về trạng thái chờ đối soát để kiểm tra lại giao dịch
            hoặc xử lý hoàn tiền bổ sung.
          </p>

          <FormField
            label="Lý do thu hồi chốt đối soát"
            htmlFor="reopen-settlement-reason"
            required
            error={errors.reason?.message}
          >
            <textarea
              id="reopen-settlement-reason"
              rows={3}
              {...register('reason')}
              placeholder="Nhập lý do thu hồi bản chốt đối soát..."
              className="w-full rounded-md border border-neutral-200 px-3.5 py-2.5 text-sm text-ink placeholder:text-neutral-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
            />
            <div className="mt-1 flex justify-end text-[11px] text-neutral-400 tabular-nums">
              {reasonVal.trim().length}/500
            </div>
          </FormField>

          <div className="pt-2 flex items-center justify-end gap-3">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Đóng
            </Button>
            <Button
              type="submit"
              variant="danger"
              size="md"
              isLoading={isSubmitting}
            >
              Xác nhận thu hồi
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

export const AdminBookingDetailPage = () => {
  const { bookingId } = useParams()
  const navigate = useNavigate()
  const [booking, setBooking] = useState(null)
  const [settlementInfo, setSettlementInfo] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [actionMode, setActionMode] = useState(null)
  const [settlementModal, setSettlementModal] = useState(null)
  const [isCreatingPayout, setIsCreatingPayout] = useState(false)
  const [copiedAccount, setCopiedAccount] = useState(false)

  const handleCopyAccountNumber = async (accountNumber) => {
    if (!accountNumber) return
    try {
      await navigator.clipboard.writeText(String(accountNumber))
      setCopiedAccount(true)
      toast.success('Đã sao chép số tài khoản nhận hoàn.')
      setTimeout(() => setCopiedAccount(false), 1800)
    } catch {
      toast.error('Không thể sao chép số tài khoản.')
    }
  }

  const loadDetail = () => {
    setIsLoading(true)
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    let isMounted = true
    const fetchDetail = async () => {
      try {
        const [detailData, settlementData] = await Promise.all([
          getAdminBookingDetail(bookingId),
          getAdminBookingSettlement(bookingId).catch(() => null),
        ])
        if (!isMounted) return
        setBooking(detailData)
        setSettlementInfo(settlementData)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted) return
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải chi tiết đơn đặt lịch.'
        )
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    fetchDetail()
    return () => {
      isMounted = false
    }
  }, [bookingId, reloadTick])

  const handleConfirmAction = async (payload) => {
    try {
      let res
      if (payload.mode === 'CANCEL') {
        res = await adminCancelBooking(booking.id, {
          reasonCode: payload.reasonCode,
          reason: payload.reason,
          version: payload.version,
        })
      } else if (payload.mode === 'HOLD') {
        res = await adminHoldSettlement(booking.id, {
          reason: payload.reason,
          version: payload.version,
        })
      } else {
        res = await adminReleaseSettlement(booking.id, {
          reason: payload.reason,
          version: payload.version,
        })
      }
      setBooking(res.data)
      setActionMode(null)
      toast.success(res.message)
      const latestSettlement = await getAdminBookingSettlement(booking.id).catch(
        () => null
      )
      if (latestSettlement) setSettlementInfo(latestSettlement)
    } catch (error) {
      const status = error?.response?.status
      const apiErr = error?.response?.data
      if (status === 409 || apiErr?.code === 'DATA_CONFLICT') {
        toast.error(
          apiErr?.message ||
            'Đơn hàng vừa được cập nhật. Đang tải lại dữ liệu...'
        )
        setActionMode(null)
        loadDetail()
        return
      }
      toast.error(apiErr?.message || 'Không thể thực hiện thao tác quản trị.')
    }
  }

  const handleFinalizeSettlement = async (values) => {
    if (!booking?.id) return
    try {
      const res = await finalizeAdminBookingSettlement(booking.id, {
        note: values.note,
      })
      setSettlementModal(null)
      toast.success(res.message)
      loadDetail()
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Chưa thể chốt đối soát đơn hàng lúc này.'
      )
      if (error?.response?.status === 409) {
        setSettlementModal(null)
        loadDetail()
      }
    }
  }

  const handleReopenSettlement = async (values) => {
    if (!booking?.id) return
    try {
      const res = await reopenAdminBookingSettlement(booking.id, {
        reason: values.reason,
      })
      setSettlementModal(null)
      toast.success(res.message)
      loadDetail()
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể thu hồi bản chốt đối soát lúc này.'
      )
      if (error?.response?.status === 409) {
        setSettlementModal(null)
        loadDetail()
      }
    }
  }

  const handleCreatePayout = async () => {
    if (!booking?.id) return
    setIsCreatingPayout(true)
    try {
      const res = await createAdminPayout(booking.id)
      toast.success(res.message)
      if (res.data?.id) {
        navigate(`/admin/payouts/${res.data.id}`)
      } else {
        loadDetail()
      }
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể lập phiếu chi trả cho Nhà cung cấp lúc này.'
      )
      if (error?.response?.status === 409) {
        loadDetail()
      }
    } finally {
      setIsCreatingPayout(false)
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4 font-sans">
        <div className="h-10 w-64 bg-neutral-200 rounded-md animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="h-56 bg-white border border-neutral-200 rounded-md animate-pulse" />
          <div className="h-56 bg-white border border-neutral-200 rounded-md animate-pulse" />
        </div>
      </div>
    )
  }

  if (errorMessage || !booking) {
    return (
      <div className="bg-white border border-neutral-200 rounded-md p-8 text-center space-y-4 font-sans">
        <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
        <p className="text-sm text-neutral-700">
          {errorMessage || 'Không tìm thấy thông tin đơn hàng.'}
        </p>
        <div className="flex items-center justify-center gap-3">
          <Link to="/admin/bookings">
            <Button variant="secondary" size="sm">
              Quay lại danh sách
            </Button>
          </Link>
          <Button variant="primary" size="sm" onClick={loadDetail}>
            Thử lại
          </Button>
        </div>
      </div>
    )
  }

  const canAdminCancel = [
    BOOKING_STATUS.PENDING_PROVIDER,
    BOOKING_STATUS.PENDING_DEPOSIT,
    BOOKING_STATUS.CONFIRMED,
    BOOKING_STATUS.IN_PROGRESS,
  ].includes(booking.status)

  const settlementStatus =
    settlementInfo?.settlementStatus || booking.settlement?.settlementStatus
  const canHoldSettlement =
    (booking.status === BOOKING_STATUS.COMPLETED ||
      booking.status === BOOKING_STATUS.CANCELLED) &&
    settlementStatus === SETTLEMENT_STATUS.DRAFT

  const canReleaseSettlement =
    settlementStatus === SETTLEMENT_STATUS.ON_HOLD &&
    !booking.settlement?.settledAt

  const addressParts = [
    booking.address?.addressLine,
    booking.address?.ward,
    booking.address?.city,
  ].filter(Boolean)

  const refundablePayment = Array.isArray(booking.paymentTransactions)
    ? booking.paymentTransactions.find(
        (tx) => tx.refundDueVnd != null && Number(tx.refundDueVnd) > 0
      )
    : null
  const showRefundBankSection = Boolean(
    booking.customerRefundBankAccount || refundablePayment
  )

  const livePaidSum = Array.isArray(booking.paymentTransactions)
    ? booking.paymentTransactions.reduce(
        (sum, tx) =>
          tx.status === 'SUCCEEDED'
            ? sum + Number(tx.receivedAmountVnd ?? 0)
            : sum,
        0
      )
    : 0

  const actualCollectedVnd =
    booking.grossCollectedVnd != null
      ? Number(booking.grossCollectedVnd)
      : Number(settlementInfo?.computedGrossCollectedVnd ?? livePaidSum)

  const actualRefundedVnd = Number(
    settlementInfo?.computedRefundedVnd ?? booking.refundedVnd ?? 0
  )

  const remainingRefundVnd =
    settlementInfo?.computedRemainingRefundVnd != null
      ? Number(settlementInfo.computedRemainingRefundVnd)
      : 0

  const isTerminalBooking = TERMINAL_BOOKING_STATUSES.includes(booking.status)
  const blockingReasons = Array.isArray(settlementInfo?.blockingReasons)
    ? settlementInfo.blockingReasons
    : []

  const hasAuditLogs =
    Array.isArray(booking.adminAuditLogs) && booking.adminAuditLogs.length > 0

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-2">
          <Link
            to="/admin/bookings"
            className="inline-flex items-center gap-1.5 text-sm text-neutral-600 hover:text-primary-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Danh sách đơn hàng</span>
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-bold text-ink tabular-nums">
              Đơn hàng {booking.bookingCode}
            </h1>
            <StatusBadge
              status={booking.status}
              configMap={BOOKING_STATUS_CONFIG}
            />
            {settlementStatus && (
              <StatusBadge
                status={settlementStatus}
                configMap={SETTLEMENT_STATUS_CONFIG}
              />
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className="w-4 h-4" />}
            onClick={loadDetail}
          >
            Làm mới
          </Button>
          {canHoldSettlement && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<PauseCircle className="w-4 h-4" />}
              onClick={() => setActionMode('HOLD')}
            >
              Tạm giữ đối soát
            </Button>
          )}
          {canReleaseSettlement && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<PlayCircle className="w-4 h-4" />}
              onClick={() => setActionMode('RELEASE')}
            >
              Mở lại đối soát
            </Button>
          )}
          {canAdminCancel && (
            <Button
              type="button"
              variant="danger"
              size="sm"
              leftIcon={<Ban className="w-4 h-4" />}
              onClick={() => setActionMode('CANCEL')}
            >
              Can thiệp hủy đơn
            </Button>
          )}
        </div>
      </div>

      {/* Dịch vụ, khách hàng, nhà cung cấp */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-3">
          <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
            <Calendar className="w-4 h-4 text-primary-600" />
            <span>Dịch vụ & Thời gian</span>
          </h2>
          <p className="font-semibold text-ink">
            {booking.serviceTitleSnapshot}
          </p>
          <dl className="space-y-1.5 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-neutral-500">Giờ hẹn</dt>
              <dd className="font-medium text-ink tabular-nums">
                {formatDateTimeVi(booking.startsAt)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-neutral-500">Thời lượng</dt>
              <dd className="font-medium text-ink tabular-nums">
                {booking.durationMinutesSnapshot} phút
              </dd>
            </div>
            {booking.startedAt && (
              <div className="flex justify-between gap-2">
                <dt className="text-neutral-500">Bắt đầu thực tế</dt>
                <dd className="font-medium text-ink tabular-nums">
                  {formatDateTimeVi(booking.startedAt)}
                </dd>
              </div>
            )}
            {booking.completedAt && (
              <div className="flex justify-between gap-2">
                <dt className="text-neutral-500">Hoàn thành thực tế</dt>
                <dd className="font-medium text-ink tabular-nums">
                  {formatDateTimeVi(booking.completedAt)}
                </dd>
              </div>
            )}
          </dl>
          {booking.customerNote && (
            <div className="pt-2 border-t border-neutral-100 text-xs">
              <p className="text-neutral-500 mb-0.5">Ghi chú khách hàng</p>
              <p className="text-ink">{booking.customerNote}</p>
            </div>
          )}
        </section>

        <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-3">
          <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
            <User className="w-4 h-4 text-primary-600" />
            <span>Khách hàng & Địa chỉ</span>
          </h2>
          <div className="space-y-1 text-xs">
            <p className="text-sm font-semibold text-ink">
              {booking.customer?.displayName || '—'}
            </p>
            <p className="text-neutral-600">{booking.customer?.email || '—'}</p>
            {booking.customer?.phone && (
              <p className="text-neutral-600 tabular-nums">
                {booking.customer.phone}
              </p>
            )}
          </div>
          <div className="pt-2 border-t border-neutral-100 space-y-1 text-xs">
            <p className="font-medium text-ink flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              <span>
                {booking.address?.recipientName || '—'} ·{' '}
                {booking.address?.recipientPhone || '—'}
              </span>
            </p>
            <p className="text-neutral-600 pl-5">
              {addressParts.join(', ') || '—'}
            </p>
            {booking.address?.addressInstructions && (
              <p className="text-neutral-500 italic pl-5">
                {booking.address.addressInstructions}
              </p>
            )}
          </div>
        </section>

        <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-3">
          <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
            <Store className="w-4 h-4 text-primary-600" />
            <span>Nhà cung cấp</span>
          </h2>
          <div className="space-y-1 text-xs">
            <p className="text-sm font-semibold text-ink">
              {booking.provider?.businessName || '—'}
            </p>
            <p className="text-neutral-600">{booking.provider?.email || '—'}</p>
            {booking.provider?.phone && (
              <p className="text-neutral-600 tabular-nums">
                {booking.provider.phone}
              </p>
            )}
          </div>
          {booking.provider?.bankVerificationStatus && (
            <div className="pt-2 border-t border-neutral-100 flex items-center justify-between gap-2 text-xs">
              <span className="text-neutral-500">Tài khoản nhận tiền</span>
              <div className="flex items-center gap-2">
                <StatusBadge
                  status={booking.provider.bankVerificationStatus}
                  configMap={BANK_VERIFICATION_CONFIG}
                />
                {booking.provider.bankVerificationStatus !== 'VERIFIED' && (
                  <Link
                    to="/admin/payouts?tab=banks"
                    className="font-semibold text-primary-600 hover:underline"
                  >
                    Kiểm tra
                  </Link>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Tài chính & Đối soát (+ Thông tin hủy/kết thúc chỉ hiện khi có) */}
      <div
        className={`grid grid-cols-1 ${
          booking.termination ? 'lg:grid-cols-2' : ''
        } gap-4`}
      >
        <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
              <Wallet className="w-4 h-4 text-primary-600" />
              <span>Tài chính & Đối soát</span>
            </h2>
            {settlementStatus && (
              <StatusBadge
                status={settlementStatus}
                configMap={SETTLEMENT_STATUS_CONFIG}
              />
            )}
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-neutral-500">Tổng giá trị đơn</dt>
              <dd className="font-semibold text-ink tabular-nums">
                {formatVnd(booking.totalAmountVnd)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-neutral-500">Cọc / Phần còn lại</dt>
              <dd className="font-medium text-ink tabular-nums">
                {formatVnd(booking.depositAmountVnd)} /{' '}
                {formatVnd(booking.balanceAmountVnd)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-neutral-500">Đã thu thực tế</dt>
              <dd className="font-semibold text-emerald-700 tabular-nums">
                {formatVnd(actualCollectedVnd)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-neutral-500">Đã hoàn khách</dt>
              <dd className="font-medium text-red-600 tabular-nums">
                {formatVnd(actualRefundedVnd)}
              </dd>
            </div>

            {remainingRefundVnd > 0 && (
              <div className="flex justify-between gap-2 sm:col-span-2">
                <dt className="text-amber-800 font-medium">
                  Còn phải hoàn khách
                </dt>
                <dd className="font-semibold text-amber-800 tabular-nums">
                  {formatVnd(remainingRefundVnd)}
                </dd>
              </div>
            )}

            <div className="flex justify-between gap-2">
              <dt className="text-neutral-500">Phí nền tảng</dt>
              <dd className="font-medium text-ink tabular-nums">
                {booking.platformFeeVnd != null ? (
                  formatVnd(booking.platformFeeVnd)
                ) : (
                  <span className="text-neutral-500 font-normal">
                    Chưa chốt đối soát
                  </span>
                )}
              </dd>
            </div>

            <div className="flex justify-between gap-2 sm:col-span-2 pt-2.5 border-t border-neutral-100">
              <dt className="font-semibold text-ink">
                Nghĩa vụ trả nhà cung cấp
              </dt>
              <dd className="font-bold text-primary-600 tabular-nums">
                {booking.providerDueVnd != null ? (
                  formatVnd(booking.providerDueVnd)
                ) : (
                  <span className="text-neutral-500 font-normal">
                    Chưa chốt đối soát
                  </span>
                )}
              </dd>
            </div>
          </dl>

          {/* Ghi chú & mốc chốt */}
          {(booking.settlement?.settlementNote ||
            booking.settlement?.settledAt) && (
            <div className="pt-2.5 border-t border-neutral-100 space-y-1 text-xs">
              {booking.settlement.settlementNote && (
                <p className="text-neutral-600">
                  Ghi chú: {booking.settlement.settlementNote}
                </p>
              )}
              {booking.settlement.settledAt && (
                <p className="text-neutral-500 tabular-nums">
                  Chốt lúc: {formatDateTimeVi(booking.settlement.settledAt)}
                  {booking.settlement.settledByAdminName
                    ? ` · ${booking.settlement.settledByAdminName}`
                    : ''}
                </p>
              )}
            </div>
          )}

          {/* Lý do chặn chốt đối soát trên đơn đã kết thúc */}
          {isTerminalBooking &&
            settlementStatus === SETTLEMENT_STATUS.DRAFT &&
            !settlementInfo?.canFinalize &&
            blockingReasons.length > 0 && (
              <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <p className="font-semibold">Chưa đủ điều kiện chốt đối soát:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {blockingReasons.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}

          {/* Thao tác chốt đối soát & chi trả NCC */}
          {(settlementInfo?.canFinalize ||
            settlementInfo?.canReopen ||
            settlementStatus === SETTLEMENT_STATUS.FINALIZED ||
            settlementInfo?.hasPayout) && (
            <div className="pt-3 border-t border-neutral-100 flex flex-wrap items-center justify-end gap-2">
              {settlementInfo?.hasPayout && (
                <Link to={`/admin/payouts?bookingId=${booking.id}`}>
                  <Button type="button" variant="secondary" size="sm">
                    Xem phiếu chi trả
                  </Button>
                </Link>
              )}

              {settlementInfo?.canReopen && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                  onClick={() => setSettlementModal('reopen')}
                >
                  Thu hồi chốt đối soát
                </Button>
              )}

              {settlementInfo?.canFinalize && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<ShieldCheck className="w-3.5 h-3.5" />}
                  onClick={() => setSettlementModal('finalize')}
                >
                  Chốt đối soát
                </Button>
              )}

              {settlementStatus === SETTLEMENT_STATUS.FINALIZED &&
                Number(booking.providerDueVnd ?? 0) > 0 && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    leftIcon={<Landmark className="w-3.5 h-3.5" />}
                    isLoading={isCreatingPayout}
                    onClick={handleCreatePayout}
                  >
                    Lập phiếu chi trả NCC
                  </Button>
                )}
            </div>
          )}
        </section>

        {booking.termination && (
          <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-3">
            <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-primary-600" />
              <span>Thông tin hủy / kết thúc</span>
            </h2>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-neutral-500">Nguyên nhân</dt>
                <dd className="font-medium text-ink">
                  {TERMINATION_REASON_LABELS[
                    booking.termination.terminationReasonCode
                  ] || '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-neutral-500">Bên thực hiện</dt>
                <dd className="font-medium text-ink">
                  {ACTOR_TYPE_LABELS[booking.termination.terminationActorType] ||
                    '—'}
                  {booking.termination.terminatedByDisplayName
                    ? ` · ${booking.termination.terminatedByDisplayName}`
                    : ''}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-neutral-500">Thời điểm</dt>
                <dd className="font-medium text-ink tabular-nums">
                  {formatDateTimeVi(booking.termination.terminatedAt)}
                </dd>
              </div>
              {booking.termination.estimatedRefundAmountVnd != null && (
                <div className="flex justify-between gap-2">
                  <dt className="text-neutral-500">Tiền hoàn dự kiến</dt>
                  <dd className="font-semibold text-ink tabular-nums">
                    {formatVnd(booking.termination.estimatedRefundAmountVnd)}
                    {booking.termination.refundPercent != null
                      ? ` (${booking.termination.refundPercent}%)`
                      : ''}
                  </dd>
                </div>
              )}
              {booking.termination.terminationReason && (
                <div className="pt-2 border-t border-neutral-100">
                  <dt className="text-neutral-500 mb-0.5">Chi tiết</dt>
                  <dd className="text-ink">
                    {booking.termination.terminationReason}
                  </dd>
                </div>
              )}
            </dl>
          </section>
        )}
      </div>

      {/* Tài khoản nhận hoàn của khách hàng */}
      {showRefundBankSection && (
        <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-primary-600" />
              <h2 className="text-sm font-semibold text-ink">
                Tài khoản ngân hàng nhận hoàn của khách hàng
              </h2>
            </div>
            {refundablePayment?.id && (
              <Link to={`/admin/payments/${refundablePayment.id}`}>
                <Button
                  type="button"
                  variant={
                    booking.customerRefundBankAccount ? 'primary' : 'secondary'
                  }
                  size="sm"
                  rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                >
                  Xử lý hoàn tiền
                </Button>
              </Link>
            )}
          </div>

          {booking.customerRefundBankAccount ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
              <div>
                <p className="text-xs text-neutral-500">Ngân hàng</p>
                <p className="font-semibold text-ink mt-0.5">
                  {booking.customerRefundBankAccount.bankName}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Số tài khoản</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="font-mono font-semibold text-ink tabular-nums break-all">
                    {booking.customerRefundBankAccount.accountNumber ||
                      booking.customerRefundBankAccount.maskedAccountNumber}
                  </span>
                  {booking.customerRefundBankAccount.accountNumber && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyAccountNumber(
                          booking.customerRefundBankAccount.accountNumber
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
                  {booking.customerRefundBankAccount.accountHolderName}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-neutral-500">
              Khách hàng chưa cung cấp thông tin tài khoản nhận hoàn cho đơn hàng
              này.
            </p>
          )}
        </section>
      )}

      {/* Giao dịch thanh toán */}
      <section className="bg-white border border-neutral-200 rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-primary-600" />
          <h2 className="text-sm font-semibold text-ink">
            Giao dịch thanh toán
          </h2>
        </div>
        {Array.isArray(booking.paymentTransactions) &&
        booking.paymentTransactions.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-neutral-500 uppercase">
                <tr>
                  <th className="px-4 py-3 font-semibold">Loại</th>
                  <th className="px-4 py-3 font-semibold">Mã tham chiếu</th>
                  <th className="px-4 py-3 font-semibold text-right">
                    Cần thu
                  </th>
                  <th className="px-4 py-3 font-semibold text-right">
                    Thực nhận
                  </th>
                  <th className="px-4 py-3 font-semibold text-right">
                    Cần hoàn
                  </th>
                  <th className="px-4 py-3 font-semibold">Trạng thái</th>
                  <th className="px-4 py-3 font-semibold">Thời gian</th>
                  <th className="px-4 py-3 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {booking.paymentTransactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="px-4 py-3 font-medium text-ink">
                      {PAYMENT_KIND_LABELS[tx.kind] || 'Thanh toán'}
                    </td>
                    <td className="px-4 py-3 text-neutral-600 tabular-nums">
                      {tx.id ? (
                        <Link
                          to={`/admin/payments/${tx.id}`}
                          className="font-mono font-medium text-primary-600 hover:underline"
                        >
                          {tx.merchantReference || `#${tx.id}`}
                        </Link>
                      ) : (
                        tx.merchantReference || '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatVnd(tx.expectedAmountVnd)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-medium text-ink">
                      {tx.receivedAmountVnd == null
                        ? '—'
                        : formatVnd(tx.receivedAmountVnd)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-red-600">
                      {tx.refundDueVnd ? formatVnd(tx.refundDueVnd) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        status={getPaymentDisplayStatus(
                          tx.status,
                          tx.allocationStatus
                        )}
                        configMap={PAYMENT_DISPLAY_STATUS_CONFIG}
                      />
                    </td>
                    <td className="px-4 py-3 text-neutral-500 tabular-nums">
                      {formatDateTimeVi(tx.succeededAt || tx.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {tx.id ? (
                        <Link
                          to={`/admin/payments/${tx.id}`}
                          className="font-medium text-primary-600 hover:underline"
                        >
                          {tx.refundDueVnd > 0 ? 'Xử lý hoàn tiền' : 'Chi tiết'}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-5 text-xs text-neutral-500">
            Chưa phát sinh giao dịch thanh toán cho đơn này.
          </p>
        )}
      </section>

      {/* Lịch sử trạng thái & Nhật ký can thiệp quản trị (chỉ hiện nhật ký khi có) */}
      <div
        className={`grid grid-cols-1 ${
          hasAuditLogs ? 'lg:grid-cols-2' : ''
        } gap-4`}
      >
        <section className="bg-white border border-neutral-200 rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center gap-2">
            <History className="w-4 h-4 text-primary-600" />
            <h2 className="text-sm font-semibold text-ink">
              Lịch sử trạng thái
            </h2>
          </div>
          {Array.isArray(booking.statusHistory) &&
          booking.statusHistory.length > 0 ? (
            <div className="divide-y divide-neutral-100">
              {booking.statusHistory.map((item) => (
                <div
                  key={item.id}
                  className="px-5 py-3 text-xs flex items-start justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <p className="font-medium text-ink">
                      {item.fromStatus
                        ? `${getHistoryStatusLabel(item.fromStatus)} → `
                        : ''}
                      {getHistoryStatusLabel(item.toStatus)}
                    </p>
                    {item.note && (
                      <p className="text-neutral-600">{item.note}</p>
                    )}
                  </div>
                  <div className="text-right text-neutral-400 shrink-0">
                    <p>
                      {ACTOR_TYPE_LABELS[item.actorType] || 'Hệ thống'}
                      {item.actorDisplayName ? ` · ${item.actorDisplayName}` : ''}
                    </p>
                    <p className="tabular-nums">
                      {formatDateTimeVi(item.createdAt)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="p-5 text-xs text-neutral-500">
              Chưa có lịch sử chuyển trạng thái.
            </p>
          )}
        </section>

        {hasAuditLogs && (
          <section className="bg-white border border-neutral-200 rounded-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-primary-600" />
              <h2 className="text-sm font-semibold text-ink">
                Nhật ký can thiệp quản trị
              </h2>
            </div>
            <div className="divide-y divide-neutral-100">
              {booking.adminAuditLogs.map((log) => (
                <div
                  key={log.id}
                  className="px-5 py-3 text-xs flex items-start justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold text-ink">
                      {getAuditActionLabel(log.action)}
                    </p>
                    {log.reason && (
                      <p className="text-neutral-600">{log.reason}</p>
                    )}
                  </div>
                  <div className="text-right text-neutral-400 shrink-0">
                    <p>{log.adminDisplayName || 'Quản trị viên'}</p>
                    <p className="tabular-nums">
                      {formatDateTimeVi(log.createdAt)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      <AdminBookingActionModal
        isOpen={Boolean(actionMode)}
        mode={actionMode}
        booking={booking}
        onClose={() => setActionMode(null)}
        onConfirm={handleConfirmAction}
      />

      {settlementModal === 'finalize' && (
        <FinalizeSettlementModal
          key={`finalize-${booking.id}`}
          bookingCode={booking.bookingCode}
          settlementInfo={settlementInfo}
          onClose={() => setSettlementModal(null)}
          onConfirm={handleFinalizeSettlement}
        />
      )}

      {settlementModal === 'reopen' && (
        <ReopenSettlementModal
          key={`reopen-${booking.id}`}
          bookingCode={booking.bookingCode}
          onClose={() => setSettlementModal(null)}
          onConfirm={handleReopenSettlement}
        />
      )}
    </div>
  )
}

export default AdminBookingDetailPage
