import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  AlertTriangle,
  Landmark,
  ExternalLink,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getProviderEarningsSummary,
  getProviderEarningsBookings,
} from '../../features/provider/earningsApi'
import {
  getProviderBankAccount,
  upsertProviderBankAccount,
  getProviderPayouts,
  providerBankAccountSchema,
} from '../../features/provider/payoutAndBankApi'
import {
  BANK_VERIFICATION_CONFIG,
  PAYOUT_STATUS_CONFIG,
} from '../../constants/status'
import { DataTable } from '../../components/ui/DataTable'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { DateInputVi } from '../../components/ui/DateInputVi'
import { FormField } from '../../components/ui/FormField'
import { formatDateTimeVi } from '../../lib/date'

const PAGE_SIZE = 15

const PAYOUT_FILTER_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'PENDING', label: 'Chờ chuyển khoản' },
  { key: 'SUCCEEDED', label: 'Đã chuyển tiền' },
  { key: 'FAILED', label: 'Chuyển thất bại' },
]

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

const ProviderBankAccountForm = ({ initialBank, onCancel, onSaved }) => {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(providerBankAccountSchema),
    defaultValues: {
      bankCode: initialBank?.bankCode || '',
      accountNumber: '',
      accountHolderName: initialBank?.accountHolderName || '',
    },
  })

  const onSubmit = async (values) => {
    try {
      const res = await upsertProviderBankAccount(values)
      toast.success(res.message)
      onSaved(res.data)
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể cập nhật tài khoản ngân hàng lúc này.'
      )
    }
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="pt-4 mt-4 border-t border-[#e1ebf7] space-y-4"
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <FormField
          label="Ngân hàng"
          htmlFor="provider-bank-code"
          required
          error={errors.bankCode?.message}
        >
          <Input
            id="provider-bank-code"
            placeholder="Ví dụ: VCB, Techcombank..."
            error={Boolean(errors.bankCode)}
            {...register('bankCode')}
          />
        </FormField>

        <FormField
          label="Số tài khoản"
          htmlFor="provider-bank-number"
          required
          error={errors.accountNumber?.message}
        >
          <Input
            id="provider-bank-number"
            placeholder="Nhập số tài khoản nhận tiền"
            error={Boolean(errors.accountNumber)}
            {...register('accountNumber')}
          />
        </FormField>

        <FormField
          label="Tên chủ tài khoản"
          htmlFor="provider-bank-holder"
          required
          error={errors.accountHolderName?.message}
        >
          <Input
            id="provider-bank-holder"
            placeholder="Ví dụ: NGUYEN VAN AN"
            error={Boolean(errors.accountHolderName)}
            {...register('accountHolderName')}
          />
        </FormField>
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-xs text-neutral-500">
          Sau khi thay đổi thông tin ngân hàng, quản trị viên sẽ xác minh lại trước khi chuyển khoản.
        </p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Hủy
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            isLoading={isSubmitting}
          >
            Lưu tài khoản
          </Button>
        </div>
      </div>
    </form>
  )
}

