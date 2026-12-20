import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  AlertTriangle,
  Landmark,
  History,
  Calendar,
  SlidersHorizontal,
  TrendingUp,
  TrendingDown,
  Minus,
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
import { BANK_VERIFICATION_CONFIG } from '../../constants/status'
import { ProviderPageHeading } from '../../features/provider/components/ProviderPageHeading'
import { ProviderPagination } from '../../features/provider/components/ProviderPagination'
import { PayoutHistoryDrawer } from '../../features/provider/earnings/PayoutHistoryDrawer'
import { formatVndShort as formatVnd } from '../../features/provider/utils/availabilityTimeline'
import '../../features/provider/earnings/earnings.css'
import { DataTable } from '../../components/ui/DataTable'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { DateInputVi } from '../../components/ui/DateInputVi'
import { FormField } from '../../components/ui/FormField'
import { formatDateTimeVi } from '../../lib/date'
import {
  EARNINGS_PERIOD_KEYS,
  EARNINGS_PERIOD_PRESETS,
  computePeriodDelta,
  formatIsoToViDate,
  resolveCustomPeriod,
  resolvePresetPeriod,
} from '../../features/provider/utils/earningsPeriod'

const PAGE_SIZE = 15

const formatSignedVnd = (amount) => {
  const num = Number(amount || 0)
  if (num > 0) return `+${formatVnd(num)}`
  if (num < 0) return `-${formatVnd(Math.abs(num))}`
  return formatVnd(0)
}

