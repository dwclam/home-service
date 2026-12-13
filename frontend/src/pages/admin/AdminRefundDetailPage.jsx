import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  Landmark,
  Copy,
  Check,
  CheckCircle2,
  XCircle,
  History,
  CreditCard,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getAdminRefundDetail,
  confirmAdminRefundSucceeded,
  markAdminRefundFailed,
} from '../../features/admin/refundApi'
import {
  REFUND_STATUS_CONFIG,
  REFUND_REASON_LABELS,
  REFUND_FAILURE_CODE_LABELS,
} from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { AdminConfirmRefundModal } from '../../features/admin/components/AdminConfirmRefundModal'
import { AdminFailRefundModal } from '../../features/admin/components/AdminFailRefundModal'
import { formatDateTimeVi } from '../../lib/date'

const REFUND_AUDIT_ACTION_LABELS = {
  ADMIN_CREATE_REFUND: 'Tạo lệnh hoàn tiền thủ công',
  ADMIN_CONFIRM_REFUND_SUCCEEDED: 'Xác nhận chuyển hoàn thành công',
  ADMIN_MARK_REFUND_FAILED: 'Đánh dấu lệnh hoàn tiền thất bại',
}

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount))} đ`

const formatVndOrUnknown = (amount, fallback = 'Chưa xác định') =>
  amount === null || amount === undefined ? fallback : formatVnd(amount)

const getRefundStatusLabel = (status) =>
  REFUND_STATUS_CONFIG[status]?.label || status || '—'

export const AdminRefundDetailPage = () => {
  const { refundId } = useParams()
  return <AdminRefundDetailContent key={refundId} refundId={refundId} />
}

const AdminRefundDetailContent = ({ refundId }) => {
  const [refund, setRefund] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false)
  const [isFailModalOpen, setIsFailModalOpen] = useState(false)
  const [copiedKey, setCopiedKey] = useState('')

  const abortRef = useRef(null)
  const activeRefundIdRef = useRef(refundId)

  useEffect(() => {
    activeRefundIdRef.current = refundId
  }, [refundId])

  const triggerReload = () => {
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    let isMounted = true
    const fetchDetail = async () => {
      try {
        const data = await getAdminRefundDetail(refundId, {
          signal: controller.signal,
        })
        if (!isMounted || controller.signal.aborted) return
        setRefund(data)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted || controller.signal.aborted || error?.code === 'ERR_CANCELED') {
          return
        }
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải chi tiết lệnh hoàn tiền.'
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
  }, [refundId, reloadTick])

  const handleCopy = async (key, value, label) => {
    if (!value) return
    try {
      await navigator.clipboard.writeText(String(value))
      setCopiedKey(key)
      toast.success(`Đã sao chép ${label}.`)
      setTimeout(() => {
        setCopiedKey((current) => (current === key ? '' : current))
      }, 1800)
    } catch {
      toast.error(`Không thể sao chép ${label}.`)
    }
  }

  const handleConfirmSucceeded = async (payload) => {
    if (!refund?.id) return
    const targetId = String(refund.id)
    try {
      const res = await confirmAdminRefundSucceeded(refund.id, payload)
      if (activeRefundIdRef.current !== targetId) return
      abortRef.current?.abort()
      if (res.data) {
        setRefund(res.data)
        setErrorMessage('')
      }
      setIsConfirmModalOpen(false)
      toast.success(res.message)
    } catch (error) {
      if (activeRefundIdRef.current !== targetId) return
      const status = error?.response?.status
      const apiErr = error?.response?.data
      toast.error(
        apiErr?.message || 'Không thể xác nhận chuyển khoản hoàn tiền lúc này.'
      )
      if (status === 409 && apiErr?.code === 'REFUND_STATUS_CONFLICT') {
        setIsConfirmModalOpen(false)
        triggerReload()
      }
    }
  }

  const handleMarkFailed = async (payload) => {
    if (!refund?.id) return
    const targetId = String(refund.id)
    try {
      const res = await markAdminRefundFailed(refund.id, payload)
      if (activeRefundIdRef.current !== targetId) return
      abortRef.current?.abort()
      if (res.data) {
        setRefund(res.data)
        setErrorMessage('')
      }
      setIsFailModalOpen(false)
      toast.success(res.message)
    } catch (error) {
      if (activeRefundIdRef.current !== targetId) return
      const status = error?.response?.status
      const apiErr = error?.response?.data
      toast.error(
        apiErr?.message || 'Không thể đánh dấu lệnh hoàn tiền thất bại.'
      )
      if (status === 409 && apiErr?.code === 'REFUND_STATUS_CONFLICT') {
        setIsFailModalOpen(false)
        triggerReload()
      }
    }
  }

  if (isLoading && !refund) {
    return (
      <div className="space-y-4 font-sans">
        <div className="h-10 w-72 bg-neutral-200 rounded-md animate-pulse" />
        <div className="h-44 bg-white border border-neutral-200 rounded-md animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="h-64 bg-white border border-neutral-200 rounded-md animate-pulse" />
          <div className="h-64 bg-white border border-neutral-200 rounded-md animate-pulse" />
        </div>
      </div>
    )
  }

  if (errorMessage && !refund) {
    return (
      <div className="bg-white border border-neutral-200 rounded-md p-8 text-center space-y-4 font-sans">
        <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
        <p className="text-sm text-neutral-700">{errorMessage}</p>
        <div className="flex items-center justify-center gap-3">
          <Link to="/admin/refunds">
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

  if (!refund) return null

  const isOpenRefund = refund.status === 'PENDING' || refund.status === 'UNKNOWN'

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-2">
          <Link
            to="/admin/refunds"
            className="inline-flex items-center gap-1.5 text-sm text-neutral-600 hover:text-primary-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Hoàn tiền khách hàng</span>
          </Link>

          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-bold text-ink">
              Chi tiết lệnh hoàn tiền
            </h1>
            <StatusBadge
              status={refund.status}
              configMap={REFUND_STATUS_CONFIG}
            />
          </div>

          <p className="font-mono text-xs text-neutral-500 break-all">
            {refund.merchantRefundReference}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isOpenRefund && (
            <>
              <Button
                type="button"
                variant="primary"
                size="md"
                leftIcon={<CheckCircle2 className="w-4 h-4" />}
                onClick={() => setIsConfirmModalOpen(true)}
              >
                Xác nhận đã chuyển
              </Button>
              <Button
                type="button"
                variant="danger"
                size="md"
                leftIcon={<XCircle className="w-4 h-4" />}
                onClick={() => setIsFailModalOpen(true)}
              >
                Đánh dấu thất bại
              </Button>
            </>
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

      {/* Banner lỗi nếu lệnh thất bại */}
      {refund.status === 'FAILED' && (refund.failureCode || refund.failureReason) && (
        <div className="bg-red-50 border border-red-200 rounded-md p-4 flex items-start gap-2.5 text-sm text-red-800">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <div className="space-y-0.5">
            {refund.failureCode && (
              <p className="font-semibold">
                {REFUND_FAILURE_CODE_LABELS[refund.failureCode] ||
                  refund.failureCode}
              </p>
            )}
            {refund.failureReason && (
              <p className="text-xs leading-relaxed">{refund.failureReason}</p>
            )}
          </div>
        </div>
      )}

      {/* Thông tin chuyển khoản nhận hoàn (Snapshot đầy đủ chỉ hiện trên màn chi tiết) */}
      <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-neutral-100 pb-3">
          <Landmark className="w-4 h-4 text-primary-600" />
          <h2 className="text-base font-semibold text-ink">
            Thông tin chuyển khoản nhận hoàn
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div>
            <p className="text-xs text-neutral-500">Số tiền cần chuyển</p>
            <div className="flex items-center gap-1.5 mt-1">
              <span className="text-lg font-bold text-primary-600 tabular-nums">
                {formatVnd(refund.amountVnd)}
              </span>
              <button
                type="button"
                onClick={() => handleCopy('amount', refund.amountVnd, 'số tiền')}
                aria-label="Sao chép số tiền"
                className="p-1 text-neutral-400 hover:text-neutral-600 transition-colors cursor-pointer bg-transparent border-0"
              >
                {copiedKey === 'amount' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div>
            <p className="text-xs text-neutral-500">Ngân hàng</p>
            <p className="font-semibold text-ink mt-1">
              {refund.bankNameSnapshot || '—'}
            </p>
          </div>

          <div>
            <p className="text-xs text-neutral-500">Số tài khoản nhận</p>
            <div className="flex items-center gap-1.5 mt-1">
              <span className="font-mono font-semibold text-ink tabular-nums break-all">
                {refund.accountNumberSnapshot ||
                  refund.maskedAccountNumberSnapshot ||
                  '—'}
              </span>
              {refund.accountNumberSnapshot && (
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      'accountNumber',
                      refund.accountNumberSnapshot,
                      'số tài khoản'
                    )
                  }
                  aria-label="Sao chép số tài khoản"
                  className="p-1 text-neutral-400 hover:text-neutral-600 transition-colors cursor-pointer bg-transparent border-0"
                >
                  {copiedKey === 'accountNumber' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>
          </div>

          <div>
            <p className="text-xs text-neutral-500">Tên chủ tài khoản</p>
            <div className="flex items-center gap-1.5 mt-1">
              <span className="font-semibold text-ink">
                {refund.accountHolderNameSnapshot || '—'}
              </span>
              {refund.accountHolderNameSnapshot && (
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      'holderName',
                      refund.accountHolderNameSnapshot,
                      'tên chủ tài khoản'
                    )
                  }
                  aria-label="Sao chép tên chủ tài khoản"
                  className="p-1 text-neutral-400 hover:text-neutral-600 transition-colors cursor-pointer bg-transparent border-0"
                >
                  {copiedKey === 'holderName' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Hai cột thông tin chi tiết */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Thông tin lệnh hoàn */}
        <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
          <div className="border-b border-neutral-100 pb-3">
            <h2 className="text-base font-semibold text-ink">
              Thông tin lệnh hoàn
            </h2>
          </div>

          <dl className="divide-y divide-neutral-100 text-sm">
            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Đơn đặt lịch</dt>
              <dd>
                <Link
                  to={`/admin/bookings/${refund.bookingId}`}
                  className="font-semibold text-primary-600 hover:underline tabular-nums"
                >
                  {refund.bookingCode}
                </Link>
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Khách hàng</dt>
              <dd className="text-right">
                <p className="font-medium text-ink">
                  {refund.customerDisplayName || '—'}
                </p>
                {refund.customerEmail && (
                  <p className="text-xs text-neutral-500 break-all">
                    {refund.customerEmail}
                  </p>
                )}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Mã giao dịch chuyển khoản</dt>
              <dd className="font-mono text-xs font-medium text-ink break-all">
                {refund.externalRefundId || '—'}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Số tiền thực hoàn</dt>
              <dd
                className={`tabular-nums ${
                  refund.settledAmountVnd == null
                    ? 'text-neutral-400'
                    : 'font-semibold text-emerald-700'
                }`}
              >
                {formatVndOrUnknown(refund.settledAmountVnd)}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Phí chuyển khoản</dt>
              <dd
                className={`tabular-nums ${
                  refund.processingFeeVnd == null
                    ? 'text-neutral-400'
                    : 'font-medium text-ink'
                }`}
              >
                {formatVndOrUnknown(refund.processingFeeVnd)}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Thời điểm lập lệnh</dt>
              <dd className="font-medium text-ink tabular-nums">
                {formatDateTimeVi(refund.requestedAt)}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Thời điểm hoàn tất</dt>
              <dd className="font-medium text-ink tabular-nums">
                {formatDateTimeVi(refund.settledAt)}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Quản trị viên xử lý</dt>
              <dd className="font-medium text-ink break-all">
                {refund.processedByAdminEmail || '—'}
              </dd>
            </div>
          </dl>
        </section>

        {/* Giao dịch thu gốc */}
        <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-neutral-100 pb-3">
            <h2 className="text-base font-semibold text-ink">
              Giao dịch thu gốc
            </h2>
            <CreditCard className="w-4 h-4 text-neutral-400" />
          </div>

          <dl className="divide-y divide-neutral-100 text-sm">
            <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <dt className="text-neutral-500">Mã tham chiếu giao dịch</dt>
              <dd>
                <Link
                  to={`/admin/payments/${refund.paymentTransactionId}`}
                  className="font-mono text-xs font-semibold text-primary-600 hover:underline break-all"
                >
                  {refund.paymentMerchantReference || `#${refund.paymentTransactionId}`}
                </Link>
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Cổng thu gốc</dt>
              <dd className="font-medium text-ink">{refund.processor || '—'}</dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Số tiền yêu cầu thu</dt>
              <dd className="font-medium text-ink tabular-nums">
                {formatVndOrUnknown(refund.paymentExpectedAmountVnd)}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Số tiền thực thu</dt>
              <dd className="font-semibold text-emerald-700 tabular-nums">
                {formatVndOrUnknown(refund.paymentReceivedAmountVnd)}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Tổng nghĩa vụ hoàn của giao dịch</dt>
              <dd className="font-semibold text-red-600 tabular-nums">
                {formatVndOrUnknown(refund.paymentRefundDueVnd)}
              </dd>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Căn cứ phát sinh hoàn</dt>
              <dd className="font-medium text-ink">
                {refund.paymentRefundReason
                  ? REFUND_REASON_LABELS[refund.paymentRefundReason] ||
                    refund.paymentRefundReason
                  : '—'}
              </dd>
            </div>
          </dl>

          <div className="pt-2">
            <Link to={`/admin/payments/${refund.paymentTransactionId}`}>
              <Button variant="secondary" size="sm">
                Mở chi tiết giao dịch thu
              </Button>
            </Link>
          </div>
        </section>
      </div>

      {/* Nhật ký xử lý hoàn tiền */}
      <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-neutral-100 pb-3">
          <History className="w-4 h-4 text-primary-600" />
          <h2 className="text-base font-semibold text-ink">
            Nhật ký xử lý hoàn tiền
          </h2>
        </div>

        {!refund.auditLogs || refund.auditLogs.length === 0 ? (
          <p className="text-sm text-neutral-500">
            Chưa có bản ghi nhật ký nào cho lệnh hoàn tiền này.
          </p>
        ) : (
          <div className="divide-y divide-neutral-100">
            {refund.auditLogs.map((log) => {
              const changes =
                log.changes && typeof log.changes === 'object' ? log.changes : null

              return (
                <div
                  key={log.id}
                  className="py-3.5 first:pt-0 last:pb-0 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">
                      {REFUND_AUDIT_ACTION_LABELS[log.action] || log.action}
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
                      Ghi chú / Lý do: {log.reason}
                    </p>
                  )}

                  {changes && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-600 pt-1">
                      {(changes.beforeStatus || changes.afterStatus) && (
                        <span>
                          Trạng thái:{' '}
                          <strong className="text-ink">
                            {getRefundStatusLabel(changes.beforeStatus)}
                          </strong>{' '}
                          →{' '}
                          <strong className="text-ink">
                            {getRefundStatusLabel(changes.afterStatus)}
                          </strong>
                        </span>
                      )}
                      {changes.amountVnd != null && (
                        <span className="tabular-nums">
                          Số tiền:{' '}
                          <strong className="text-ink">
                            {formatVnd(changes.amountVnd)}
                          </strong>
                        </span>
                      )}
                      {changes.settledAmountVnd != null && (
                        <span className="tabular-nums">
                          Thực hoàn:{' '}
                          <strong className="text-emerald-700">
                            {formatVnd(changes.settledAmountVnd)}
                          </strong>
                        </span>
                      )}
                      {changes.externalRefundId && (
                        <span>
                          Mã chuyển:{' '}
                          <strong className="font-mono text-ink">
                            {changes.externalRefundId}
                          </strong>
                        </span>
                      )}
                      {changes.failureCode && (
                        <span>
                          Mã lỗi:{' '}
                          <strong className="text-red-600">
                            {REFUND_FAILURE_CODE_LABELS[changes.failureCode] ||
                              changes.failureCode}
                          </strong>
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

      <AdminConfirmRefundModal
        isOpen={isConfirmModalOpen}
        refund={refund}
        onClose={() => setIsConfirmModalOpen(false)}
        onConfirm={handleConfirmSucceeded}
      />

      <AdminFailRefundModal
        isOpen={isFailModalOpen}
        refund={refund}
        onClose={() => setIsFailModalOpen(false)}
        onConfirm={handleMarkFailed}
      />
    </div>
  )
}

export default AdminRefundDetailPage
