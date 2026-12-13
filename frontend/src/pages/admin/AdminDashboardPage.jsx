import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calendar,
} from 'lucide-react'

import toast from 'react-hot-toast'
import { getAdminDashboard } from '../../features/admin/operationsApi'
import {
  BOOKING_STATUS,
  BOOKING_STATUS_CONFIG,
} from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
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

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

export const AdminDashboardPage = () => {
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
            'Không thể tải dữ liệu tổng quan quản trị.'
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

  const handleApplyFilter = (e) => {
    e.preventDefault()
    if (fromInput && toInput && fromInput > toInput) {
      toast.error('Ngày bắt đầu không được lớn hơn ngày kết thúc.')
      return
    }
    setIsLoading(true)
    setErrorMessage('')
    setAppliedRange({ from: fromInput, to: toInput })
  }

  const handleResetFilter = () => {
    setFromInput('')
    setToInput('')
    setIsLoading(true)
    setErrorMessage('')
    setAppliedRange({ from: '', to: '' })
  }

  const totalBookingsInPeriod = STATUS_ORDER.reduce(
    (sum, status) => sum + Number(dashboard?.bookingsByStatus?.[status] || 0),
    0
  )

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="font-display text-2xl font-bold text-ink">
          Tổng quan vận hành
        </h1>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/admin/reports">
            <Button
              type="button"
              variant="secondary"
              size="md"
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              Xem báo cáo chi tiết
            </Button>
          </Link>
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

      {/* Bộ lọc kỳ thời gian */}
      <form
        onSubmit={handleApplyFilter}
        className="bg-white border border-neutral-200 rounded-md p-4 flex flex-col md:flex-row md:items-end gap-3"
      >
        <div className="flex-1 min-w-[160px]">
          <label
            htmlFor="dashboard-from"
            className="block text-xs font-medium text-neutral-600 mb-1"
          >
            Từ ngày
          </label>
          <Input
            id="dashboard-from"
            type="date"
            max={toInput || undefined}
            value={fromInput}
            onChange={(e) => setFromInput(e.target.value)}
            leftIcon={<Calendar className="w-4 h-4" />}
          />
        </div>

        <div className="flex-1 min-w-[160px]">
          <label
            htmlFor="dashboard-to"
            className="block text-xs font-medium text-neutral-600 mb-1"
          >
            Đến ngày
          </label>
          <Input
            id="dashboard-to"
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
          {(appliedRange.from || appliedRange.to) && (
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

      {errorMessage ? (
        <div className="bg-white border border-neutral-200 rounded-md p-8 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
          <p className="text-sm text-neutral-700">{errorMessage}</p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={triggerReload}
          >
            Thử lại
          </Button>
        </div>
      ) : isLoading || !dashboard ? (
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
          {/* Cảnh báo mục cần kiểm tra nếu > 0 */}
          {dashboard.needsReviewCount > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-md p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm text-amber-900">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  Hiện có{' '}
                  <strong className="tabular-nums">
                    {dashboard.needsReviewCount}
                  </strong>{' '}
                  mục cần rà soát (đơn tạm giữ đối soát hoặc giao dịch chưa rõ kết quả).
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <Link
                  to="/admin/payments?needsAttention=true"
                  className="text-xs font-semibold text-amber-800 hover:underline"
                >
                  Đối soát giao dịch
                </Link>
                <span className="text-amber-300">·</span>
                <Link
                  to="/admin/bookings"
                  className="text-xs font-semibold text-amber-800 hover:underline"
                >
                  Kiểm tra đơn hàng
                </Link>
              </div>
            </div>
          )}

          {/* Chỉ số tài chính theo kỳ */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-ink">
                Tài chính theo kỳ lọc
              </h2>
              <span className="text-xs text-neutral-500 tabular-nums">
                Cập nhật: {formatDateTimeVi(dashboard.generatedAt)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                {
                  label: 'Giá trị đơn hoàn thành',
                  value: formatVnd(dashboard.completedValueVnd),
                  tone: 'text-ink',
                },
                {
                  label: 'Tổng tiền thực thu',
                  value: formatVnd(dashboard.collectedVnd),
                  tone: 'text-emerald-700',
                },
                {
                  label: 'Tổng tiền đã hoàn',
                  value: formatVnd(dashboard.refundedVnd),
                  tone: 'text-red-600',
                },
                {
                  label: 'Hoa hồng nền tảng đã chốt',
                  value: formatVnd(dashboard.platformFeeVnd),
                  tone: 'text-primary-600',
                },
                {
                  label: 'Phần nhà cung cấp đã chốt',
                  value: formatVnd(dashboard.providerDueVnd),
                  tone: 'text-ink',
                },
                {
                  label: 'Đã chi trả nhà cung cấp',
                  value: formatVnd(dashboard.providerPaidVnd),
                  tone: 'text-emerald-700',
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="bg-white border border-neutral-200 rounded-md p-4 space-y-1.5"
                >
                  <p className="text-xs text-neutral-500">{card.label}</p>
                  <p
                    className={`text-xl font-bold tabular-nums ${card.tone}`}
                  >
                    {card.value}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Đơn hàng theo trạng thái */}
          <section className="bg-white border border-neutral-200 rounded-md p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-neutral-100 pb-3">
              <h2 className="text-base font-semibold text-ink">
                Đơn đặt lịch theo trạng thái
              </h2>
              <span className="text-xs font-semibold text-neutral-600 tabular-nums">
                Tổng: {totalBookingsInPeriod} đơn
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {STATUS_ORDER.map((status) => (
                <div
                  key={status}
                  className="p-3.5 rounded-md bg-neutral-50 border border-neutral-200 flex flex-col justify-between gap-2"
                >
                  <StatusBadge
                    status={status}
                    configMap={BOOKING_STATUS_CONFIG}
                  />
                  <p className="text-xl font-bold text-ink tabular-nums">
                    {dashboard.bookingsByStatus?.[status] ?? 0}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Công nợ hiện tại (toàn hệ thống) */}
          <section className="space-y-3">
            <h2 className="text-base font-semibold text-ink">
              Công nợ & nghĩa vụ hiện tại
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                {
                  label: 'Khách còn phải trả (trong hạn)',
                  value: formatVnd(dashboard.customerOwedInTermVnd),
                },
                {
                  label: 'Khách còn phải trả (quá hạn)',
                  value: formatVnd(dashboard.customerOwedOverdueVnd),
                },
                {
                  label: 'Còn phải chi trả nhà cung cấp',
                  value: formatVnd(dashboard.providerOutstandingVnd),
                },
                {
                  label: 'Đang chuyển cho nhà cung cấp',
                  value: formatVnd(dashboard.providerInTransitVnd),
                },
                {
                  label: 'Chưa lập lệnh chi nhà cung cấp',
                  value: formatVnd(dashboard.providerNotYetRequestedVnd),
                },
                {
                  label: 'Mục cần kiểm tra',
                  value: String(dashboard.needsReviewCount ?? 0),
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="bg-white border border-neutral-200 rounded-md p-4 space-y-1.5"
                >
                  <p className="text-xs text-neutral-500">{item.label}</p>
                  <p className="text-lg font-bold text-ink tabular-nums">
                    {item.value}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

export default AdminDashboardPage