const PeriodDeltaBadge = ({ delta, shortRef }) => {
  if (!delta) return null

  const pillClass =
    delta.direction === 'up'
      ? 'bg-[#e8f6ec] text-[#15803d]'
      : delta.direction === 'down'
      ? 'bg-[#fdece8] text-[#c83214]'
      : 'bg-neutral-100 text-neutral-600'

  const Icon =
    delta.direction === 'up'
      ? TrendingUp
      : delta.direction === 'down'
      ? TrendingDown
      : Minus

  return (
    <div className="pinc-delta space-y-1 pt-0.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${pillClass}`}
        >
          <Icon className="w-3.5 h-3.5 shrink-0 stroke-[2.25]" />
          <span>{delta.badgeText}</span>
        </span>
        {shortRef && (
          <span className="pinc-reference text-[11px] text-neutral-500">{shortRef}</span>
        )}
      </div>

      <p className="text-[11px] text-[#617591] tabular-nums">
        Kỳ trước: {formatVnd(delta.previousVnd)}
        {delta.diffVnd !== 0 && (
          <span
            className={`ml-1 font-medium ${
              delta.diffVnd > 0 ? 'text-emerald-600' : 'text-rose-600'
            }`}
          >
            ({formatSignedVnd(delta.diffVnd)})
          </span>
        )}
      </p>
    </div>
  )
}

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
      className="space-y-3"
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
  const [now, setNow] = useState(() => new Date())
  const [historyOpen, setHistoryOpen] = useState(false)
  const [activePeriod, setActivePeriod] = useState(() =>
    resolvePresetPeriod(EARNINGS_PERIOD_KEYS.THIS_MONTH)
  )
  const [fromInput, setFromInput] = useState(() => activePeriod.from)
  const [toInput, setToInput] = useState(() => activePeriod.to)
  const [showCustomRange, setShowCustomRange] = useState(false)
  const [currentPage, setCurrentPage] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)

  const [bankAccount, setBankAccount] = useState(null)
  const [bankLoading, setBankLoading] = useState(true)
  const [isEditingBank, setIsEditingBank] = useState(false)

  const [summary, setSummary] = useState(null)
  const [previousSummary, setPreviousSummary] = useState(null)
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
    setBookingsLoading(true)
    if (historyOpen) setPayoutLoading(true)
    setSummaryError('')
    setBookingsError('')
    setPayoutError('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])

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

  const comparisonFrom = activePeriod.comparison?.from || ''
  const comparisonTo = activePeriod.comparison?.to || ''

  useEffect(() => {
    const controller = new AbortController()
    let isMounted = true

    const fetchSummary = async () => {
      setSummaryLoading(true)
      try {
        const currentPromise = getProviderEarningsSummary(
          {
            from: activePeriod.from || undefined,
            to: activePeriod.to || undefined,
          },
          { signal: controller.signal }
        )

        const previousPromise =
          comparisonFrom && comparisonTo
            ? getProviderEarningsSummary(
                {
                  from: comparisonFrom,
                  to: comparisonTo,
                },
                { signal: controller.signal }
              ).catch(() => null)
            : Promise.resolve(null)

        const [currentData, prevData] = await Promise.all([
          currentPromise,
          previousPromise,
        ])
        if (!isMounted || controller.signal.aborted) return
        setSummary(currentData)
        setPreviousSummary(prevData)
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
  }, [activePeriod.from, activePeriod.to, comparisonFrom, comparisonTo, reloadTick])

  useEffect(() => {
    const controller = new AbortController()
    let isMounted = true

    const fetchBookings = async () => {
      setBookingsLoading(true)
      try {
        const data = await getProviderEarningsBookings(
          {
            from: activePeriod.from || undefined,
            to: activePeriod.to || undefined,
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
  }, [activePeriod.from, activePeriod.to, currentPage, reloadTick])

  useEffect(() => {
    if (!historyOpen) return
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
  }, [historyOpen, payoutStatus, payoutPage, reloadTick])

  const handleSelectPreset = (presetKey) => {
    const nextPeriod = resolvePresetPeriod(presetKey)
    setActivePeriod(nextPeriod)
    setFromInput(nextPeriod.from)
    setToInput(nextPeriod.to)
    setShowCustomRange(false)
    setCurrentPage(0)
  }

  const handleApplyFilter = (e) => {
    e.preventDefault()
    if (fromInput && toInput && fromInput > toInput) {
      toast.error('Ngày bắt đầu không được lớn hơn ngày kết thúc.')
      return
    }
    const nextPeriod = resolveCustomPeriod(fromInput, toInput)
    setCurrentPage(0)
    setActivePeriod(nextPeriod)
    setShowCustomRange(false)
  }

  const handleResetToThisMonth = () => {
    handleSelectPreset(EARNINGS_PERIOD_KEYS.THIS_MONTH)
  }

  const bookingColumns = [
    {
      key: 'booking',
      title: 'Đơn dịch vụ',
      render: (row) => (
        <div className="min-w-0">
          <p className="font-semibold text-ink tabular-nums">
            {row.bookingCode}
          </p>
          <p title={row.serviceTitle} className="text-xs text-neutral-500 mt-0.5 line-clamp-1">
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
          <span className="pinc-mobile-label">Khách thanh toán</span>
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
          <span className="pinc-mobile-label">Được hưởng</span>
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

  const hasBankAccount =
    bankAccount &&
    bankAccount.bankVerificationStatus !== 'NOT_PROVIDED' &&
    bankAccount.bankCode

  const hasComparison = Boolean(activePeriod.comparison && previousSummary)
  const dueDelta = hasComparison
    ? computePeriodDelta(summary?.dueVnd, previousSummary?.dueVnd)
    : null
  const paidDelta = hasComparison
    ? computePeriodDelta(summary?.paidVnd, previousSummary?.paidVnd)
    : null
  const inTransitDelta = hasComparison
    ? computePeriodDelta(summary?.inTransitVnd, previousSummary?.inTransitVnd)
    : null
  const expectedDelta = hasComparison
    ? computePeriodDelta(summary?.expectedVnd, previousSummary?.expectedVnd)
    : null

  return (
    <main className="np-main pinc-page">
      <ProviderPageHeading title="Thu nhập" now={now}>
        <section className="pinc-bank-row" aria-label="Tài khoản nhận tiền">
          <div className="pinc-bank-icon flex size-9 items-center justify-center shrink-0">
            <Landmark size={17} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center flex-wrap gap-x-3 gap-y-1">
              <h2 className="font-semibold text-ink">Tài khoản nhận tiền</h2>
              {!bankLoading && bankAccount && (
                <StatusBadge status={bankAccount.bankVerificationStatus} configMap={BANK_VERIFICATION_CONFIG} />
              )}
            </div>
            {bankLoading ? (
              <div className="mt-1 h-4 w-48 max-w-full bg-[#eaf2fe] rounded-md animate-pulse" />
            ) : hasBankAccount ? (
              <p className="mt-0.5 text-[13px] text-[#425977]">
                <strong>{bankAccount.bankCode}</strong> · {bankAccount.maskedAccountNumber} ·{' '}
                <span className="uppercase">{bankAccount.accountHolderName}</span>
              </p>
            ) : (
              <p className="mt-1 text-xs text-neutral-600">
                Cần xác minh tài khoản trước khi nhận tiền.
              </p>
            )}
          </div>
          {!bankLoading && !isEditingBank && (
            <Button variant={hasBankAccount ? 'secondary' : 'primary'} size="sm"
              className="shrink-0" onClick={() => setIsEditingBank(true)}>
              {hasBankAccount ? 'Đổi tài khoản' : 'Khai báo tài khoản'}
            </Button>
          )}
        </section>
        <button type="button" className="pinc-history-button" aria-label="Lịch sử nhận tiền"
          aria-haspopup="dialog" onClick={() => { setPayoutLoading(true); setHistoryOpen(true) }}>
          <History size={17} />
          <span>Lịch sử<span className="hidden sm:inline"> nhận tiền</span></span>
        </button>
      </ProviderPageHeading>

      {isEditingBank && (
        <section className="np-box pinc-bank" aria-label="Cập nhật tài khoản nhận tiền">
          <ProviderBankAccountForm
            key={bankAccount?.updatedAt || 'new'}
            initialBank={bankAccount}
            onCancel={() => setIsEditingBank(false)}
            onSaved={(saved) => {
              setBankAccount(saved)
              setIsEditingBank(false)
            }}
          />
        </section>
      )}

      <section className="np-box pinc-overview" aria-label="Thu nhập theo kỳ">
        <form onSubmit={handleApplyFilter}>
          <div className="pinc-tabs" role="group" aria-label="Kỳ thu nhập">
            {EARNINGS_PERIOD_PRESETS.map(preset => (
              <button type="button" key={preset.key} aria-pressed={activePeriod.presetKey === preset.key}
                onClick={() => handleSelectPreset(preset.key)}>
                {preset.label}
              </button>
            ))}
            <button type="button" className="pinc-custom" aria-expanded={showCustomRange}
              aria-pressed={activePeriod.presetKey === EARNINGS_PERIOD_KEYS.CUSTOM}
              onClick={() => setShowCustomRange(prev => !prev)}>
              <SlidersHorizontal size={15} /> Lọc theo thời gian
            </button>
          </div>

          {showCustomRange && (
            <div className="pinc-dates">
              <div className="min-w-0">
                <label
                  htmlFor="earnings-from"
                  className="block text-[11px] font-semibold text-neutral-600 mb-1"
                >
                  Từ ngày
                </label>
                <DateInputVi
                  id="earnings-from"
                  size="sm"
                  max={toInput || undefined}
                  value={fromInput}
                  onChange={(nextIso) => setFromInput(nextIso)}
                  placeholder="dd/mm/yyyy"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="earnings-to"
                  className="block text-[11px] font-semibold text-neutral-600 mb-1"
                >
                  Đến ngày
                </label>
                <DateInputVi
                  id="earnings-to"
                  size="sm"
                  popoverAlign="right"
                  min={fromInput || undefined}
                  value={toInput}
                  onChange={(nextIso) => setToInput(nextIso)}
                  placeholder="dd/mm/yyyy"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" variant="primary" size="sm">
                  Áp dụng
                </Button>
                {activePeriod.presetKey !== EARNINGS_PERIOD_KEYS.THIS_MONTH && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleResetToThisMonth}
                  >
                    Về tháng này
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowCustomRange(false)}
                >
                  Đóng
                </Button>
              </div>
            </div>
          )}
        </form>

        {summaryError ? (
          <div role="alert" className="np-empty">
            <AlertCircle className="text-red-500" />
            {summaryError}
            <button className="np-link" onClick={triggerReload}>Thử lại</button>
          </div>
        ) : summaryLoading || !summary ? (
          <div className="pinc-loading animate-pulse" role="status" aria-label="Đang tải tổng quan thu nhập" />
        ) : (
          <>
            <div className="pinc-total">
              <div>
                <h2 className="text-xs font-semibold text-neutral-600">Tổng thu nhập đã chốt đối soát</h2>
                <strong className="font-display text-2xl font-bold text-ink">{formatVnd(summary.dueVnd)}</strong>
              </div>
              <div className="pinc-period">
                <p className="flex items-center gap-1.5">
                  <Calendar size={14} />
                  <strong>{activePeriod.currentLabel}</strong>
                  {activePeriod.comparison && <span>so với {activePeriod.comparison.periodLabel}</span>}
                </p>
                {activePeriod.from && activePeriod.to && activePeriod.presetKey !== EARNINGS_PERIOD_KEYS.CUSTOM && (
                  <p>{formatIsoToViDate(activePeriod.from)} – {formatIsoToViDate(activePeriod.to)}</p>
                )}
              </div>
              {hasComparison && <PeriodDeltaBadge delta={dueDelta} shortRef={activePeriod.comparison.shortRef} />}
            </div>

            <div className="pinc-metrics">
              {[
                {
                  label: 'Đã thực nhận',
                  value: formatVnd(summary.paidVnd),
                  tone: summary.paidVnd > 0 ? 'text-primary-700' : 'text-ink',
                  delta: paidDelta,
                  shortRef: activePeriod.comparison?.shortRef,
                },
                {
                  label: 'Đang chuyển khoản',
                  value: formatVnd(summary.inTransitVnd),
                  tone: 'text-ink',
                  delta: inTransitDelta,
                  shortRef: activePeriod.comparison?.shortRef,
                },
                {
                  label: 'Còn chờ nhận',
                  value: formatVnd(summary.outstandingVnd),
                  tone:
                    summary.outstandingVnd < 0 ? 'text-red-600' : 'text-ink',
                  delta: null,
                  staticNote: 'Tính lũy kế toàn thời gian',
                },
                {
                  label: 'Thu nhập dự kiến',
                  value: formatVnd(summary.expectedVnd),
                  tone: 'text-ink',
                  delta: expectedDelta,
                  shortRef: activePeriod.comparison?.shortRef,
                },
              ].map((card) => (
                <div key={card.label} className="pinc-metric">
                  <p className="text-xs font-medium text-neutral-500">
                    {card.label}
                  </p>
                  <p
                    className={`font-display text-[21px] font-bold tabular-nums ${card.tone}`}
                  >
                    {card.value}
                  </p>

                  {card.delta ? (
                    <PeriodDeltaBadge
                      delta={card.delta}
                      shortRef={card.shortRef}
                    />
                  ) : card.staticNote ? (
                    <p className="text-[11px] text-[#617591] pt-0.5">
                      {card.staticNote}
                    </p>
                  ) : (
                    <p className="text-[11px] text-[#617591] pt-0.5">
                      {activePeriod.presetKey === EARNINGS_PERIOD_KEYS.ALL_TIME
                        ? 'Tổng hợp toàn thời gian' : 'Chưa có dữ liệu so sánh'}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="np-box pinc-orders" aria-label="Đơn đã chốt">
        <header className="pinc-orders-header">
          <h2 className="font-semibold text-ink">Đơn đã chốt</h2>
          {!summaryLoading && !summaryError && summary?.onHoldCount > 0 && (
            <div className="pinc-hold">
              <AlertTriangle size={15} />
              <span>{summary.onHoldCount} đơn tạm giữ đối soát để xử lý khiếu nại</span>
              <Link to="/provider/bookings" className="font-semibold hover:underline">Xem đơn đặt lịch</Link>
            </div>
          )}
        </header>
        <DataTable
          className="pinc-table"
          columns={bookingColumns}
          data={bookingsPage.items}
          rowKey="bookingId"
          isLoading={bookingsLoading}
          error={bookingsError}
          onRetry={triggerReload}
          emptyTitle="Chưa có đơn hàng nào đã chốt đối soát"
        />
        {!bookingsLoading && !bookingsError && bookingsPage.totalPages > 1 && (
          <ProviderPagination data={bookingsPage} unit="đơn" label="Phân trang đơn đã chốt"
            onPageChange={setCurrentPage} />
        )}
      </section>

      {historyOpen && (
        <PayoutHistoryDrawer
          data={payoutData}
          loading={payoutLoading}
          error={payoutError}
          status={payoutStatus}
          onFilter={status => { setPayoutStatus(status); setPayoutPage(0) }}
          onPageChange={setPayoutPage}
          onRetry={triggerReload}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </main>
  )
}

export default ProviderEarningsPage