export const ProviderEarningsPage = () => {
  const [activeTab, setActiveTab] = useState('bookings')
  const [fromInput, setFromInput] = useState('')
  const [toInput, setToInput] = useState('')
  const [appliedRange, setAppliedRange] = useState({ from: '', to: '' })
  const [currentPage, setCurrentPage] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)

  const [bankAccount, setBankAccount] = useState(null)
  const [bankLoading, setBankLoading] = useState(true)
  const [isEditingBank, setIsEditingBank] = useState(false)

  const [summary, setSummary] = useState(null)
  const [summaryLoading, setSummaryLoading] = useState(true)
  const [summaryError, setSummaryError] = useState('')

  const [bookingsPage, setBookingsPage] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  })
  const [bookingsLoading, setBookingsLoading] = useState(true)
  const [bookingsError, setBookingsError] = useState('')

  const [payoutStatus, setPayoutStatus] = useState('ALL')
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

  const triggerReload = () => {
    setSummaryLoading(true)
    setBankLoading(true)
    if (activeTab === 'bookings') setBookingsLoading(true)
    if (activeTab === 'payouts') setPayoutLoading(true)
    setSummaryError('')
    setBookingsError('')
    setPayoutError('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    const controller = new AbortController()
    let isMounted = true

    const fetchBank = async () => {
      try {
        const data = await getProviderBankAccount({
          signal: controller.signal,
        })
        if (!isMounted || controller.signal.aborted) return
        setBankAccount(data)
      } catch (error) {
        if (!isMounted || controller.signal.aborted || error?.code === 'ERR_CANCELED') {
          return
        }
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setBankLoading(false)
        }
      }
    }

    fetchBank()
    return () => {
      isMounted = false
      controller.abort()
    }
  }, [reloadTick])

  useEffect(() => {
    const controller = new AbortController()
    let isMounted = true

    const fetchSummary = async () => {
      setSummaryLoading(true)
      try {
        const data = await getProviderEarningsSummary(
          {
            from: appliedRange.from || undefined,
            to: appliedRange.to || undefined,
          },
          { signal: controller.signal }
        )
        if (!isMounted || controller.signal.aborted) return
        setSummary(data)
        setSummaryError('')
      } catch (error) {
        if (!isMounted || controller.signal.aborted || error?.code === 'ERR_CANCELED') {
          return
        }
        setSummaryError(
          error?.response?.data?.message ||
            'Không thể tải tổng quan thu nhập lúc này.'
        )
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setSummaryLoading(false)
        }
      }
    }

    fetchSummary()
    return () => {
      isMounted = false
      controller.abort()
    }
  }, [appliedRange.from, appliedRange.to, reloadTick])

  useEffect(() => {
    if (activeTab !== 'bookings') return
    const controller = new AbortController()
    let isMounted = true

    const fetchBookings = async () => {
      setBookingsLoading(true)
      try {
        const data = await getProviderEarningsBookings(
          {
            from: appliedRange.from || undefined,
            to: appliedRange.to || undefined,
            page: currentPage,
            size: PAGE_SIZE,
          },
          { signal: controller.signal }
        )
        if (!isMounted || controller.signal.aborted) return
        setBookingsPage(data)
        setBookingsError('')
      } catch (error) {
        if (!isMounted || controller.signal.aborted || error?.code === 'ERR_CANCELED') {
          return
        }
        setBookingsError(
          error?.response?.data?.message ||
            'Không thể tải danh sách đơn đã chốt đối soát.'
        )
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setBookingsLoading(false)
        }
      }
    }

    fetchBookings()
    return () => {
      isMounted = false
      controller.abort()
    }
  }, [activeTab, appliedRange.from, appliedRange.to, currentPage, reloadTick])

  useEffect(() => {
    if (activeTab !== 'payouts') return
    const controller = new AbortController()
    let isMounted = true

    const fetchPayoutHistory = async () => {
      setPayoutLoading(true)
      try {
        const data = await getProviderPayouts(
          {
            status: payoutStatus,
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
            'Không thể tải lịch sử nhận tiền lúc này.'
        )
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setPayoutLoading(false)
        }
      }
    }

    fetchPayoutHistory()
    return () => {
      isMounted = false
      controller.abort()
    }
  }, [activeTab, payoutStatus, payoutPage, reloadTick])

  const handleApplyFilter = (e) => {
    e.preventDefault()
    if (fromInput && toInput && fromInput > toInput) {
      toast.error('Ngày bắt đầu không được lớn hơn ngày kết thúc.')
      return
    }
    setCurrentPage(0)
    setAppliedRange({ from: fromInput, to: toInput })
  }

  const handleResetFilter = () => {
    setFromInput('')
    setToInput('')
    setCurrentPage(0)
    setAppliedRange({ from: '', to: '' })
  }

  const bookingColumns = [
    {
      key: 'booking',
      title: 'Đơn dịch vụ',
      render: (row) => (
        <div className="min-w-[180px]">
          <p className="font-semibold text-ink tabular-nums">
            {row.bookingCode}
          </p>
          <p className="text-xs text-neutral-500 mt-0.5 line-clamp-1">
            {row.serviceTitle || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'settledAt',
      title: 'Ngày chốt',
      render: (row) => (
        <span className="text-xs text-neutral-600 tabular-nums whitespace-nowrap">
          {formatDateTimeVi(row.settledAt)}
        </span>
      ),
    },
    {
      key: 'grossCollectedVnd',
      title: 'Khách thanh toán',
      align: 'right',
      render: (row) => (
        <span className="tabular-nums whitespace-nowrap text-neutral-600">
          {formatVnd(row.grossCollectedVnd)}
        </span>
      ),
    },
    {
      key: 'providerDueVnd',
      title: 'Thu nhập được hưởng',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-ink tabular-nums whitespace-nowrap">
          {formatVnd(row.providerDueVnd)}
        </span>
      ),
    },
    {
      key: 'receiveState',
      title: 'Tình trạng nhận tiền',
      align: 'right',
      render: (row) => {
        if (row.inTransitVnd > 0) {
          return (
            <span className="text-xs font-semibold text-amber-700 tabular-nums whitespace-nowrap">
              Đang chuyển {formatVnd(row.inTransitVnd)}
            </span>
          )
        }
        if (row.outstandingVnd <= 0 && row.paidVnd > 0) {
          return (
            <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
              Đã nhận đủ
            </span>
          )
        }
        if (row.outstandingVnd > 0) {
          return (
            <span className="text-xs font-semibold text-primary-600 tabular-nums whitespace-nowrap">
              Chờ nhận {formatVnd(row.outstandingVnd)}
            </span>
          )
        }
        return <span className="text-xs text-neutral-500">Không phát sinh</span>
      },
    },
  ]

  const payoutColumns = [
    {
      key: 'booking',
      title: 'Đơn dịch vụ',
      render: (row) => (
        <div className="min-w-[170px]">
          <p className="font-semibold text-ink tabular-nums">
            {row.bookingCode}
          </p>
          <p className="text-xs text-neutral-500 mt-0.5 line-clamp-1">
            {row.serviceTitle || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'bank',
      title: 'Tài khoản nhận',
      render: (row) => (
        <div className="min-w-[150px] text-xs">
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
          {formatVnd(row.settledAmountVnd ?? row.amountVnd)}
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
      key: 'timeAndReceipt',
      title: 'Thời gian & Chứng từ',
      align: 'right',
      render: (row) => (
        <div className="text-xs space-y-0.5 whitespace-nowrap">
          <p className="text-neutral-600 tabular-nums">
            {formatDateTimeVi(row.settledAt || row.requestedAt)}
          </p>
          {row.receiptUrl ? (
            <a
              href={row.receiptUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-primary-600 hover:underline"
            >
              Xem biên lai
              <ExternalLink className="w-3 h-3" />
            </a>
          ) : row.externalTransferReference ? (
            <p className="font-mono text-neutral-500">
              Mã GD: {row.externalTransferReference}
            </p>
          ) : null}
        </div>
      ),
    },
  ]

  const isPeriodFiltered = Boolean(appliedRange.from || appliedRange.to)
  const hasBankAccount =
    bankAccount &&
    bankAccount.bankVerificationStatus !== 'NOT_PROVIDED' &&
    bankAccount.bankCode

  return (
    <div className="max-w-7xl mx-auto space-y-6 font-sans">
      <div className="nestify-section-enter">
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
          Thu nhập & Chi trả
        </h1>
        <p className="text-sm text-neutral-500 mt-1">
          Theo dõi thu nhập từng đơn đã chốt đối soát, tài khoản nhận tiền và lịch sử chuyển khoản.
        </p>
      </div>

      {/* Tài khoản ngân hàng nhận tiền */}
      <section
        className={`nestify-section-enter p-5 sm:p-6 ${
          !bankLoading && !hasBankAccount ? 'nestify-note' : 'nestify-card'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="nestify-icon-tile w-10 h-10 flex items-center justify-center shrink-0 mt-0.5">
              <Landmark className="w-4 h-4" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-sm font-bold text-ink">
                  Tài khoản ngân hàng nhận tiền
                </h2>
                {!bankLoading && bankAccount && (
                  <StatusBadge
                    status={bankAccount.bankVerificationStatus}
                    configMap={BANK_VERIFICATION_CONFIG}
                  />
                )}
              </div>

              {bankLoading ? (
                <div className="h-4 w-56 bg-[#eaf2fe] rounded-md animate-pulse" />
              ) : hasBankAccount ? (
                <p className="text-sm text-neutral-700">
                  <strong className="text-ink">{bankAccount.bankCode}</strong> ·{' '}
                  <span className="font-mono tabular-nums">
                    {bankAccount.maskedAccountNumber}
                  </span>{' '}
                  ·{' '}
                  <span className="uppercase">
                    {bankAccount.accountHolderName}
                  </span>
                </p>
              ) : (
                <p className="text-xs text-neutral-600 leading-relaxed">
                  Khai báo tài khoản ngân hàng để nền tảng xác minh và chuyển khoản chi trả cho các đơn hoàn thành.
                </p>
              )}
            </div>
          </div>

          {!isEditingBank && (
            <Button
              type="button"
              variant={hasBankAccount ? 'secondary' : 'primary'}
              size="sm"
              className="shrink-0"
              onClick={() => setIsEditingBank(true)}
            >
              {hasBankAccount ? 'Đổi tài khoản' : 'Khai báo tài khoản'}
            </Button>
          )}
        </div>

        {isEditingBank && (
          <ProviderBankAccountForm
            key={bankAccount?.updatedAt || 'new'}
            initialBank={bankAccount}
            onCancel={() => setIsEditingBank(false)}
            onSaved={(saved) => {
              setBankAccount(saved)
              setIsEditingBank(false)
            }}
          />
        )}
      </section>

      {/* Bộ lọc theo kỳ — chuẩn dd/MM/yyyy */}
      <form
        onSubmit={handleApplyFilter}
        className="nestify-card nestify-section-enter p-5 flex flex-col md:flex-row md:items-end gap-3.5"
      >
        <div className="flex-1 min-w-[180px]">
          <label
            htmlFor="earnings-from"
            className="block text-xs font-semibold text-neutral-600 mb-1.5"
          >
            Từ ngày
          </label>
          <DateInputVi
            id="earnings-from"
            max={toInput || undefined}
            value={fromInput}
            onChange={(nextIso) => setFromInput(nextIso)}
            placeholder="dd/mm/yyyy"
          />
        </div>

        <div className="flex-1 min-w-[180px]">
          <label
            htmlFor="earnings-to"
            className="block text-xs font-semibold text-neutral-600 mb-1.5"
          >
            Đến ngày
          </label>
          <DateInputVi
            id="earnings-to"
            min={fromInput || undefined}
            value={toInput}
            onChange={(nextIso) => setToInput(nextIso)}
            placeholder="dd/mm/yyyy"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button type="submit" variant="primary" size="md">
            Lọc theo kỳ
          </Button>
          {isPeriodFiltered && (
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={handleResetFilter}
            >
              Toàn thời gian
            </Button>
          )}
        </div>
      </form>

      {/* Tổng quan thu nhập — thanh 4 cột đồng nhất, không màu mè */}
      {summaryError ? (
        <div className="nestify-card p-8 text-center space-y-3">
          <AlertCircle className="w-7 h-7 text-red-500 mx-auto" />
          <p className="text-sm text-neutral-700">{summaryError}</p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={triggerReload}
          >
            Thử lại
          </Button>
        </div>
      ) : summaryLoading || !summary ? (
        <div className="nestify-card h-28 animate-pulse" />
      ) : (
        <>
          {summary.onHoldCount > 0 && (
            <div className="rounded-2xl bg-amber-50/90 border border-amber-200/80 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm text-amber-900">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  Hiện có{' '}
                  <strong className="tabular-nums">{summary.onHoldCount}</strong>{' '}
                  đơn hàng đang tạm giữ đối soát để xử lý khiếu nại.
                </span>
              </div>
              <Link
                to="/provider/bookings"
                className="text-xs font-semibold text-amber-800 hover:underline shrink-0"
              >
                Xem đơn đặt lịch
              </Link>
            </div>
          )}

          <section className="nestify-card nestify-section-enter overflow-hidden">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#edf3fc]">
              {[
                {
                  label: 'Đã thực nhận',
                  value: formatVnd(summary.paidVnd),
                  tone: summary.paidVnd > 0 ? 'text-primary-700' : 'text-ink',
                },
                {
                  label: 'Đang chuyển khoản',
                  value: formatVnd(summary.inTransitVnd),
                  tone: 'text-ink',
                },
                {
                  label: 'Còn chờ nhận',
                  value: formatVnd(summary.outstandingVnd),
                  tone:
                    summary.outstandingVnd < 0 ? 'text-red-600' : 'text-ink',
                },
                {
                  label: 'Thu nhập dự kiến',
                  value: formatVnd(summary.expectedVnd),
                  tone: 'text-ink',
                },
              ].map((card) => (
                <div key={card.label} className="p-5 sm:p-6 space-y-1.5">
                  <p className="text-xs font-medium text-neutral-500">
                    {card.label}
                  </p>
                  <p
                    className={`font-display text-2xl font-bold tabular-nums ${card.tone}`}
                  >
                    {card.value}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {/* Tabs Đơn đã chốt & Lịch sử nhận tiền */}
      <section className="space-y-4 nestify-section-enter" style={{ animationDelay: '60ms' }}>
        <div className="flex items-center gap-1 border-b border-[#e1ebf7]">
          <button
            type="button"
            onClick={() => setActiveTab('bookings')}
            className={`px-4 py-2.5 text-sm border-b-2 transition-colors cursor-pointer ${
              activeTab === 'bookings'
                ? 'border-primary-600 text-primary-700 font-bold'
                : 'border-transparent text-neutral-600 font-medium hover:text-ink'
            }`}
          >
            Đơn đã chốt
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('payouts')}
            className={`px-4 py-2.5 text-sm border-b-2 transition-colors cursor-pointer ${
              activeTab === 'payouts'
                ? 'border-primary-600 text-primary-700 font-bold'
                : 'border-transparent text-neutral-600 font-medium hover:text-ink'
            }`}
          >
            Lịch sử nhận tiền
          </button>
        </div>

        {activeTab === 'bookings' ? (
          <DataTable
            columns={bookingColumns}
            data={bookingsPage.items}
            rowKey="bookingId"
            isLoading={bookingsLoading}
            error={bookingsError}
            onRetry={triggerReload}
            emptyTitle="Chưa có đơn hàng nào đã chốt đối soát"
            emptyDescription="Thu nhập của các đơn hoàn thành sau khi được chốt đối soát sẽ hiển thị tại đây."
            pagination={
              bookingsPage.totalElements > 0
                ? {
                    page: bookingsPage.page,
                    size: bookingsPage.size,
                    totalElements: bookingsPage.totalElements,
                    totalPages: Math.max(1, bookingsPage.totalPages),
                  }
                : null
            }
            onPageChange={(nextPage) => setCurrentPage(nextPage)}
          />
        ) : (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {PAYOUT_FILTER_TABS.map((tab) => (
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

            <DataTable
              columns={payoutColumns}
              data={payoutData.items}
              rowKey="id"
              isLoading={payoutLoading}
              error={payoutError}
              onRetry={triggerReload}
              emptyTitle="Chưa có giao dịch nhận tiền nào"
              emptyDescription="Các lần nền tảng chuyển khoản chi trả cho bạn sẽ hiển thị tại đây."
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
        )}
      </section>
    </div>
  )
}

export default ProviderEarningsPage
