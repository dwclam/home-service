import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calendar,
  ChevronRight,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { getAdminDashboard } from '../../features/admin/operationsApi'
import {
  BOOKING_STATUS,
  BOOKING_STATUS_CONFIG,
} from '../../constants/status'
import { Button } from '../../components/ui/Button'
import { DateInputVi } from '../../components/ui/DateInputVi'
import { formatDateTimeVi } from '../../lib/date'

const STATUS_ORDER = [
  BOOKING_STATUS.PENDING_PROVIDER,
  BOOKING_STATUS.PENDING_DEPOSIT,
  BOOKING_STATUS.CONFIRMED,
  BOOKING_STATUS.IN_PROGRESS,
  BOOKING_STATUS.COMPLETED,
  BOOKING_STATUS.CANCELLED,
  BOOKING_STATUS.REJECTED,
  BOOKING_STATUS.EXPIRED,
]

const STATUS_VISUAL_META = {
  [BOOKING_STATUS.PENDING_PROVIDER]: {
    dotClass: 'bg-primary-500',
    barClass: 'bg-primary-500',
  },
  [BOOKING_STATUS.PENDING_DEPOSIT]: {
    dotClass: 'bg-primary-500',
    barClass: 'bg-primary-500',
  },
  [BOOKING_STATUS.CONFIRMED]: {
    dotClass: 'bg-primary-500',
    barClass: 'bg-primary-500',
  },
  [BOOKING_STATUS.IN_PROGRESS]: {
    dotClass: 'bg-primary-600',
    barClass: 'bg-primary-600',
  },
  [BOOKING_STATUS.COMPLETED]: {
    dotClass: 'bg-ink',
    barClass: 'bg-ink',
  },
  [BOOKING_STATUS.CANCELLED]: {
    dotClass: 'bg-neutral-400',
    barClass: 'bg-neutral-400',
  },
  [BOOKING_STATUS.REJECTED]: {
    dotClass: 'bg-neutral-400',
    barClass: 'bg-neutral-400',
  },
  [BOOKING_STATUS.EXPIRED]: {
    dotClass: 'bg-neutral-300',
    barClass: 'bg-neutral-300',
  },
}

const PERIOD_PRESETS = [
  { key: 'ALL', label: 'Toàn thời gian' },
  { key: 'TODAY', label: 'Hôm nay' },
  { key: '7D', label: '7 ngày' },
  { key: '30D', label: '30 ngày' },
  { key: 'THIS_MONTH', label: 'Tháng này' },
]

