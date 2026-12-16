import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  Search,
  Landmark,
  Copy,
  Check,
  X,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getAdminPayouts,
  getAdminProviderBankAccounts,
  getAdminProviderBankAccountDetail,
  verifyAdminProviderBankAccount,
  unverifyAdminProviderBankAccount,
  unverifyProviderBankSchema,
} from '../../features/admin/settlementAndPayoutApi'
import {
  PAYOUT_STATUS_CONFIG,
  BANK_VERIFICATION_CONFIG,
} from '../../constants/status'
import { DataTable } from '../../components/ui/DataTable'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { FormField } from '../../components/ui/FormField'
import { notifyNavBadgesRefresh } from '../../features/notifications/useNavBadges'
import { formatDateTimeVi } from '../../lib/date'

const PAGE_SIZE = 15

const PAYOUT_STATUS_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'PENDING', label: 'Chờ chuyển khoản' },
  { key: 'SUCCEEDED', label: 'Đã chuyển tiền' },
  { key: 'FAILED', label: 'Chuyển thất bại' },
]

const BANK_STATUS_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'PENDING', label: 'Chờ xác minh' },
  { key: 'VERIFIED', label: 'Đã xác minh' },
  { key: 'NOT_PROVIDED', label: 'Chưa khai báo' },
]

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

