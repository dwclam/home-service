import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  Landmark,
  Copy,
  Check,
  CheckCircle2,
  XCircle,
  ExternalLink,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getAdminPayoutDetail,
  confirmAdminPayoutSucceeded,
  markAdminPayoutFailed,
  confirmPayoutSchema,
  failPayoutSchema,
} from '../../features/admin/settlementAndPayoutApi'
import { PAYOUT_STATUS_CONFIG } from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { FormField } from '../../components/ui/FormField'
import { Input } from '../../components/ui/Input'
import { formatDateTimeVi } from '../../lib/date'

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

const ConfirmPayoutModal = ({ payout, onClose, onConfirm }) => {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(confirmPayoutSchema),
    defaultValues: {
      externalTransferReference: '',
      processingFeeVnd: '',
      receiptUrl: '',
    },
  })

  const onSubmit = async (values) => {
    const rawAccount = String(payout.accountNumberSnapshot || '').replace(
      /\s+/g,
      ''
    )
    if (rawAccount) {
      if (
        String(values.externalTransferReference || '')
          .replace(/\s+/g, '')
          .includes(rawAccount)
      ) {
        setError('externalTransferReference', {
          type: 'manual',
          message: 'Mã giao dịch không được chứa số tài khoản nhận tiền.',
        })
        return
      }
      if (
        values.receiptUrl &&
        String(values.receiptUrl).replace(/\s+/g, '').includes(rawAccount)
      ) {
        setError('receiptUrl', {
          type: 'manual',
          message: 'Đường dẫn chứng từ không được chứa số tài khoản nhận tiền.',
        })
        return
      }
    }

    await onConfirm(values)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-payout-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <h3
            id="confirm-payout-title"
            className="text-[17px] font-semibold text-ink"
          >
            Xác nhận đã chuyển tiền cho Nhà cung cấp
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

        <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-4">
          <div className="p-3.5 rounded-md bg-neutral-50 border border-neutral-200 text-xs space-y-1">
            <p className="font-semibold text-ink">
              {payout.providerBusinessName || 'Nhà cung cấp'} ·{' '}
              {payout.bookingCode}
            </p>
            <p className="text-neutral-600 tabular-nums">
              Số tiền chuyển:{' '}
              <strong className="text-emerald-700">
                {formatVnd(payout.amountVnd)}
              </strong>{' '}
              · {payout.bankCodeSnapshot || '—'}{' '}
              {payout.maskedAccountNumberSnapshot || ''}
            </p>
          </div>

          <FormField
            label="Mã giao dịch chuyển khoản ngân hàng"
            htmlFor="payout-external-ref"
            required
            error={errors.externalTransferReference?.message}
          >
            <Input
              id="payout-external-ref"
              placeholder="Ví dụ: VCB-20261213-0088"
              error={Boolean(errors.externalTransferReference)}
              {...register('externalTransferReference')}
            />
          </FormField>

          <FormField
            label="Phí chuyển khoản (VND, tùy chọn)"
            htmlFor="payout-fee"
            error={errors.processingFeeVnd?.message}
          >
            <Input
              id="payout-fee"
              type="number"
              min="0"
              step="1"
              placeholder="Để trống nếu miễn phí chuyển khoản"
              error={Boolean(errors.processingFeeVnd)}
              {...register('processingFeeVnd')}
            />
          </FormField>

          <FormField
            label="Đường dẫn ảnh / biên lai chứng từ (tùy chọn)"
            htmlFor="payout-receipt-url"
            error={errors.receiptUrl?.message}
          >
            <Input
              id="payout-receipt-url"
              placeholder="https://..."
              error={Boolean(errors.receiptUrl)}
              {...register('receiptUrl')}
            />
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
              Xác nhận đã chuyển
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

const FailPayoutModal = ({ payout, onClose, onConfirm }) => {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(failPayoutSchema),
    defaultValues: { reason: '' },
  })

  const reasonVal = useWatch({ control, name: 'reason' }) || ''

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fail-payout-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <h3
            id="fail-payout-title"
            className="text-[17px] font-semibold text-ink"
          >
            Đánh dấu phiếu chi thất bại / Hủy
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
            Phiếu chi của đơn <strong>{payout.bookingCode}</strong> sẽ chuyển sang
            trạng thái thất bại. Nghĩa vụ chi trả cho Nhà cung cấp vẫn được giữ
            nguyên để lập lại phiếu mới sau khi kiểm tra tài khoản ngân hàng.
          </p>

          <FormField
            label="Lý do chuyển thất bại hoặc hủy phiếu"
            htmlFor="fail-payout-reason"
            required
            error={errors.reason?.message}
          >
            <textarea
              id="fail-payout-reason"
              rows={3}
              {...register('reason')}
              placeholder="Ví dụ: Ngân hàng từ chối giao dịch do sai tên chủ tài khoản..."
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
              Xác nhận đánh dấu thất bại
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