const toLocalIsoDate = (date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const formatIsoToVi = (iso) => {
  if (!iso || typeof iso !== 'string') return ''
  const parts = iso.split('-')
  if (parts.length !== 3) return iso
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

const computePresetRange = (presetKey) => {
  if (presetKey === 'ALL') return { from: '', to: '' }
  const today = new Date()
  const to = toLocalIsoDate(today)

  if (presetKey === 'TODAY') {
    return { from: to, to }
  }
  if (presetKey === '7D') {
    const start = new Date(today)
    start.setDate(start.getDate() - 6)
    return { from: toLocalIsoDate(start), to }
  }
  if (presetKey === '30D') {
    const start = new Date(today)
    start.setDate(start.getDate() - 29)
    return { from: toLocalIsoDate(start), to }
  }
  if (presetKey === 'THIS_MONTH') {
    const start = new Date(today.getFullYear(), today.getMonth(), 1)
    return { from: toLocalIsoDate(start), to }
  }
  return { from: '', to: '' }
}

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

const formatRangeBadge = (from, to) => {
  if (!from && !to) return 'Toàn thời gian'
  if (from && to) {
    return from === to
      ? formatIsoToVi(from)
      : `${formatIsoToVi(from)} – ${formatIsoToVi(to)}`
  }
  if (from) return `Từ ${formatIsoToVi(from)}`
  return `Đến ${formatIsoToVi(to)}`
}

const DashboardSkeleton = () => (
  <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="Đang tải dữ liệu tổng quan">
    <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-neutral-100 flex items-center justify-between">
        <div className="h-4 w-40 rounded bg-neutral-200" />
        <div className="h-3.5 w-24 rounded bg-neutral-100" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-neutral-100">
        {[0, 1, 2].map((idx) => (
          <div key={idx} className="p-5 space-y-2.5">
            <div className="h-3.5 w-28 rounded bg-neutral-100" />
            <div className="h-8 w-44 rounded bg-neutral-200" />
            <div className="h-3 w-36 rounded bg-neutral-100" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-neutral-100 border-t border-neutral-100 bg-neutral-50/70">
        {[0, 1, 2].map((idx) => (
          <div key={idx} className="px-5 py-3.5 space-y-2">
            <div className="h-3 w-32 rounded bg-neutral-200/70" />
            <div className="h-5 w-28 rounded bg-neutral-200" />
          </div>
        ))}
      </div>
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-7 bg-white border border-neutral-200 rounded-xl p-5 space-y-4">
        <div className="h-4 w-48 rounded bg-neutral-200" />
        <div className="h-2.5 w-full rounded-full bg-neutral-100" />
        <div className="space-y-3 pt-2">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <div key={idx} className="flex items-center justify-between py-1">
              <div className="h-3.5 w-32 rounded bg-neutral-100" />
              <div className="h-3.5 w-20 rounded bg-neutral-100" />
            </div>
          ))}
        </div>
      </div>
      <div className="lg:col-span-5 bg-white border border-neutral-200 rounded-xl p-5 space-y-4">
        <div className="h-4 w-44 rounded bg-neutral-200" />
        {[0, 1, 2, 3, 4].map((idx) => (
          <div key={idx} className="flex items-center justify-between py-1.5">
            <div className="h-3.5 w-36 rounded bg-neutral-100" />
            <div className="h-4 w-24 rounded bg-neutral-200" />
          </div>
        ))}
      </div>
    </div>
  </div>
)

export const AdminDashboardPage = () => {
  const [activePreset, setActivePreset] = useState('ALL')
  const [isCustomOpen, setIsCustomOpen] = useState(false)
  const [fromInput, setFromInput] = useState('')
  const [toInput, setToInput] = useState('')
  const [appliedRange, setAppliedRange] = useState({ from: '', to: '' })
  const [reloadTick, setReloadTick] = useState(0)

  const [dashboard, setDashboard] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  const triggerReload = () => {
    setIsLoading(true)
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    let isMounted = true
    const fetchDashboard = async () => {
      try {
        const data = await getAdminDashboard({
          from: appliedRange.from || undefined,
          to: appliedRange.to || undefined,
        })
        if (!isMounted) return
        setDashboard(data)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted) return
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải dữ liệu tổng quan vận hành.'
        )
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    fetchDashboard()
    return () => {
      isMounted = false
    }
  }, [appliedRange.from, appliedRange.to, reloadTick])

  const handleSelectPreset = (presetKey) => {
    const nextRange = computePresetRange(presetKey)
    setActivePreset(presetKey)
    setIsCustomOpen(false)
    setFromInput(nextRange.from)
    setToInput(nextRange.to)
    setIsLoading(true)
    setErrorMessage('')
    setAppliedRange(nextRange)
  }

  const handleToggleCustom = () => {
    setIsCustomOpen((prev) => !prev)
  }

  const handleApplyCustomRange = (event) => {
    event.preventDefault()
    if (fromInput && toInput && fromInput > toInput) {
      toast.error('Ngày bắt đầu không được lớn hơn ngày kết thúc.')
      return
    }
    const isAllTime = !fromInput && !toInput
    setActivePreset(isAllTime ? 'ALL' : 'CUSTOM')
    setIsCustomOpen(false)
    setIsLoading(true)
    setErrorMessage('')
    setAppliedRange({ from: fromInput, to: toInput })
  }

  const handleResetToAllTime = () => {
    handleSelectPreset('ALL')
  }

  const statusMetrics = useMemo(() => {
    const counts = dashboard?.bookingsByStatus || {}
    const rows = STATUS_ORDER.map((status) => ({
      status,
      label: BOOKING_STATUS_CONFIG[status]?.label || status,
      count: Number(counts[status] || 0),
      ...STATUS_VISUAL_META[status],
    }))
    const total = rows.reduce((sum, item) => sum + item.count, 0)
    const activeCount =
      Number(counts[BOOKING_STATUS.PENDING_PROVIDER] || 0) +
      Number(counts[BOOKING_STATUS.PENDING_DEPOSIT] || 0) +
      Number(counts[BOOKING_STATUS.CONFIRMED] || 0) +
      Number(counts[BOOKING_STATUS.IN_PROGRESS] || 0)
    const completedCount = Number(counts[BOOKING_STATUS.COMPLETED] || 0)
    const closedCount =
      Number(counts[BOOKING_STATUS.CANCELLED] || 0) +
      Number(counts[BOOKING_STATUS.REJECTED] || 0) +
      Number(counts[BOOKING_STATUS.EXPIRED] || 0)

    return {
      rows: rows.map((item) => ({
        ...item,
        sharePct: total > 0 ? Math.round((item.count / total) * 100) : 0,
      })),
      total,
      activeCount,
      completedCount,
      closedCount,
    }
  }, [dashboard])

  const collectedVnd = Number(dashboard?.collectedVnd || 0)
  const completedValueVnd = Number(dashboard?.completedValueVnd || 0)
  const refundedVnd = Number(dashboard?.refundedVnd || 0)
  const platformFeeVnd = Number(dashboard?.platformFeeVnd || 0)
  const providerDueVnd = Number(dashboard?.providerDueVnd || 0)
  const providerPaidVnd = Number(dashboard?.providerPaidVnd || 0)

  const customerOwedInTermVnd = Number(dashboard?.customerOwedInTermVnd || 0)
  const customerOwedOverdueVnd = Number(dashboard?.customerOwedOverdueVnd || 0)
  const providerOutstandingVnd = Number(dashboard?.providerOutstandingVnd || 0)
  const providerInTransitVnd = Number(dashboard?.providerInTransitVnd || 0)
  const providerNotYetRequestedVnd = Number(
    dashboard?.providerNotYetRequestedVnd || 0
  )
  const needsReviewCount = Number(dashboard?.needsReviewCount || 0)

  const netCollectedVnd = collectedVnd - refundedVnd
  const payoutProgressPct =
    providerDueVnd > 0
      ? Math.min(100, Math.round((providerPaidVnd / providerDueVnd) * 100))
      : null

  const hasOverdueReceivable = customerOwedOverdueVnd > 0
  const hasNegativeOutstanding = providerOutstandingVnd < 0
  const hasAttentionAlert =
    needsReviewCount > 0 || hasOverdueReceivable || hasNegativeOutstanding

  const activePeriodLabel = formatRangeBadge(appliedRange.from, appliedRange.to)
  const isFiltered = Boolean(appliedRange.from || appliedRange.to)

  return (
    <div className="space-y-6 font-sans">
      {/* Tiêu đề & điều khiển nhanh */}
      <header className="nestify-section-enter flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-ink">
            Tổng quan vận hành
          </h1>
          <p className="text-xs text-neutral-500 tabular-nums">
            {dashboard?.generatedAt
              ? `Cập nhật lúc ${formatDateTimeVi(dashboard.generatedAt)}`
              : 'Dữ liệu tổng hợp giao dịch & đơn đặt lịch toàn sàn'}
            <span className="mx-1.5 text-neutral-300" aria-hidden="true">
              ·
            </span>
            <span>Kỳ lọc: {activePeriodLabel}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/reports"
            className="group inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-[#dce7f5] bg-white text-xs font-semibold text-ink hover:bg-[#f4f8ff] hover:border-primary-300 hover:text-primary-700 transition-all whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 shadow-xs"
          >
            <span>Báo cáo chi tiết</span>
            <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      {/* Thanh chọn kỳ thời gian: chọn nhanh 1 chạm + tùy chọn dd/MM/yyyy */}
      <div className="space-y-2.5 nestify-section-enter">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
          <div
            role="group"
            aria-label="Chọn nhanh kỳ báo cáo"
            className="flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-white/85 border border-[#dce7f5] shadow-xs max-w-full"
          >
            {PERIOD_PRESETS.map((preset) => {
              const isActive = activePreset === preset.key
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => handleSelectPreset(preset.key)}
                  aria-pressed={isActive}
                  className={`h-8 px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 ${
                    isActive
                      ? 'bg-primary-600 text-white shadow-[0_6px_14px_-6px_rgba(17,99,237,0.45)]'
                      : 'text-neutral-600 hover:text-primary-700 hover:bg-[#f4f8ff]'
                  }`}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleCustom}
              aria-expanded={isCustomOpen}
              className={`inline-flex items-center gap-2 h-9 px-3.5 rounded-xl text-xs font-semibold border transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 shadow-xs ${
                activePreset === 'CUSTOM' || isCustomOpen
                  ? 'bg-[#f4f8ff] border-primary-300 text-primary-700'
                  : 'bg-white border-[#dce7f5] text-neutral-700 hover:bg-[#f8fbff] hover:text-ink'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                {activePreset === 'CUSTOM'
                  ? activePeriodLabel
                  : 'Tùy chọn ngày'}
              </span>
            </button>

            {isFiltered && (
              <button
                type="button"
                onClick={handleResetToAllTime}
                className="inline-flex items-center gap-1 h-9 px-2.5 rounded-xl text-xs font-medium text-neutral-600 hover:text-ink hover:bg-white transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Xóa lọc</span>
              </button>
            )}
          </div>
        </div>

        {isCustomOpen && (
          <form
            onSubmit={handleApplyCustomRange}
            className="nestify-card nestify-modal-pop p-4 flex flex-col sm:flex-row sm:items-end gap-3"
          >
            <div className="flex-1 min-w-[160px]">
              <label
                htmlFor="dashboard-from"
                className="block text-xs font-medium text-neutral-600 mb-1"
              >
                Từ ngày
              </label>
              <DateInputVi
                id="dashboard-from"
                size="sm"
                allowClear
                max={toInput || undefined}
                value={fromInput}
                onChange={setFromInput}
                placeholder="dd/mm/yyyy"
              />
            </div>

            <div className="flex-1 min-w-[160px]">
              <label
                htmlFor="dashboard-to"
                className="block text-xs font-medium text-neutral-600 mb-1"
              >
                Đến ngày
              </label>
              <DateInputVi
                id="dashboard-to"
                size="sm"
                allowClear
                min={fromInput || undefined}
                value={toInput}
                onChange={setToInput}
                placeholder="dd/mm/yyyy"
                popoverAlign="right"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button type="submit" variant="primary" size="sm">
                Áp dụng
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setIsCustomOpen(false)}
              >
                Đóng
              </Button>
            </div>
          </form>
        )}
      </div>

      {errorMessage ? (
        <div className="nestify-card p-8 text-center space-y-3">
          <AlertCircle
            className="w-8 h-8 text-red-500 mx-auto"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-ink">
              Không thể tải dữ liệu tổng quan
            </p>
            <p className="text-xs text-neutral-600">{errorMessage}</p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={triggerReload}
          >
            Thử lại
          </Button>
        </div>
      ) : isLoading && !dashboard ? (
        <DashboardSkeleton />
      ) : (
        <div
          className={`space-y-6 transition-opacity duration-150 ${
            isLoading ? 'opacity-60 pointer-events-none' : 'opacity-100'
          }`}
        >
          {/* Dải cảnh báo ngoại lệ */}
          {hasAttentionAlert && (
            <div
              role="status"
              className="nestify-note nestify-section-enter px-5 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-sm text-ink">
                <AlertTriangle
                  className="w-4 h-4 shrink-0 mt-0.5 text-amber-600"
                  aria-hidden="true"
                />
                <p className="font-normal leading-snug">
                  {needsReviewCount > 0 && (
                    <span>
                      Có{' '}
                      <strong className="font-semibold tabular-nums">
                        {needsReviewCount}
                      </strong>{' '}
                      mục cần rà soát đối soát
                      {hasOverdueReceivable || hasNegativeOutstanding
                        ? ' · '
                        : '.'}
                    </span>
                  )}
                  {hasOverdueReceivable && (
                    <span>
                      Khách quá hạn thanh toán{' '}
                      <strong className="font-semibold text-red-600 tabular-nums">
                        {formatVnd(customerOwedOverdueVnd)}
                      </strong>
                      {hasNegativeOutstanding ? ' · ' : '.'}
                    </span>
                  )}
                  {hasNegativeOutstanding && (
                    <span>
                      Nghĩa vụ chi trả nhà cung cấp đang âm{' '}
                      <strong className="font-semibold text-red-600 tabular-nums">
                        {formatVnd(providerOutstandingVnd)}
                      </strong>{' '}
                      (cần kiểm tra chênh lệch).
                    </span>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 shrink-0 text-xs font-semibold">
                <Link
                  to="/admin/payments?needsAttention=true"
                  className="text-primary-700 hover:text-primary-900 underline underline-offset-4 decoration-primary-300 transition-colors"
                >
                  Đối soát giao dịch
                </Link>
                <Link
                  to="/admin/bookings?settlementStatus=ON_HOLD"
                  className="text-primary-700 hover:text-primary-900 underline underline-offset-4 decoration-primary-300 transition-colors"
                >
                  Đơn tạm giữ
                </Link>
                <Link
                  to="/admin/refunds"
                  className="text-primary-700 hover:text-primary-900 underline underline-offset-4 decoration-primary-300 transition-colors"
                >
                  Hoàn tiền
                </Link>
              </div>
            </div>
          )}

          {/* Tầng 1: Bảng tóm tắt tài chính hợp nhất theo kỳ */}
          <section
            aria-labelledby="dashboard-finance-heading"
            className="nestify-card nestify-section-enter overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#edf3fc] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2
                  id="dashboard-finance-heading"
                  className="text-sm font-bold text-ink"
                >
                  Tài chính theo kỳ lọc
                </h2>
                <span className="text-xs font-medium text-neutral-500 tabular-nums">
                  {activePeriodLabel}
                </span>
              </div>
              <Link
                to="/admin/reports"
                className="group inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:text-primary-900 transition-colors"
              >
                <span>Phân tích theo nhà cung cấp</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            </div>

            {/* 3 chỉ số dòng tiền chính — đồng nhất màu mực tối, không màu mè */}
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#edf3fc]">
              <div className="p-6 space-y-1.5">
                <p className="text-xs font-medium text-neutral-500">
                  Tổng tiền thực thu
                </p>
                <p className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-ink tabular-nums leading-tight">
                  {formatVnd(collectedVnd)}
                </p>
                <p className="text-xs text-neutral-500 tabular-nums">
                  {collectedVnd > 0 && refundedVnd > 0
                    ? `Thực giữ ròng: ${formatVnd(netCollectedVnd)}`
                    : collectedVnd > 0
                      ? 'Chưa phát sinh hoàn tiền trong kỳ'
                      : 'Chưa ghi nhận giao dịch thu thành công'}
                </p>
              </div>

              <div className="p-6 space-y-1.5">
                <p className="text-xs font-medium text-neutral-500">
                  Giá trị đơn hoàn thành
                </p>
                <p className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-ink tabular-nums leading-tight">
                  {formatVnd(completedValueVnd)}
                </p>
                <p className="text-xs text-neutral-500 tabular-nums">
                  {statusMetrics.completedCount} đơn hoàn thành
                  {statusMetrics.total > 0
                    ? ` · ${Math.round((statusMetrics.completedCount / statusMetrics.total) * 100)}% tổng đơn`
                    : ''}
                </p>
              </div>

              <div className="p-6 space-y-1.5">
                <p className="text-xs font-medium text-neutral-500">
                  Tổng tiền đã hoàn
                </p>
                <p className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-ink tabular-nums leading-tight">
                  {formatVnd(refundedVnd)}
                </p>
                <p className="text-xs text-neutral-500 tabular-nums">
                  {refundedVnd > 0 ? (
                    <>
                      {collectedVnd > 0
                        ? `${((refundedVnd / collectedVnd) * 100).toFixed(1)}% tổng thực thu · `
                        : ''}
                      <Link
                        to="/admin/refunds"
                        className="font-medium text-primary-700 hover:text-primary-900 underline underline-offset-2 decoration-primary-300"
                      >
                        Xem hoàn tiền
                      </Link>
                    </>
                  ) : (
                    'Không phát sinh hoàn tiền trong kỳ'
                  )}
                </p>
              </div>
            </div>

            {/* 3 chỉ số phân bổ đối soát đã chốt */}
            <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#e1ebf7] border-t border-[#edf3fc] bg-[#f8fbff]">
              <div className="px-6 py-4 space-y-0.5">
                <p className="text-xs text-neutral-500">
                  Hoa hồng nền tảng đã chốt
                </p>
                <p className="text-base font-bold text-ink tabular-nums">
                  {formatVnd(platformFeeVnd)}
                </p>
              </div>

              <div className="px-6 py-4 space-y-0.5">
                <p className="text-xs text-neutral-500">
                  Phần nhà cung cấp đã chốt
                </p>
                <p className="text-base font-bold text-ink tabular-nums">
                  {formatVnd(providerDueVnd)}
                </p>
              </div>

              <div className="px-6 py-4 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-neutral-500">
                    Đã chi trả nhà cung cấp
                  </p>
                  {payoutProgressPct !== null && (
                    <span className="text-xs font-medium text-neutral-500 tabular-nums">
                      {payoutProgressPct}% đã chốt
                    </span>
                  )}
                </div>
                <p className="text-base font-bold text-ink tabular-nums">
                  {formatVnd(providerPaidVnd)}
                </p>
              </div>
            </div>
          </section>

          {/* Tầng 2: Bố cục bất đối xứng 7/5 — Trạng thái đơn & Công nợ hiện tại */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch nestify-section-enter" style={{ animationDelay: '70ms' }}>
            {/* Trái (7 cột): Phân bổ đơn đặt lịch theo trạng thái */}
            <section
              aria-labelledby="dashboard-bookings-heading"
              className="lg:col-span-7 nestify-card flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-[#edf3fc] flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                <div className="flex items-baseline gap-2 min-w-0">
                  <h2
                    id="dashboard-bookings-heading"
                    className="text-sm font-bold text-ink"
                  >
                    Đơn đặt lịch theo trạng thái
                  </h2>
                  <span className="text-xs font-medium text-neutral-500 tabular-nums whitespace-nowrap shrink-0">
                    {statusMetrics.total} đơn
                  </span>
                </div>

                <Link
                  to="/admin/bookings"
                  className="group inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:text-primary-900 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Tất cả đơn</span>
                  <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
              </div>

              {/* Thanh tỷ trọng 3 dải đơn sắc */}
              <div className="px-6 py-4 space-y-2.5 border-b border-[#edf3fc]">
                {statusMetrics.total > 0 ? (
                  <>
                    <div
                      className="h-2 w-full rounded-full bg-[#eef4fd] overflow-hidden flex gap-0.5"
                      role="img"
                      aria-label={`Tổng ${statusMetrics.total} đơn: ${statusMetrics.activeCount} đang xử lý, ${statusMetrics.completedCount} hoàn thành, ${statusMetrics.closedCount} đã đóng hoặc hủy`}
                    >
                      {statusMetrics.activeCount > 0 && (
                        <div
                          title={`Đang xử lý: ${statusMetrics.activeCount} đơn`}
                          style={{
                            width: `${(statusMetrics.activeCount / statusMetrics.total) * 100}%`,
                          }}
                          className="h-full first:rounded-l-full last:rounded-r-full bg-primary-600"
                        />
                      )}
                      {statusMetrics.completedCount > 0 && (
                        <div
                          title={`Hoàn thành: ${statusMetrics.completedCount} đơn`}
                          style={{
                            width: `${(statusMetrics.completedCount / statusMetrics.total) * 100}%`,
                          }}
                          className="h-full first:rounded-l-full last:rounded-r-full bg-ink"
                        />
                      )}
                      {statusMetrics.closedCount > 0 && (
                        <div
                          title={`Hủy / Từ chối / Hết hạn: ${statusMetrics.closedCount} đơn`}
                          style={{
                            width: `${(statusMetrics.closedCount / statusMetrics.total) * 100}%`,
                          }}
                          className="h-full first:rounded-l-full last:rounded-r-full bg-neutral-300"
                        />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-neutral-600 tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full bg-primary-600"
                          aria-hidden="true"
                        />
                        Đang xử lý:{' '}
                        <strong className="font-semibold text-ink">
                          {statusMetrics.activeCount}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full bg-ink"
                          aria-hidden="true"
                        />
                        Hoàn thành:{' '}
                        <strong className="font-semibold text-ink">
                          {statusMetrics.completedCount}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full bg-neutral-300"
                          aria-hidden="true"
                        />
                        Hủy / Từ chối / Hết hạn:{' '}
                        <strong className="font-semibold text-ink">
                          {statusMetrics.closedCount}
                        </strong>
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-neutral-500">
                    Chưa phát sinh đơn đặt lịch nào trong khoảng thời gian đang lọc.
                  </p>
                )}
              </div>

              {/* Danh sách trạng thái phân tách bằng đường kẻ mảnh, bấm lọc trực tiếp */}
              <div className="divide-y divide-[#edf3fc]">
                {statusMetrics.rows.map((row) => {
                  const hasCount = row.count > 0
                  return (
                    <Link
                      key={row.status}
                      to={`/admin/bookings?status=${row.status}`}
                      className="px-6 py-2.5 flex items-center justify-between gap-4 hover:bg-[#f8fbff] transition-colors duration-150 group"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`inline-flex rounded-full h-1.5 w-1.5 shrink-0 ${
                            hasCount ? row.dotClass : 'bg-neutral-300'
                          }`}
                          aria-hidden="true"
                        />
                        <span
                          className={`text-sm truncate ${
                            hasCount
                              ? 'font-medium text-ink'
                              : 'font-normal text-neutral-600'
                          }`}
                        >
                          {row.label}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {statusMetrics.total > 0 && (
                          <>
                            <div className="hidden sm:block w-24 h-1.5 rounded-full bg-[#eef4fd] overflow-hidden">
                              {hasCount && (
                                <div
                                  style={{
                                    width: `${Math.max(6, row.sharePct)}%`,
                                  }}
                                  className={`h-full rounded-full ${row.barClass}`}
                                />
                              )}
                            </div>
                            <span className="w-10 text-right text-xs text-neutral-500 tabular-nums">
                              {row.sharePct}%
                            </span>
                          </>
                        )}
                        <span
                          className={`w-8 text-right text-sm tabular-nums ${
                            hasCount
                              ? 'font-semibold text-ink'
                              : 'font-medium text-neutral-500'
                          }`}
                        >
                          {row.count}
                        </span>
                        <ChevronRight
                          className="w-4 h-4 text-neutral-300 group-hover:text-primary-600 group-hover:translate-x-0.5 transition-all"
                          aria-hidden="true"
                        />
                      </div>
                    </Link>
                  )
                })}
              </div>
            </section>

            {/* Phải (5 cột): Bảng cân đối công nợ & nghĩa vụ hiện tại (toàn hệ thống) */}
            <section
              aria-labelledby="dashboard-obligations-heading"
              className="lg:col-span-5 nestify-card flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-[#edf3fc] flex items-center justify-between gap-2">
                <h2
                  id="dashboard-obligations-heading"
                  className="text-sm font-bold text-ink"
                >
                  Công nợ & nghĩa vụ hiện tại
                </h2>
                <span className="text-xs font-medium text-neutral-500 whitespace-nowrap shrink-0">
                  Toàn thời gian
                </span>
              </div>

              {/* Nhóm 1: Phải thu từ khách hàng */}
              <div className="px-5 py-4 border-b border-neutral-100 space-y-2.5">
                <p className="text-xs font-semibold text-neutral-500">
                  Phải thu từ khách hàng
                </p>

                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-neutral-600">Trong hạn thanh toán</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      customerOwedInTermVnd > 0
                        ? 'text-ink'
                        : 'text-neutral-500'
                    }`}
                  >
                    {formatVnd(customerOwedInTermVnd)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-neutral-600">Quá hạn thanh toán</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      hasOverdueReceivable
                        ? 'text-red-600'
                        : 'text-neutral-500'
                    }`}
                  >
                    {formatVnd(customerOwedOverdueVnd)}
                  </span>
                </div>
              </div>

              {/* Nhóm 2: Nghĩa vụ chi trả nhà cung cấp */}
              <div className="px-5 py-4 border-b border-neutral-100 space-y-2.5">
                <p className="text-xs font-semibold text-neutral-500">
                  Nghĩa vụ chi trả nhà cung cấp
                </p>

                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium text-ink">
                    Còn phải chi trả
                  </span>
                  <span
                    className={`text-base font-bold tabular-nums ${
                      hasNegativeOutstanding
                        ? 'text-red-600'
                        : providerOutstandingVnd > 0
                          ? 'text-ink'
                          : 'text-neutral-500'
                    }`}
                  >
                    {formatVnd(providerOutstandingVnd)}
                  </span>
                </div>

                {hasNegativeOutstanding && (
                  <p className="text-xs text-red-600">
                    Số dư âm phát sinh khi tổng chi trả vượt phần đã chốt — cần
                    đối soát giao dịch chi trả.
                  </p>
                )}

                <div className="pt-1 space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-neutral-600">
                      Đang chuyển cho nhà cung cấp
                    </span>
                    <span
                      className={`font-medium tabular-nums ${
                        providerInTransitVnd > 0
                          ? 'text-ink'
                          : 'text-neutral-500'
                      }`}
                    >
                      {formatVnd(providerInTransitVnd)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-neutral-600">
                      Chưa lập lệnh chi
                    </span>
                    <span
                      className={`font-medium tabular-nums ${
                        providerNotYetRequestedVnd > 0
                          ? 'text-ink'
                          : 'text-neutral-500'
                      }`}
                    >
                      {formatVnd(providerNotYetRequestedVnd)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Nhóm 3: Kiểm soát rủi ro & lối tắt tác nghiệp */}
              <div className="mt-auto px-5 py-4 bg-neutral-50/70 rounded-b-xl space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-ink">
                    Mục cần kiểm tra
                  </span>
                  <span
                    className={`text-base font-bold tabular-nums ${
                      needsReviewCount > 0 ? 'text-ink' : 'text-neutral-500'
                    }`}
                  >
                    {needsReviewCount}
                  </span>
                </div>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  Gồm đơn đang tạm giữ đối soát và giao dịch thanh toán, hoàn
                  tiền hoặc chi trả chưa rõ kết quả.
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5 text-xs font-medium">
                  <Link
                    to="/admin/payments?needsAttention=true"
                    className="text-neutral-700 hover:text-ink underline underline-offset-4 decoration-neutral-300 hover:decoration-ink transition-colors"
                  >
                    Đối soát giao dịch
                  </Link>
                  <Link
                    to="/admin/bookings?settlementStatus=ON_HOLD"
                    className="text-neutral-700 hover:text-ink underline underline-offset-4 decoration-neutral-300 hover:decoration-ink transition-colors"
                  >
                    Đơn tạm giữ
                  </Link>
                  <Link
                    to="/admin/refunds"
                    className="text-neutral-700 hover:text-ink underline underline-offset-4 decoration-neutral-300 hover:decoration-ink transition-colors"
                  >
                    Quản lý hoàn tiền
                  </Link>
                  <Link
                    to="/admin/payouts"
                    className="text-neutral-700 hover:text-ink underline underline-offset-4 decoration-neutral-300 hover:decoration-ink transition-colors"
                  >
                    Chi trả NCC
                  </Link>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  )
}

export default AdminDashboardPage
