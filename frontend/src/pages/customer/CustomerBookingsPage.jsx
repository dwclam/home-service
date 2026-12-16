import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Plus,
  Calendar,
  Ban,
  Timer,
  Eye,
  AlertCircle,
  Star,
  CreditCard,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getMyCustomerBookings,
  getBookingDetail,
  cancelCustomerBooking,
  evaluateCancellationPolicy,
} from '../../features/booking/api'
import { BOOKING_STATUS } from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { Select } from '../../components/ui/Select'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import { CancelBookingModal } from '../../features/booking/components/CancelBookingModal'
import {
  SpotlightCard,
  SlidingTabs,
  StaggerItem,
} from '../../components/motion/MotionPrimitives'
import { formatDateTimeVi } from '../../lib/date'

const PAGE_SIZE = 10

const PRIMARY_STATUS_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: BOOKING_STATUS.PENDING_PROVIDER, label: 'Chờ xác nhận' },
  { key: BOOKING_STATUS.PENDING_DEPOSIT, label: 'Chờ đặt cọc' },
  { key: BOOKING_STATUS.CONFIRMED, label: 'Đã xác nhận' },
  { key: BOOKING_STATUS.COMPLETED, label: 'Hoàn thành' },
]

const SECONDARY_STATUS_OPTIONS = [
  { value: BOOKING_STATUS.IN_PROGRESS, label: 'Đang thực hiện' },
  { value: BOOKING_STATUS.CANCELLED, label: 'Đã hủy' },
  { value: BOOKING_STATUS.REJECTED, label: 'Từ chối' },
  { value: BOOKING_STATUS.EXPIRED, label: 'Hết hạn' },
]

const SECONDARY_STATUS_KEYS = new Set(SECONDARY_STATUS_OPTIONS.map((o) => o.value))

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

const formatCountdown = (targetIso, nowMs) => {
  if (!targetIso) return null
  const diffSec = Math.floor((new Date(targetIso).getTime() - nowMs) / 1000)
  if (diffSec <= 0) return 'Đã hết hạn phản hồi'
  const mins = Math.floor(diffSec / 60)
  const secs = diffSec % 60
  return `Còn ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} để phản hồi`
}

const hasInlineBalanceFields = (booking) =>
  booking.balancePaid !== undefined ||
  booking.paymentSummary?.balancePaid !== undefined ||
  booking.balancePaymentStatus !== undefined ||
  booking.remainingAmountVnd !== undefined ||
  booking.grossCollectedVnd !== undefined

const resolveCompletedBalanceState = (booking, detailSnapshot) => {
  if (booking.status !== BOOKING_STATUS.COMPLETED) {
    return { hasUnpaidBalance: false, remainingAmount: 0 }
  }

  if (
    booking.balancePaid === false ||
    booking.paymentSummary?.balancePaid === false ||
    booking.balancePaymentStatus === 'UNPAID'
  ) {
    const remaining =
      booking.remainingAmountVnd ??
      booking.balanceAmountVnd ??
      (booking.grossCollectedVnd != null && booking.totalAmountVnd != null
        ? Math.max(0, Number(booking.totalAmountVnd) - Number(booking.grossCollectedVnd))
        : Math.max(
            0,
            Number(booking.totalAmountVnd || 0) - Number(booking.depositAmountVnd || 0)
          ))
    return {
      hasUnpaidBalance: Number(remaining) > 0,
      remainingAmount: Number(remaining || 0),
    }
  }

  if (
    booking.remainingAmountVnd != null &&
    Number(booking.remainingAmountVnd) > 0
  ) {
    return {
      hasUnpaidBalance: true,
      remainingAmount: Number(booking.remainingAmountVnd),
    }
  }

  if (
    booking.grossCollectedVnd != null &&
    booking.totalAmountVnd != null &&
    Number(booking.grossCollectedVnd) < Number(booking.totalAmountVnd)
  ) {
    return {
      hasUnpaidBalance: true,
      remainingAmount:
        Number(booking.totalAmountVnd) - Number(booking.grossCollectedVnd),
    }
  }

  if (
    booking.balancePaid === true ||
    booking.paymentSummary?.balancePaid === true
  ) {
    return { hasUnpaidBalance: false, remainingAmount: 0 }
  }

  if (detailSnapshot) {
    const balancePaid = detailSnapshot.paymentSummary?.balancePaid
    const paidAmount = Number(detailSnapshot.paymentSummary?.paidAmountVnd ?? 0)
    const remainingFromDetail =
      detailSnapshot.balanceAmountVnd ??
      Math.max(
        0,
        Number(detailSnapshot.totalAmountVnd ?? booking.totalAmountVnd ?? 0) -
          paidAmount
      )
    return {
      hasUnpaidBalance: balancePaid === false && Number(remainingFromDetail) > 0,
      remainingAmount: Number(remainingFromDetail || 0),
    }
  }

  return { hasUnpaidBalance: false, remainingAmount: 0 }
}

