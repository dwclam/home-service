import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Search,
  Calendar,
  Clock,
  MapPin,
  Timer,
  Check,
  XCircle,
  Play,
  CheckCircle2,
  Eye,
  Ban,
  MessageSquare,
  AlertCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getMyProviderBookings,
  acceptProviderBooking,
  rejectProviderBooking,
  cancelProviderBooking,
  startProviderService,
  completeProviderService,
} from '../../features/booking/api'
import { BOOKING_STATUS } from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import { RejectBookingModal } from '../../features/booking/components/RejectBookingModal'
import { ProviderCancelBookingModal } from '../../features/booking/components/ProviderCancelBookingModal'
import { ServiceActionModal } from '../../features/booking/components/ServiceActionModal'
import { ProviderBookingDetailModal } from '../../features/booking/components/ProviderBookingDetailModal'
import { notifyNavBadgesRefresh } from '../../features/notifications/useNavBadges'
import { formatDateTimeVi } from '../../lib/date'

const PAGE_SIZE = 10

const STATUS_FILTER_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: BOOKING_STATUS.PENDING_PROVIDER, label: 'Chờ xác nhận' },
  { key: BOOKING_STATUS.PENDING_DEPOSIT, label: 'Chờ đặt cọc' },
  { key: BOOKING_STATUS.CONFIRMED, label: 'Đã xác nhận' },
  { key: BOOKING_STATUS.IN_PROGRESS, label: 'Đang thực hiện' },
  { key: BOOKING_STATUS.COMPLETED, label: 'Hoàn thành' },
  { key: BOOKING_STATUS.CANCELLED, label: 'Đã hủy' },
  { key: BOOKING_STATUS.REJECTED, label: 'Từ chối' },
  { key: BOOKING_STATUS.EXPIRED, label: 'Hết hạn' },
]

const VALID_STATUS_KEYS = new Set(STATUS_FILTER_TABS.map((t) => t.key))

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