export const AdminPayoutDetailPage = () => {
  const { payoutId } = useParams()
  return <AdminPayoutDetailContent key={payoutId} payoutId={payoutId} />
}

const AdminPayoutDetailContent = ({ payoutId }) => {
  const [payout, setPayout] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [copiedKey, setCopiedKey] = useState('')
  const [modalMode, setModalMode] = useState(null)

  const abortRef = useRef(null)

  const triggerReload = () => {
    setIsLoading(true)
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
        const data = await getAdminPayoutDetail(payoutId, {
          signal: controller.signal,
        })
        if (!isMounted || controller.signal.aborted) return
        setPayout(data)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted || controller.signal.aborted || error?.code === 'ERR_CANCELED') {
          return
        }
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải chi tiết phiếu chi trả.'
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
  }, [payoutId, reloadTick])

  const handleCopy = async (key, value, label) => {
    if (!value) return
    try {
      await navigator.clipboard.writeText(String(value))
      setCopiedKey(key)
      toast.success(`Đã sao chép ${label}.`)
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? '' : curr))
      }, 1800)
    } catch {
      toast.error(`Không thể sao chép ${label}.`)
    }
  }

  const handleConfirmSucceeded = async (values) => {
    if (!payout?.id) return
    try {
      const res = await confirmAdminPayoutSucceeded(payout.id, values)
      if (res.data) setPayout(res.data)
      setModalMode(null)
      toast.success(res.message)
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể xác nhận chuyển tiền lúc này.'
      )
      if (error?.response?.status === 409) {
        setModalMode(null)
        triggerReload()
      }
    }
  }

  const handleMarkFailed = async (values) => {
    if (!payout?.id) return
    try {
      const res = await markAdminPayoutFailed(payout.id, values)
      if (res.data) setPayout(res.data)
      setModalMode(null)
      toast.success(res.message)
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể cập nhật trạng thái phiếu chi lúc này.'
      )
      if (error?.response?.status === 409) {
        setModalMode(null)
        triggerReload()
      }
    }
  }

  const canResolve =
    payout?.status === 'PENDING' || payout?.status === 'UNKNOWN'

  if (isLoading) {
    return (
      <div className="space-y-5 font-sans">
        <div className="h-10 w-64 bg-white border border-neutral-200 rounded-md animate-pulse" />
        <div className="h-44 bg-white border border-neutral-200 rounded-md animate-pulse" />
        <div className="h-48 bg-white border border-neutral-200 rounded-md animate-pulse" />
      </div>
    )
  }

  if (errorMessage || !payout) {
    return (
      <div className="bg-white border border-neutral-200 rounded-md p-8 text-center space-y-3 font-sans">
        <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
        <p className="text-sm text-neutral-700">
          {errorMessage || 'Không tìm thấy phiếu chi trả.'}
        </p>
        <div className="flex items-center justify-center gap-3">
          <Link
            to="/admin/payouts"
            className="text-sm font-medium text-neutral-600 hover:underline"
          >
            Quay lại danh sách
          </Link>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={triggerReload}
          >
            Thử lại
          </Button>
        </div>
      </div>
    )
  }

  const accountNumberDisplay =
    payout.accountNumberSnapshot || payout.maskedAccountNumberSnapshot || '—'

  return (
    <div className="space-y-6 font-sans max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/admin/payouts"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-ink"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Quay lại danh sách phiếu chi
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-bold text-ink">
              Phiếu chi trả {payout.bookingCode}
            </h1>
            <StatusBadge
              status={payout.status}
              configMap={PAYOUT_STATUS_CONFIG}
            />
          </div>
          <p className="text-xs font-mono text-neutral-500">
            {payout.merchantTransferReference}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="md"
            leftIcon={<RefreshCw className="w-4 h-4" />}
            onClick={triggerReload}
          >
            Làm mới
          </Button>
          {canResolve && (
            <>
              <Button
                type="button"
                variant="danger"
                size="md"
                leftIcon={<XCircle className="w-4 h-4" />}
                onClick={() => setModalMode('fail')}
              >
                Thất bại / Hủy
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                leftIcon={<CheckCircle2 className="w-4 h-4" />}
                onClick={() => setModalMode('confirm')}
              >
                Xác nhận đã chuyển tiền
              </Button>
            </>
          )}
        </div>
      </div>

      {payout.status === 'FAILED' && payout.failureReason && (
        <div className="bg-red-50 border border-red-200 rounded-md p-4 text-sm text-red-900">
          <span className="font-semibold">Lý do thất bại / hủy: </span>
          <span>{payout.failureReason}</span>
        </div>
      )}

      {/* Thẻ thông tin chuyển khoản ngân hàng */}
      <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Landmark className="w-4 h-4 text-primary-600" />
          <h2 className="text-base font-semibold text-ink">
            Thông tin chuyển khoản cho Nhà cung cấp
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-md bg-neutral-50 border border-neutral-200 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-neutral-500">Số tiền chuyển</p>
              <p className="text-lg font-bold text-emerald-700 tabular-nums mt-0.5">
                {formatVnd(payout.amountVnd)}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                handleCopy('amount', payout.amountVnd, 'số tiền chuyển')
              }
              className="p-2 rounded-md border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100 cursor-pointer"
              title="Sao chép số tiền"
            >
              {copiedKey === 'amount' ? (
                <Check className="w-4 h-4 text-emerald-600" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="p-3.5 rounded-md bg-neutral-50 border border-neutral-200">
            <p className="text-xs text-neutral-500">Ngân hàng nhận</p>
            <p className="text-base font-semibold text-ink mt-0.5">
              {payout.bankCodeSnapshot || '—'}
            </p>
          </div>

          <div className="p-3.5 rounded-md bg-neutral-50 border border-neutral-200 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-neutral-500">Số tài khoản nhận</p>
              <p className="text-base font-mono font-bold text-ink tabular-nums mt-0.5">
                {accountNumberDisplay}
              </p>
            </div>
            {payout.accountNumberSnapshot && (
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    'account',
                    payout.accountNumberSnapshot,
                    'số tài khoản'
                  )
                }
                className="p-2 rounded-md border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                title="Sao chép số tài khoản"
              >
                {copiedKey === 'account' ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            )}
          </div>

          <div className="p-3.5 rounded-md bg-neutral-50 border border-neutral-200 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-neutral-500">Tên chủ tài khoản</p>
              <p className="text-base font-semibold text-ink uppercase mt-0.5">
                {payout.accountHolderNameSnapshot || '—'}
              </p>
            </div>
            {payout.accountHolderNameSnapshot && (
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    'holder',
                    payout.accountHolderNameSnapshot,
                    'tên chủ tài khoản'
                  )
                }
                className="p-2 rounded-md border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                title="Sao chép tên chủ tài khoản"
              >
                {copiedKey === 'holder' ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Tóm tắt đối chiếu */}
      <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-3 text-sm">
        <h2 className="text-base font-semibold text-ink">
          Thông tin đối chiếu
        </h2>

        <dl className="divide-y divide-neutral-100">
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-neutral-500">Đơn đặt lịch</dt>
            <dd>
              <Link
                to={`/admin/bookings/${payout.bookingId}`}
                className="font-semibold text-primary-600 hover:underline tabular-nums"
              >
                {payout.bookingCode}
              </Link>
            </dd>
          </div>

          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-neutral-500">Nhà cung cấp</dt>
            <dd className="text-right">
              <span className="font-medium text-ink">
                {payout.providerBusinessName || '—'}
              </span>
              {payout.providerEmail && (
                <span className="text-xs text-neutral-500 ml-1.5">
                  ({payout.providerEmail})
                </span>
              )}
            </dd>
          </div>

          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-neutral-500">Thời điểm lập phiếu</dt>
            <dd className="text-ink tabular-nums">
              {formatDateTimeVi(payout.requestedAt)}
            </dd>
          </div>

          {payout.settledAt && (
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-neutral-500">Thời điểm chuyển tiền</dt>
              <dd className="text-ink tabular-nums">
                {formatDateTimeVi(payout.settledAt)}
              </dd>
            </div>
          )}

          {payout.externalTransferReference && (
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-neutral-500">Mã giao dịch ngân hàng</dt>
              <dd className="font-mono font-semibold text-ink break-all">
                {payout.externalTransferReference}
              </dd>
            </div>
          )}

          {payout.processingFeeVnd != null && payout.processingFeeVnd > 0 && (
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-neutral-500">Phí chuyển khoản</dt>
              <dd className="text-ink tabular-nums">
                {formatVnd(payout.processingFeeVnd)}
              </dd>
            </div>
          )}

          {payout.receiptUrl && (
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-neutral-500">Chứng từ chuyển khoản</dt>
              <dd>
                <a
                  href={payout.receiptUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-primary-600 hover:underline"
                >
                  Xem biên lai
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </dd>
            </div>
          )}
        </dl>
      </section>

      {modalMode === 'confirm' && (
        <ConfirmPayoutModal
          key={`confirm-${payout.id}`}
          payout={payout}
          onClose={() => setModalMode(null)}
          onConfirm={handleConfirmSucceeded}
        />
      )}

      {modalMode === 'fail' && (
        <FailPayoutModal
          key={`fail-${payout.id}`}
          payout={payout}
          onClose={() => setModalMode(null)}
          onConfirm={handleMarkFailed}
        />
      )}
    </div>
  )
}

export default AdminPayoutDetailPage