export const CustomerBookingsPage = () => {
  const location = useLocation()
  const navigate = useNavigate()
  const highlightBookingId = location.state?.highlightBookingId || null

  const [pageData, setPageData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 1,
  })
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [currentPage, setCurrentPage] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [cancellingBooking, setCancellingBooking] = useState(null)
  const [completedDetailsById, setCompletedDetailsById] = useState({})

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  const loadBookings = () => {
    setIsLoading(true)
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    let isMounted = true
    const fetchBookings = async () => {
      try {
        const res = await getMyCustomerBookings({
          status: statusFilter,
          page: currentPage,
          size: PAGE_SIZE,
        })
        if (!isMounted) return
        setPageData(res.pageData)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted) return
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải danh sách đơn đặt lịch.'
        )
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    fetchBookings()
    return () => {
      isMounted = false
    }
  }, [statusFilter, currentPage, reloadTick])

  // Tự động đồng bộ danh sách ngầm mỗi 8 giây (và khi quay lại tab) nếu còn đơn đang chờ xử lý
  useEffect(() => {
    const activeStatuses = new Set([
      BOOKING_STATUS.PENDING_PROVIDER,
      BOOKING_STATUS.PENDING_DEPOSIT,
      BOOKING_STATUS.CONFIRMED,
      BOOKING_STATUS.IN_PROGRESS,
    ])
    const hasActiveBooking = (pageData.items || []).some((item) =>
      activeStatuses.has(item.status)
    )
    if (!hasActiveBooking) return undefined

    let isMounted = true
    let inFlight = false

    const syncListSilently = async () => {
      if (inFlight || !isMounted) return
      if (
        typeof document !== 'undefined' &&
        document.visibilityState !== 'visible'
      ) {
        return
      }
      inFlight = true
      try {
        const res = await getMyCustomerBookings({
          status: statusFilter,
          page: currentPage,
          size: PAGE_SIZE,
        })
        if (isMounted) {
          setPageData(res.pageData)
        }
      } catch {
        // Bỏ qua lỗi mạng thoáng qua
      } finally {
        inFlight = false
      }
    }

    const timer = setInterval(syncListSilently, 8000)
    const handleTabReturn = () => {
      if (
        typeof document === 'undefined' ||
        document.visibilityState === 'visible'
      ) {
        syncListSilently()
      }
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleTabReturn)
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleTabReturn)
    }
    return () => {
      isMounted = false
      clearInterval(timer)
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleTabReturn)
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleTabReturn)
      }
    }
  }, [pageData.items, statusFilter, currentPage])

  // Bổ sung trạng thái thanh toán 70% cho các đơn Hoàn thành nếu DTO danh sách chưa đính kèm sẵn
  useEffect(() => {
    const completedToCheck = (pageData.items || []).filter(
      (item) =>
        item.status === BOOKING_STATUS.COMPLETED && !hasInlineBalanceFields(item)
    )
    if (completedToCheck.length === 0) return undefined

    let isMounted = true
    Promise.allSettled(
      completedToCheck.map((item) => getBookingDetail(item.id))
    ).then((results) => {
      if (!isMounted) return
      const nextMap = {}
      results.forEach((result, index) => {
        if (result.status === 'fulfilled' && result.value) {
          nextMap[completedToCheck[index].id] = result.value
        }
      })
      if (Object.keys(nextMap).length > 0) {
        setCompletedDetailsById((prev) => ({ ...prev, ...nextMap }))
      }
    })

    return () => {
      isMounted = false
    }
  }, [pageData.items, reloadTick])

  const handleConfirmCancel = async (bookingId, { version, reason }) => {
    try {
      const result = await cancelCustomerBooking(bookingId, { version, reason })
      setCancellingBooking(null)
      toast.success(result.message || 'Đã hủy đơn đặt lịch.')
      await loadBookings()
    } catch (error) {
      const apiErr = error?.response?.data
      const code = apiErr?.code || error?.code
      if (code === 'DATA_CONFLICT' || error?.response?.status === 409) {
        toast.error(
          'Thông tin đơn đã được cập nhật. Đang tải lại dữ liệu...'
        )
        setCancellingBooking(null)
        await loadBookings()
        return
      }
      toast.error(
        apiErr?.message || error?.message || 'Không thể hủy đơn đặt lịch.'
      )
    }
  }

  const bookings = pageData.items || []
  const isSecondarySelected = SECONDARY_STATUS_KEYS.has(statusFilter)

  return (
    <div className="flex-1 py-10 font-sans">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="nestify-section-enter flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-ink">
              Đơn đặt của tôi
            </h1>
            <p className="mt-1 text-sm text-neutral-600">
              Theo dõi trạng thái lịch hẹn, đặt cọc và đánh giá dịch vụ đã hoàn thành.
            </p>
          </div>

          <Button
            type="button"
            variant="primary"
            size="md"
            leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
            onClick={() => navigate('/booking/new')}
          >
            Đặt lịch mới
          </Button>
        </div>

        <div className="nestify-card nestify-section-enter px-4 pt-2 pb-3 sm:px-5 sm:pt-2 sm:pb-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <SlidingTabs
            items={PRIMARY_STATUS_TABS}
            value={isSecondarySelected ? '' : statusFilter}
            onChange={(key) => {
              setStatusFilter(key)
              setCurrentPage(0)
            }}
            variant="underline"
            ariaLabel="Lọc theo trạng thái đơn đặt"
            className="border-b-0 flex-1 min-w-0"
          />

          <div className="w-full sm:w-48 shrink-0 sm:pb-1">
            <Select
              aria-label="Lọc trạng thái khác"
              value={isSecondarySelected ? statusFilter : ''}
              onChange={(e) => {
                setStatusFilter(e.target.value || 'ALL')
                setCurrentPage(0)
              }}
              className={`h-9 text-xs ${
                isSecondarySelected
                  ? 'border-primary-500 text-ink font-semibold'
                  : ''
              }`}
            >
              <option value="">Trạng thái khác</option>
              {SECONDARY_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {errorMessage ? (
          <div className="nestify-card nestify-section-enter p-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
            <p className="text-sm text-neutral-700">{errorMessage}</p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={loadBookings}
            >
              Thử lại
            </Button>
          </div>
        ) : isLoading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="nestify-card h-36 animate-pulse"
              />
            ))}
          </div>
        ) : bookings.length === 0 ? (
          <div className="nestify-card nestify-section-enter">
            <EmptyState
              title="Chưa có đơn đặt lịch nào"
              description="Các đơn dịch vụ bạn đã đặt sẽ được hiển thị tại đây."
              action={
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => navigate('/services')}
                >
                  Khám phá dịch vụ
                </Button>
              }
            />
          </div>
        ) : (
          <div key={`${statusFilter}-${currentPage}`} className="space-y-4">
            {bookings.map((booking, index) => {
              const policy = evaluateCancellationPolicy(booking, new Date(nowMs))
              const countdown =
                booking.status === BOOKING_STATUS.PENDING_PROVIDER
                  ? formatCountdown(booking.requestExpiresAt, nowMs)
                  : null
              const isHighlighted =
                highlightBookingId &&
                String(highlightBookingId) === String(booking.id)
              const balanceState = resolveCompletedBalanceState(
                booking,
                completedDetailsById[booking.id]
              )

              return (
                <StaggerItem key={booking.id} index={index}>
                  <SpotlightCard
                    as="article"
                    topAccent
                    className={`p-6 space-y-4 ${
                      isHighlighted
                        ? 'is-active !border-primary-400 ring-2 ring-primary-500/20'
                        : ''
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-[#edf3fc] pb-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono text-xs font-semibold text-neutral-600 tabular-nums">
                            {booking.bookingCode}
                          </span>
                          <StatusBadge status={booking.status} />
                        </div>
                        <h2 className="text-base font-bold text-ink">
                          <Link
                            to={`/customer/bookings/${booking.id}`}
                            className="hover:text-primary-600 transition-colors"
                          >
                            {booking.serviceTitle}
                          </Link>
                        </h2>
                        <p className="text-xs text-neutral-500">
                          Nhà cung cấp: <strong className="font-medium text-neutral-700">{booking.providerName || '—'}</strong>
                        </p>
                      </div>

                      <div className="sm:text-right shrink-0 space-y-0.5">
                        <p className="text-xs text-neutral-500">Tổng giá trị đơn</p>
                        <p className="text-lg font-bold text-ink tabular-nums">
                          {formatVnd(booking.totalAmountVnd)}
                        </p>
                        {booking.depositAmountVnd != null && (
                          <p className="text-xs text-neutral-500 tabular-nums">
                            Tiền cọc: {formatVnd(booking.depositAmountVnd)}
                          </p>
                        )}
                        {balanceState.hasUnpaidBalance && (
                          <p className="text-xs font-semibold text-red-600 tabular-nums">
                            Còn thanh toán: {formatVnd(balanceState.remainingAmount)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-neutral-600">
                      <div className="flex flex-wrap items-center gap-4">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-4 h-4 text-primary-500/80" aria-hidden="true" />
                          <strong className="text-ink tabular-nums">
                            {formatDateTimeVi(booking.startsAt)}
                          </strong>
                          <span>→</span>
                          <span className="tabular-nums">
                            {formatDateTimeVi(booking.endsAt)}
                          </span>
                        </span>

                        {countdown && (
                          <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium tabular-nums">
                            <Timer className="w-3.5 h-3.5" />
                            {countdown}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {booking.status === BOOKING_STATUS.PENDING_DEPOSIT && (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            leftIcon={
                              <CreditCard className="w-4 h-4" aria-hidden="true" />
                            }
                            onClick={() =>
                              navigate(`/customer/bookings/${booking.id}#deposit`)
                            }
                          >
                            Thanh toán cọc
                          </Button>
                        )}

                        {balanceState.hasUnpaidBalance && (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            leftIcon={
                              <CreditCard className="w-4 h-4" aria-hidden="true" />
                            }
                            onClick={() =>
                              navigate(`/customer/bookings/${booking.id}#balance`)
                            }
                          >
                            Thanh toán 70%
                          </Button>
                        )}

                        {booking.status === BOOKING_STATUS.COMPLETED && (
                          <Button
                            type="button"
                            variant={
                              balanceState.hasUnpaidBalance ? 'secondary' : 'primary'
                            }
                            size="sm"
                            leftIcon={<Star className="w-4 h-4" aria-hidden="true" />}
                            onClick={() =>
                              navigate(`/customer/bookings/${booking.id}#review`)
                            }
                          >
                            Đánh giá
                          </Button>
                        )}

                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          leftIcon={<Eye className="w-4 h-4" aria-hidden="true" />}
                          onClick={() => navigate(`/customer/bookings/${booking.id}`)}
                        >
                          Chi tiết
                        </Button>

                        {policy.canCancel && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            leftIcon={<Ban className="w-4 h-4" aria-hidden="true" />}
                            onClick={() => setCancellingBooking(booking)}
                            className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          >
                            Hủy đơn
                          </Button>
                        )}
                      </div>
                    </div>
                  </SpotlightCard>
                </StaggerItem>
              )
            })}

            {pageData.totalPages > 1 && (
              <div className="nestify-card overflow-hidden">
                <Pagination
                  page={pageData.page}
                  size={pageData.size}
                  totalElements={pageData.totalElements}
                  totalPages={pageData.totalPages}
                  onPageChange={(nextPage) => setCurrentPage(nextPage)}
                />
              </div>
            )}
          </div>
        )}
      </div>

      <CancelBookingModal
        isOpen={Boolean(cancellingBooking)}
        booking={cancellingBooking}
        onClose={() => setCancellingBooking(null)}
        onConfirmCancel={handleConfirmCancel}
      />
    </div>
  )
}

export default CustomerBookingsPage
