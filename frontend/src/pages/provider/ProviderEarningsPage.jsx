import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  RefreshCw,
  Calendar,
  AlertCircle,
  AlertTriangle,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getProviderEarningsSummary,
  getProviderEarningsBookings,
} from '../../features/provider/earningsApi'
import { DataTable } from '../../components/ui/DataTable'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { formatDateTimeVi } from '../../lib/date'

const PAGE_SIZE = 15

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

export const ProviderEarningsPage = () => {
  const [fromInput, setFromInput] = useState('')
  const [toInput, setToInput] = useState('')
  const [appliedRange, setAppliedRange] = useState({ from: '', to: '' })
  const [currentPage, setCurrentPage] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)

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

  const triggerReload = () => {
    setSummaryLoading(true)
    setBookingsLoading(true)
    setSummaryError('')
    setBookingsError('')
    setReloadTick((prev) => prev + 1)
  }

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
  }, [appliedRange.from, appliedRange.to, currentPage, reloadTick])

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

  const columns = [
    {
      key: 'booking',
      title: 'Đơn đặt lịch',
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
      title: 'Ngày chốt đối soát',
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
        <span className="tabular-nums whitespace-nowrap text-ink">
          {formatVnd(row.grossCollectedVnd)}
        </span>
      ),
    },
    {
      key: 'refundedVnd',
      title: 'Hoàn khách',
      align: 'right',
      render: (row) => (
        <span
          className={`tabular-nums whitespace-nowrap ${
            row.refundedVnd > 0 ? 'text-red-600' : 'text-neutral-500'
          }`}
        >
          {formatVnd(row.refundedVnd)}
        </span>
      ),
    },
    {
      key: 'platformFeeVnd',
      title: 'Phí nền tảng',
      align: 'right',
      render: (row) => (
        <span className="tabular-nums whitespace-nowrap text-neutral-600">
          {formatVnd(row.platformFeeVnd)}
        </span>
      ),
    },
    {
      key: 'providerDueVnd',
      title: 'Được hưởng',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-ink tabular-nums whitespace-nowrap">
          {formatVnd(row.providerDueVnd)}
        </span>
      ),
    },
    {
      key: 'paidVnd',
      title: 'Đã thực nhận',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
          {formatVnd(row.paidVnd)}
        </span>
      ),
    },
    {
      key: 'inTransitVnd',
      title: 'Đang chuyển',
      align: 'right',
      render: (row) => (
        <span
          className={`tabular-nums whitespace-nowrap ${
            row.inTransitVnd > 0 ? 'font-medium text-amber-700' : 'text-neutral-500'
          }`}
        >
          {formatVnd(row.inTransitVnd)}
        </span>
      ),
    },
    {
      key: 'outstandingVnd',
      title: 'Còn phải trả',
      align: 'right',
      render: (row) => (
        <span
          className={`font-semibold tabular-nums whitespace-nowrap ${
            row.outstandingVnd < 0
              ? 'text-red-600'
              : row.outstandingVnd > 0
                ? 'text-ink'
                : 'text-neutral-500'
          }`}
        >
          {formatVnd(row.outstandingVnd)}
        </span>
      ),
    },
  ]

  const isPeriodFiltered = Boolean(appliedRange.from || appliedRange.to)

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="font-display text-2xl font-bold text-ink">Thu nhập</h1>

        <Button
          type="button"
          variant="secondary"
          size="md"
          leftIcon={<RefreshCw className="w-4 h-4" />}
          onClick={triggerReload}
          disabled={summaryLoading || bookingsLoading}
        >
          Làm mới
        </Button>
      </div>

      {/* Bộ lọc theo kỳ */}
      <form
        onSubmit={handleApplyFilter}
        className="bg-white border border-neutral-200 rounded-md p-4 flex flex-col md:flex-row md:items-end gap-3"
      >
        <div className="flex-1 min-w-[160px]">
          <label
            htmlFor="earnings-from"
            className="block text-xs font-medium text-neutral-600 mb-1"
          >
            Từ ngày
          </label>
          <Input
            id="earnings-from"
            type="date"
            max={toInput || undefined}
            value={fromInput}
            onChange={(e) => setFromInput(e.target.value)}
            leftIcon={<Calendar className="w-4 h-4" />}
          />
        </div>

        <div className="flex-1 min-w-[160px]">
          <label
            htmlFor="earnings-to"
            className="block text-xs font-medium text-neutral-600 mb-1"
          >
            Đến ngày
          </label>
          <Input
            id="earnings-to"
            type="date"
            min={fromInput || undefined}
            value={toInput}
            onChange={(e) => setToInput(e.target.value)}
            leftIcon={<Calendar className="w-4 h-4" />}
          />
        </div>

        <div className="flex items-center gap-2">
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

      {/* Tổng quan thu nhập */}
      {summaryError ? (
        <div className="bg-white border border-neutral-200 rounded-md p-6 text-center space-y-3">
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 bg-white border border-neutral-200 rounded-md animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          {summary.onHoldCount > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-md p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm text-amber-900">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  Hiện có{' '}
                  <strong className="tabular-nums">{summary.onHoldCount}</strong>{' '}
                  đơn hàng đang tạm giữ đối soát để xử lý khiếu nại hoặc kiểm tra sai lệch.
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                label: 'Thu nhập đã chốt',
                scope: isPeriodFiltered ? 'Theo kỳ lọc' : 'Toàn thời gian',
                value: formatVnd(summary.dueVnd),
                tone: 'text-ink',
              },
              {
                label: 'Đã thực nhận',
                scope: isPeriodFiltered ? 'Theo kỳ lọc' : 'Toàn thời gian',
                value: formatVnd(summary.paidVnd),
                tone: 'text-emerald-700',
              },
              {
                label: 'Đang chuyển khoản',
                scope: isPeriodFiltered ? 'Theo kỳ lọc' : 'Toàn thời gian',
                value: formatVnd(summary.inTransitVnd),
                tone: summary.inTransitVnd > 0 ? 'text-amber-700' : 'text-ink',
              },
              {
                label: 'Còn phải trả',
                scope: 'Toàn thời gian',
                value: formatVnd(summary.outstandingVnd),
                tone:
                  summary.outstandingVnd < 0
                    ? 'text-red-600'
                    : summary.outstandingVnd > 0
                      ? 'text-primary-600'
                      : 'text-ink',
              },
              {
                label: 'Thu nhập dự kiến',
                scope: isPeriodFiltered ? 'Theo kỳ lọc' : 'Toàn thời gian',
                value: formatVnd(summary.expectedVnd),
                tone: 'text-sky-700',
              },
              {
                label: 'Đơn tạm giữ đối soát',
                scope: 'Hiện tại',
                value: `${summary.onHoldCount ?? 0} đơn`,
                tone: summary.onHoldCount > 0 ? 'text-amber-700' : 'text-ink',
              },
            ].map((card) => (
              <div
                key={card.label}
                className="bg-white border border-neutral-200 rounded-md p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-neutral-500">{card.label}</p>
                  <span className="text-[11px] text-neutral-400">
                    {card.scope}
                  </span>
                </div>
                <p className={`text-xl font-bold tabular-nums ${card.tone}`}>
                  {card.value}
                </p>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Bảng đơn đã chốt đối soát */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">
          Đơn hàng đã chốt đối soát
        </h2>

        <DataTable
          columns={columns}
          data={bookingsPage.items}
          rowKey="bookingId"
          isLoading={bookingsLoading}
          error={bookingsError}
          onRetry={triggerReload}
          emptyTitle="Chưa có đơn hàng nào đã chốt đối soát"
          emptyDescription="Thu nhập của các đơn hoàn thành sau khi được hệ thống chốt đối soát sẽ hiển thị tại đây."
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
      </section>
    </div>
  )
}

export default ProviderEarningsPage