const ProviderBankVerificationModal = ({
  providerId,
  onClose,
  onUpdated,
}) => {
  const [detail, setDetail] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [isVerifying, setIsVerifying] = useState(false)
  const [showUnverifyForm, setShowUnverifyForm] = useState(false)
  const [copiedKey, setCopiedKey] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting: isUnverifying },
  } = useForm({
    resolver: zodResolver(unverifyProviderBankSchema),
    defaultValues: { reason: '' },
  })

  const reasonVal = useWatch({ control, name: 'reason' }) || ''

  useEffect(() => {
    const controller = new AbortController()
    let isMounted = true

    const fetchDetail = async () => {
      try {
        const data = await getAdminProviderBankAccountDetail(providerId, {
          signal: controller.signal,
        })
        if (!isMounted || controller.signal.aborted) return
        setDetail(data)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted || controller.signal.aborted || error?.code === 'ERR_CANCELED') {
          return
        }
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải thông tin tài khoản ngân hàng của Nhà cung cấp.'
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
  }, [providerId, reloadTick])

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

  const handleVerify = async () => {
    setIsVerifying(true)
    try {
      const res = await verifyAdminProviderBankAccount(providerId)
      setDetail(res.data)
      toast.success(res.message)
      onUpdated?.()
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể xác minh tài khoản ngân hàng lúc này.'
      )
      if (error?.response?.status === 409) {
        setIsLoading(true)
        setReloadTick((t) => t + 1)
      }
    } finally {
      setIsVerifying(false)
    }
  }

  const handleUnverify = async (values) => {
    try {
      const res = await unverifyAdminProviderBankAccount(providerId, {
        reason: values.reason,
      })
      setDetail(res.data)
      setShowUnverifyForm(false)
      toast.success(res.message)
      onUpdated?.()
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể gỡ xác minh tài khoản ngân hàng lúc này.'
      )
      if (error?.response?.status === 409) {
        setIsLoading(true)
        setReloadTick((t) => t + 1)
      }
    }
  }

  const busy = isVerifying || isUnverifying

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="provider-bank-modal-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <h3
            id="provider-bank-modal-title"
            className="text-[17px] font-semibold text-ink"
          >
            Tài khoản ngân hàng Nhà cung cấp
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 cursor-pointer disabled:opacity-50"
            aria-label="Đóng hộp thoại"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {isLoading ? (
            <div className="space-y-3">
              <div className="h-14 bg-neutral-100 rounded-md animate-pulse" />
              <div className="h-28 bg-neutral-100 rounded-md animate-pulse" />
            </div>
          ) : errorMessage || !detail ? (
            <div className="text-center py-4 space-y-3">
              <AlertCircle className="w-7 h-7 text-red-500 mx-auto" />
              <p className="text-sm text-neutral-700">
                {errorMessage || 'Không tìm thấy thông tin tài khoản.'}
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setIsLoading(true)
                  setReloadTick((t) => t + 1)
                }}
              >
                Thử lại
              </Button>
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-neutral-100">
                <div>
                  <p className="font-semibold text-ink">
                    {detail.businessName || detail.displayName || 'Nhà cung cấp'}
                  </p>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    {detail.email || '—'}
                  </p>
                </div>
                <StatusBadge
                  status={detail.bankVerificationStatus}
                  configMap={BANK_VERIFICATION_CONFIG}
                />
              </div>

              {detail.bankVerificationStatus === 'NOT_PROVIDED' ||
              !detail.accountNumber ? (
                <div className="p-4 rounded-md bg-neutral-50 border border-neutral-200 text-sm text-neutral-600">
                  Nhà cung cấp chưa khai báo thông tin tài khoản ngân hàng nhận tiền.
                </div>
              ) : (
                <div className="p-4 rounded-md bg-neutral-50 border border-neutral-200 space-y-3 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-neutral-500">Ngân hàng</span>
                    <span className="font-semibold text-ink">
                      {detail.bankCode}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-neutral-500">Số tài khoản</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-ink tabular-nums">
                        {detail.accountNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            'stk',
                            detail.accountNumber,
                            'số tài khoản'
                          )
                        }
                        className="p-1 rounded border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                        title="Sao chép số tài khoản"
                      >
                        {copiedKey === 'stk' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-neutral-500">Chủ tài khoản</span>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-ink uppercase">
                        {detail.accountHolderName}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            'holder',
                            detail.accountHolderName,
                            'tên chủ tài khoản'
                          )
                        }
                        className="p-1 rounded border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                        title="Sao chép tên chủ tài khoản"
                      >
                        {copiedKey === 'holder' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {detail.bankVerifiedAt && (
                    <div className="pt-2 border-t border-neutral-200 flex items-center justify-between gap-3 text-xs text-neutral-500">
                      <span>Đã xác minh lúc</span>
                      <span className="tabular-nums">
                        {formatDateTimeVi(detail.bankVerifiedAt)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {showUnverifyForm && detail.bankVerificationStatus === 'VERIFIED' && (
                <form
                  onSubmit={handleSubmit(handleUnverify)}
                  className="pt-2 space-y-3 border-t border-neutral-200"
                >
                  <FormField
                    label="Lý do gỡ xác minh"
                    htmlFor="unverify-bank-reason"
                    required
                    error={errors.reason?.message}
                  >
                    <textarea
                      id="unverify-bank-reason"
                      rows={2}
                      {...register('reason')}
                      placeholder="Nhập lý do yêu cầu đối tác kiểm tra lại thông tin tài khoản..."
                      className="w-full rounded-md border border-neutral-200 px-3.5 py-2.5 text-sm text-ink placeholder:text-neutral-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
                    />
                    <div className="mt-1 flex justify-end text-[11px] text-neutral-400 tabular-nums">
                      {reasonVal.trim().length}/500
                    </div>
                  </FormField>

                  <div className="flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={isUnverifying}
                      onClick={() => setShowUnverifyForm(false)}
                    >
                      Hủy
                    </Button>
                    <Button
                      type="submit"
                      variant="danger"
                      size="sm"
                      isLoading={isUnverifying}
                    >
                      Xác nhận gỡ xác minh
                    </Button>
                  </div>
                </form>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={onClose}
                  disabled={busy}
                >
                  Đóng
                </Button>

                {detail.bankVerificationStatus === 'PENDING' &&
                  detail.accountNumber && (
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      leftIcon={<ShieldCheck className="w-4 h-4" />}
                      isLoading={isVerifying}
                      onClick={handleVerify}
                    >
                      Xác minh tài khoản
                    </Button>
                  )}

                {detail.bankVerificationStatus === 'VERIFIED' &&
                  !showUnverifyForm && (
                    <Button
                      type="button"
                      variant="danger"
                      size="md"
                      onClick={() => setShowUnverifyForm(true)}
                    >
                      Gỡ xác minh
                    </Button>
                  )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export const AdminPayoutsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = searchParams.get('tab') === 'banks' ? 'banks' : 'payouts'
  const bookingIdParam = searchParams.get('bookingId') || ''

  const [payoutStatus, setPayoutStatus] = useState('ALL')
  const [payoutKeywordInput, setPayoutKeywordInput] = useState('')
  const [payoutKeyword, setPayoutKeyword] = useState('')
  const [payoutPage, setPayoutPage] = useState(0)
  const [payoutData, setPayoutData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  })
  const [payoutLoading, setPayoutLoading] = useState(true)
  const [payoutError, setPayoutError] = useState('')

  const [bankStatus, setBankStatus] = useState('ALL')
  const [bankKeywordInput, setBankKeywordInput] = useState('')
  const [bankKeyword, setBankKeyword] = useState('')
  const [bankPage, setBankPage] = useState(0)
  const [bankData, setBankData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  })
  const [bankLoading, setBankLoading] = useState(true)
  const [bankError, setBankError] = useState('')

  const [reloadTick, setReloadTick] = useState(0)
  const [selectedProviderId, setSelectedProviderId] = useState(null)

  const switchTab = (nextTab) => {
    const next = new URLSearchParams(searchParams)
    if (nextTab === 'banks') {
      next.set('tab', 'banks')
      next.delete('bookingId')
    } else {
      next.delete('tab')
    }
    setSearchParams(next)
  }

  const clearBookingIdFilter = () => {
    const next = new URLSearchParams(searchParams)
    next.delete('bookingId')
    setPayoutPage(0)
    setSearchParams(next)
  }

  useEffect(() => {
    if (activeTab !== 'payouts') return
    const controller = new AbortController()
    let isMounted = true

    const fetchPayouts = async () => {
      setPayoutLoading(true)
      try {
        const data = await getAdminPayouts(
          {
            status: payoutStatus,
            bookingId: bookingIdParam || undefined,
            keyword: payoutKeyword || undefined,
            page: payoutPage,
            size: PAGE_SIZE,
          },
          { signal: controller.signal }
        )
        if (!isMounted || controller.signal.aborted) return
        setPayoutData(data)
        setPayoutError('')
      } catch (error) {
        if (!isMounted || controller.signal.aborted || error?.code === 'ERR_CANCELED') {
          return
        }
        setPayoutError(
          error?.response?.data?.message ||
            'Không thể tải danh sách phiếu chi trả Nhà cung cấp.'
        )
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setPayoutLoading(false)
        }
      }
    }

    fetchPayouts()
    return () => {
      isMounted = false
      controller.abort()
    }
  }, [activeTab, payoutStatus, bookingIdParam, payoutKeyword, payoutPage, reloadTick])

  useEffect(() => {
    if (activeTab !== 'banks') return
    const controller = new AbortController()
    let isMounted = true

    const fetchBanks = async () => {
      setBankLoading(true)
      try {
        const data = await getAdminProviderBankAccounts(
          {
            status: bankStatus,
            keyword: bankKeyword || undefined,
            page: bankPage,
            size: PAGE_SIZE,
          },
          { signal: controller.signal }
        )
        if (!isMounted || controller.signal.aborted) return
        setBankData(data)
        setBankError('')
      } catch (error) {
        if (!isMounted || controller.signal.aborted || error?.code === 'ERR_CANCELED') {
          return
        }
        setBankError(
          error?.response?.data?.message ||
            'Không thể tải danh sách tài khoản ngân hàng Nhà cung cấp.'
        )
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setBankLoading(false)
        }
      }
    }

    fetchBanks()
    return () => {
      isMounted = false
      controller.abort()
    }
  }, [activeTab, bankStatus, bankKeyword, bankPage, reloadTick])

  const payoutColumns = [
    {
      key: 'booking',
      title: 'Đơn & Mã phiếu',
      render: (row) => (
        <div className="min-w-[170px]">
          <Link
            to={`/admin/bookings/${row.bookingId}`}
            className="font-semibold text-primary-600 hover:underline tabular-nums"
          >
            {row.bookingCode}
          </Link>
          <p className="text-xs text-neutral-500 font-mono mt-0.5 truncate max-w-[220px]">
            {row.merchantTransferReference}
          </p>
        </div>
      ),
    },
    {
      key: 'provider',
      title: 'Nhà cung cấp',
      render: (row) => (
        <div className="min-w-[160px]">
          <p className="font-medium text-ink">
            {row.providerBusinessName || '—'}
          </p>
          <p className="text-xs text-neutral-500 mt-0.5">
            {row.providerEmail || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'bank',
      title: 'Tài khoản nhận',
      render: (row) => (
        <div className="min-w-[160px] text-xs">
          <p className="font-semibold text-ink">
            {row.bankCodeSnapshot || '—'} ·{' '}
            <span className="font-mono tabular-nums">
              {row.maskedAccountNumberSnapshot || '—'}
            </span>
          </p>
          <p className="text-neutral-500 mt-0.5 uppercase">
            {row.accountHolderNameSnapshot || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'amount',
      title: 'Số tiền',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-ink tabular-nums whitespace-nowrap">
          {formatVnd(row.amountVnd)}
        </span>
      ),
    },
    {
      key: 'status',
      title: 'Trạng thái',
      render: (row) => (
        <StatusBadge status={row.status} configMap={PAYOUT_STATUS_CONFIG} />
      ),
    },
    {
      key: 'requestedAt',
      title: 'Ngày lập',
      render: (row) => (
        <span className="text-xs text-neutral-600 tabular-nums whitespace-nowrap">
          {formatDateTimeVi(row.requestedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      title: '',
      align: 'right',
      render: (row) => (
        <Link
          to={`/admin/payouts/${row.id}`}
          className="inline-flex items-center px-3 py-1.5 rounded-md border border-neutral-200 bg-white text-xs font-semibold text-ink hover:bg-neutral-50 whitespace-nowrap"
        >
          Chi tiết
        </Link>
      ),
    },
  ]

  const bankColumns = [
    {
      key: 'provider',
      title: 'Nhà cung cấp',
      render: (row) => (
        <div className="min-w-[180px]">
          <p className="font-medium text-ink">
            {row.businessName || row.displayName || '—'}
          </p>
          <p className="text-xs text-neutral-500 mt-0.5">{row.email || '—'}</p>
        </div>
      ),
    },
    {
      key: 'bankInfo',
      title: 'Tài khoản nhận tiền',
      render: (row) =>
        row.bankVerificationStatus === 'NOT_PROVIDED' || !row.bankCode ? (
          <span className="text-xs text-neutral-400">Chưa khai báo</span>
        ) : (
          <div className="min-w-[170px] text-xs">
            <p className="font-semibold text-ink">
              {row.bankCode} ·{' '}
              <span className="font-mono tabular-nums">
                {row.maskedAccountNumber || '—'}
              </span>
            </p>
            <p className="text-neutral-500 mt-0.5 uppercase">
              {row.accountHolderName || '—'}
            </p>
          </div>
        ),
    },
    {
      key: 'status',
      title: 'Trạng thái',
      render: (row) => (
        <StatusBadge
          status={row.bankVerificationStatus}
          configMap={BANK_VERIFICATION_CONFIG}
        />
      ),
    },
    {
      key: 'updatedAt',
      title: 'Cập nhật',
      render: (row) => (
        <span className="text-xs text-neutral-600 tabular-nums whitespace-nowrap">
          {formatDateTimeVi(row.updatedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      title: '',
      align: 'right',
      render: (row) => (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          leftIcon={<Landmark className="w-3.5 h-3.5" />}
          onClick={() => setSelectedProviderId(row.providerId)}
        >
          Xem & Xác minh
        </Button>
      ),
    },
  ]

  return (
    <div className="max-w-7xl mx-auto space-y-6 font-sans">
      <div className="nestify-section-enter">
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
          Chi trả Nhà cung cấp
        </h1>
        <p className="text-sm text-neutral-500 mt-1">
          Quản lý phiếu chi trả cho đối tác và xác minh tài khoản ngân hàng nhận tiền.
        </p>
      </div>

      {/* Chuyển chế độ */}
      <div className="flex items-center gap-1 border-b border-[#e1ebf7] nestify-section-enter">
        <button
          type="button"
          onClick={() => switchTab('payouts')}
          className={`px-4 py-2.5 text-sm border-b-2 transition-colors cursor-pointer ${
            activeTab === 'payouts'
              ? 'border-primary-600 text-primary-700 font-bold'
              : 'border-transparent text-neutral-600 font-medium hover:text-ink'
          }`}
        >
          Phiếu chi trả
        </button>
        <button
          type="button"
          onClick={() => switchTab('banks')}
          className={`px-4 py-2.5 text-sm border-b-2 transition-colors cursor-pointer ${
            activeTab === 'banks'
              ? 'border-primary-600 text-primary-700 font-bold'
              : 'border-transparent text-neutral-600 font-medium hover:text-ink'
          }`}
        >
          Tài khoản ngân hàng NCC
        </button>
      </div>

      {activeTab === 'payouts' ? (
        <>
          <div className="nestify-card nestify-section-enter p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {PAYOUT_STATUS_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setPayoutStatus(tab.key)
                    setPayoutPage(0)
                  }}
                  className={`h-9 px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    payoutStatus === tab.key
                      ? 'bg-primary-600 text-white shadow-[0_6px_14px_-6px_rgba(17,99,237,0.45)]'
                      : 'bg-white border border-[#dce7f5] text-neutral-600 hover:bg-[#f4f8ff] hover:text-primary-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                setPayoutPage(0)
                setPayoutKeyword(payoutKeywordInput.trim())
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <div className="flex-1">
                <Input
                  value={payoutKeywordInput}
                  onChange={(e) => setPayoutKeywordInput(e.target.value)}
                  placeholder="Tìm theo mã đơn, mã phiếu, mã giao dịch hoặc tên nhà cung cấp..."
                  leftIcon={<Search className="w-4 h-4" />}
                />
              </div>
              <div className="flex items-center gap-2">
                <Button type="submit" variant="primary" size="md">
                  Tìm kiếm
                </Button>
                {(payoutKeyword || bookingIdParam || payoutStatus !== 'ALL') && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => {
                      setPayoutStatus('ALL')
                      setPayoutKeywordInput('')
                      setPayoutKeyword('')
                      setPayoutPage(0)
                      if (bookingIdParam) clearBookingIdFilter()
                    }}
                  >
                    Đặt lại
                  </Button>
                )}
              </div>
            </form>

            {bookingIdParam && (
              <div className="flex items-center justify-between gap-2 text-xs bg-[#f8fbff] border border-[#dce7f5] rounded-xl px-3.5 py-2.5 text-neutral-700">
                <span>Đang lọc các phiếu chi của đơn #{bookingIdParam}.</span>
                <button
                  type="button"
                  onClick={clearBookingIdFilter}
                  className="font-semibold text-primary-700 hover:underline cursor-pointer"
                >
                  Xem tất cả đơn
                </button>
              </div>
            )}
          </div>

          <div className="nestify-section-enter" style={{ animationDelay: '50ms' }}>
            <DataTable
              columns={payoutColumns}
              data={payoutData.items}
              rowKey="id"
              isLoading={payoutLoading}
              error={payoutError}
              onRetry={() => setReloadTick((t) => t + 1)}
              emptyTitle="Chưa có phiếu chi trả nào"
              emptyDescription="Các phiếu chi trả được lập từ đơn đã chốt đối soát sẽ xuất hiện tại đây."
              pagination={
                payoutData.totalElements > 0
                  ? {
                      page: payoutData.page,
                      size: payoutData.size,
                      totalElements: payoutData.totalElements,
                      totalPages: Math.max(1, payoutData.totalPages),
                    }
                  : null
              }
              onPageChange={(nextPage) => setPayoutPage(nextPage)}
            />
          </div>
        </>
      ) : (
        <>
          <div className="nestify-card nestify-section-enter p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {BANK_STATUS_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setBankStatus(tab.key)
                    setBankPage(0)
                  }}
                  className={`h-9 px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    bankStatus === tab.key
                      ? 'bg-primary-600 text-white shadow-[0_6px_14px_-6px_rgba(17,99,237,0.45)]'
                      : 'bg-white border border-[#dce7f5] text-neutral-600 hover:bg-[#f4f8ff] hover:text-primary-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                setBankPage(0)
                setBankKeyword(bankKeywordInput.trim())
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <div className="flex-1">
                <Input
                  value={bankKeywordInput}
                  onChange={(e) => setBankKeywordInput(e.target.value)}
                  placeholder="Tìm theo tên cơ sở, email hoặc tên ngân hàng..."
                  leftIcon={<Search className="w-4 h-4" />}
                />
              </div>
              <div className="flex items-center gap-2">
                <Button type="submit" variant="primary" size="md">
                  Tìm kiếm
                </Button>
                {(bankKeyword || bankStatus !== 'ALL') && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => {
                      setBankStatus('ALL')
                      setBankKeywordInput('')
                      setBankKeyword('')
                      setBankPage(0)
                    }}
                  >
                    Đặt lại
                  </Button>
                )}
              </div>
            </form>
          </div>

          <div className="nestify-section-enter" style={{ animationDelay: '50ms' }}>
            <DataTable
              columns={bankColumns}
              data={bankData.items}
              rowKey="providerId"
              isLoading={bankLoading}
              error={bankError}
              onRetry={() => setReloadTick((t) => t + 1)}
              emptyTitle="Không tìm thấy hồ sơ ngân hàng phù hợp"
              emptyDescription="Danh sách tài khoản ngân hàng nhận tiền của các Nhà cung cấp sẽ hiển thị tại đây."
              pagination={
                bankData.totalElements > 0
                  ? {
                      page: bankData.page,
                      size: bankData.size,
                      totalElements: bankData.totalElements,
                      totalPages: Math.max(1, bankData.totalPages),
                    }
                  : null
              }
              onPageChange={(nextPage) => setBankPage(nextPage)}
            />
          </div>
        </>
      )}

      {selectedProviderId != null && (
        <ProviderBankVerificationModal
          key={selectedProviderId}
          providerId={selectedProviderId}
          onClose={() => setSelectedProviderId(null)}
          onUpdated={() => {
            setReloadTick((t) => t + 1)
            notifyNavBadgesRefresh()
          }}
        />
      )}
    </div>
  )
}

export default AdminPayoutsPage