const getCountdownMeta = (targetIso, nowMs, activePrefix, expiredLabel) => {
  if (!targetIso) return null
  const diffSec = Math.floor((new Date(targetIso).getTime() - nowMs) / 1000)
  if (diffSec <= 0) {
    return { expired: true, text: expiredLabel }
  }
  const mins = Math.floor(diffSec / 60)
  const secs = diffSec % 60
  return {
    expired: false,
    text: `${activePrefix}: ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
  }
}

export const ProviderBookingsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const statusParam = searchParams.get('status')
  const initialStatus = VALID_STATUS_KEYS.has(statusParam) ? statusParam : 'ALL'

  const [pageData, setPageData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 1,
  })
  const [statusFilter, setStatusFilter] = useState(initialStatus)
  const [keyword, setKeyword] = useState('')
  const [currentPage, setCurrentPage] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [processingId, setProcessingId] = useState(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const [rejectingBooking, setRejectingBooking] = useState(null)
  const [cancellingBooking, setCancellingBooking] = useState(null)
  const [serviceActionTarget, setServiceActionTarget] = useState(null)
  const [detailBooking, setDetailBooking] = useState(null)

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
        const res = await getMyProviderBookings({
          status: statusFilter,
          keyword,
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
            'Không thể tải danh sách đơn đặt lịch. Vui lòng thử lại.'
        )
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    fetchBookings()
    return () => {
      isMounted = false
    }
  }, [statusFilter, keyword, currentPage, reloadTick])

  const handleStatusChange = (nextStatus) => {
    setStatusFilter(nextStatus)
    setCurrentPage(0)
    if (nextStatus === 'ALL') {
      setSearchParams({}, { replace: true })
    } else {
      setSearchParams({ status: nextStatus }, { replace: true })
    }
  }

  const handleApiErrorWithConflictReload = async (error, defaultMsg) => {
    const apiErr = error?.response?.data
    const code = apiErr?.code || error?.code
    const status = error?.response?.status || error?.status
    if (code === 'DATA_CONFLICT' || status === 409) {
      toast.error(
        apiErr?.message ||
          'Đơn hàng đã thay đổi trạng thái. Đang tải lại dữ liệu...'
      )
      loadBookings()
      notifyNavBadgesRefresh()
      return
    }
    toast.error(apiErr?.message || error?.message || defaultMsg)
  }

  const handleAcceptBooking = async (booking) => {
    setProcessingId(booking.id)
    try {
      const res = await acceptProviderBooking(booking.id, {
        version: booking.version,
      })
      toast.success(res.message || 'Đã chấp nhận đơn đặt lịch.')
      loadBookings()
      notifyNavBadgesRefresh()
    } catch (error) {
      await handleApiErrorWithConflictReload(
        error,
        'Không thể chấp nhận đơn đặt lịch.'
      )
    } finally {
      setProcessingId(null)
    }
  }

  const handleConfirmReject = async (bookingId, { reason, version }) => {
    setProcessingId(bookingId)
    try {
      const res = await rejectProviderBooking(bookingId, { reason, version })
      setRejectingBooking(null)
      toast.success(res.message || 'Đã từ chối đơn đặt lịch.')
      loadBookings()
      notifyNavBadgesRefresh()
    } catch (error) {
      await handleApiErrorWithConflictReload(
        error,
        'Không thể từ chối đơn đặt lịch.'
      )
    } finally {
      setProcessingId(null)
    }
  }

  const handleConfirmCancel = async (bookingId, { reason, version }) => {
    setProcessingId(bookingId)
    try {
      const res = await cancelProviderBooking(bookingId, { reason, version })
      setCancellingBooking(null)
      toast.success(res.message || 'Đã hủy đơn đặt lịch.')
      loadBookings()
      notifyNavBadgesRefresh()
    } catch (error) {
      await handleApiErrorWithConflictReload(
        error,
        'Không thể hủy đơn đặt lịch.'
      )
    } finally {
      setProcessingId(null)
    }
  }

  const handleConfirmServiceAction = async (
    bookingId,
    mode,
    { note, version }
  ) => {
    setProcessingId(bookingId)
    try {
      const res =
        mode === 'START'
          ? await startProviderService(bookingId, { note, version })
          : await completeProviderService(bookingId, { note, version })
      setServiceActionTarget(null)
      toast.success(
        res.message ||
          (mode === 'START'
            ? 'Đã bắt đầu thực hiện dịch vụ.'
            : 'Đã hoàn thành dịch vụ.')
      )
      loadBookings()
      notifyNavBadgesRefresh()
    } catch (error) {
      await handleApiErrorWithConflictReload(
        error,
        mode === 'START'
          ? 'Không thể bắt đầu dịch vụ.'
          : 'Không thể hoàn thành dịch vụ.'
      )
    } finally {
      setProcessingId(null)
    }
  }

  const bookings = pageData.items || []

  return (
    <div className="max-w-7xl mx-auto space-y-6 font-sans">
      <div className="nestify-section-enter">
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
          Quản lý đơn đặt lịch
        </h1>
        <p className="text-sm text-neutral-500 mt-1">
          Theo dõi yêu cầu mới từ khách hàng, xác nhận lịch hẹn và cập nhật tiến độ thực hiện.
        </p>
      </div>

      <div className="nestify-card nestify-section-enter p-4 sm:p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_FILTER_TABS.map((tab) => {
              const active = statusFilter === tab.key
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => handleStatusChange(tab.key)}
                  className={`h-9 px-3.5 rounded-xl text-xs font-semibold transition-colors duration-150 shrink-0 cursor-pointer ${
                    active
                      ? 'bg-primary-600 text-white shadow-[0_6px_14px_-6px_rgba(17,99,237,0.45)]'
                      : 'bg-white border border-[#dce7f5] text-neutral-600 hover:bg-[#f4f8ff] hover:text-primary-700'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div className="w-full xl:w-72 shrink-0">
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Tìm mã đơn, dịch vụ, khách..."
              leftIcon={<Search className="w-4 h-4" />}
            />
          </div>
        </div>
      </div>

      {errorMessage ? (
        <div className="nestify-card p-10 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
          <p className="text-sm text-neutral-700">{errorMessage}</p>
          <Button type="button" variant="secondary" size="sm" onClick={loadBookings}>
            Thử lại
          </Button>
        </div>
      ) : isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-36 nestify-card animate-pulse"
            />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="nestify-card nestify-section-enter">
          <EmptyState
            title="Chưa có đơn đặt lịch phù hợp"
            description="Các yêu cầu đặt dịch vụ từ khách hàng sẽ xuất hiện tại đây."
          />
        </div>
      ) : (
        <div className="space-y-4 nestify-section-enter" style={{ animationDelay: '50ms' }}>
          {bookings.map((booking) => {
            const isBusy = processingId === booking.id
            const requestCountdown =
              booking.status === BOOKING_STATUS.PENDING_PROVIDER
                ? getCountdownMeta(
                    booking.requestExpiresAt,
                    nowMs,
                    'Còn lại để phản hồi',
                    'Đã hết hạn phản hồi'
                  )
                : null

            const isTooEarlyToStart =
              booking.status === BOOKING_STATUS.CONFIRMED &&
              booking.startsAt &&
              nowMs < new Date(booking.startsAt).getTime()

            const canCancelAccepted =
              booking.status === BOOKING_STATUS.PENDING_DEPOSIT ||
              booking.status === BOOKING_STATUS.CONFIRMED

            return (
              <article
                key={booking.id}
                className="nestify-card-interactive p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-xs font-semibold text-neutral-500 tabular-nums">
                        {booking.bookingCode}
                      </span>
                      <StatusBadge status={booking.status} />
                    </div>
                    <h2 className="text-base font-bold text-ink">
                      {booking.serviceTitle}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600 pt-0.5">
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Calendar className="w-3.5 h-3.5 text-primary-600 shrink-0" />
                        {formatDateTimeVi(booking.startsAt)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-primary-500/75 shrink-0" />
                        {booking.recipientName || '—'}
                        {booking.city ? ` · ${booking.city}` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="sm:text-right shrink-0">
                    <p className="text-xs text-neutral-500">Giá trị đơn</p>
                    <p className="text-lg font-bold text-ink tabular-nums">
                      {formatVnd(booking.totalAmountVnd)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pt-3.5 border-t border-[#edf3fc]">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {requestCountdown && (
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold tabular-nums ${
                          requestCountdown.expired
                            ? 'text-red-600'
                            : 'text-amber-700'
                        }`}
                      >
                        <Timer className="w-3.5 h-3.5" />
                        {requestCountdown.text}
                      </span>
                    )}

                    {booking.status === BOOKING_STATUS.CONFIRMED &&
                      isTooEarlyToStart && (
                        <span className="inline-flex items-center gap-1.5 text-primary-700 font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          Chờ tới giờ hẹn để bắt đầu
                        </span>
                      )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link
                      to={`/provider/messages?bookingId=${booking.id}`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-neutral-700 hover:bg-[#f4f8ff] hover:text-primary-700 transition-colors"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>Nhắn tin</span>
                    </Link>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      leftIcon={<Eye className="w-4 h-4" />}
                      onClick={() => setDetailBooking(booking)}
                    >
                      Chi tiết
                    </Button>

                    {booking.status === BOOKING_STATUS.PENDING_PROVIDER && (
                      <>
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          leftIcon={<XCircle className="w-4 h-4" />}
                          disabled={
                            isBusy || Boolean(requestCountdown?.expired)
                          }
                          onClick={() => setRejectingBooking(booking)}
                        >
                          Từ chối
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          leftIcon={<Check className="w-4 h-4" />}
                          isLoading={isBusy}
                          disabled={Boolean(requestCountdown?.expired)}
                          onClick={() => handleAcceptBooking(booking)}
                        >
                          Chấp nhận
                        </Button>
                      </>
                    )}

                    {canCancelAccepted && (
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        leftIcon={<Ban className="w-4 h-4" />}
                        disabled={isBusy}
                        onClick={() => setCancellingBooking(booking)}
                      >
                        Hủy đơn
                      </Button>
                    )}

                    {booking.status === BOOKING_STATUS.CONFIRMED && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        leftIcon={<Play className="w-4 h-4" />}
                        disabled={isBusy || Boolean(isTooEarlyToStart)}
                        onClick={() =>
                          setServiceActionTarget({ booking, mode: 'START' })
                        }
                      >
                        Bắt đầu
                      </Button>
                    )}

                    {booking.status === BOOKING_STATUS.IN_PROGRESS && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        leftIcon={<CheckCircle2 className="w-4 h-4" />}
                        disabled={isBusy}
                        onClick={() =>
                          setServiceActionTarget({ booking, mode: 'COMPLETE' })
                        }
                      >
                        Hoàn thành
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            )
          })}

          <div className="nestify-card overflow-hidden">
            <Pagination
              page={pageData.page}
              size={pageData.size}
              totalElements={pageData.totalElements}
              totalPages={pageData.totalPages}
              onPageChange={(nextPage) => setCurrentPage(nextPage)}
            />
          </div>
        </div>
      )}

      <RejectBookingModal
        isOpen={Boolean(rejectingBooking)}
        booking={rejectingBooking}
        onClose={() => setRejectingBooking(null)}
        onConfirmReject={handleConfirmReject}
      />

      <ProviderCancelBookingModal
        isOpen={Boolean(cancellingBooking)}
        booking={cancellingBooking}
        onClose={() => setCancellingBooking(null)}
        onConfirmCancel={handleConfirmCancel}
      />

      <ServiceActionModal
        isOpen={Boolean(serviceActionTarget)}
        booking={serviceActionTarget?.booking || null}
        actionType={serviceActionTarget?.mode || 'START'}
        onClose={() => setServiceActionTarget(null)}
        onConfirmAction={(bookingId, payload) =>
          handleConfirmServiceAction(
            bookingId,
            serviceActionTarget?.mode || 'START',
            payload
          )
        }
      />

      <ProviderBookingDetailModal
        isOpen={Boolean(detailBooking)}
        booking={detailBooking}
        nowMs={nowMs}
        onClose={() => setDetailBooking(null)}
        onAccept={handleAcceptBooking}
        onOpenReject={(target) => setRejectingBooking(target)}
        onOpenCancel={(target) => setCancellingBooking(target)}
        onOpenStart={(target) =>
          setServiceActionTarget({ booking: target, mode: 'START' })
        }
        onOpenComplete={(target) =>
          setServiceActionTarget({ booking: target, mode: 'COMPLETE' })
        }
      />
    </div>
  )
}

export default ProviderBookingsPage
