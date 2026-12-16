import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  CheckCircle2,
  XCircle,
  Clock,
  ClipboardList,
  Wrench,
  CalendarClock,
  Wallet,
  Star,
  MessageSquare,
  Store,
  ArrowRight,
  Calendar,
  MapPin,
  Plus,
} from 'lucide-react'

import { useAuthStore } from '../../features/auth/authStore'
import { getMe } from '../../features/auth/api'
import { getMyProviderProfile } from '../../features/provider/api'
import { getMyProviderBookings } from '../../features/booking/api'
import { getProviderEarningsSummary } from '../../features/provider/earningsApi'
import { getMyServicesPage } from '../../features/catalog/api'
import { getProviderReviewSummary } from '../../features/review/providerReviewApi'
import { BOOKING_STATUS } from '../../constants/status'
import { StatusText } from '../../components/ui/StatusText'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { formatDateTimeVi } from '../../lib/date'

const ACCOUNT_STATUS_META = {
  ACTIVE: {
    label: 'Đang hoạt động',
    tone: 'success',
    icon: CheckCircle2,
  },
  SUSPENDED: {
    label: 'Tạm khóa',
    tone: 'danger',
    icon: XCircle,
  },
  PENDING_VERIFICATION: {
    label: 'Chờ xác thực',
    tone: 'warning',
    icon: Clock,
  },
}

const formatVnd = (amount) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(amount || 0))} đ`

export const ProviderDashboardPage = () => {
  const { account } = useAuthStore()
  const [meData, setMeData] = useState(null)
  const [providerProfile, setProviderProfile] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [metrics, setMetrics] = useState({
    pendingCount: 0,
    activeCount: 0,
    paidVnd: 0,
    expectedVnd: 0,
    publishedServicesCount: 0,
    averageRating: 0,
    totalReviews: 0,
  })
  const [recentBookings, setRecentBookings] = useState([])

  useEffect(() => {
    let isMounted = true

    const loadDashboard = async () => {
      const [
        meRes,
        profileRes,
        pendingRes,
        confirmedRes,
        inProgressRes,
        recentRes,
        earningsRes,
        servicesRes,
        reviewsRes,
      ] = await Promise.allSettled([
        getMe(),
        getMyProviderProfile(),
        getMyProviderBookings({
          status: BOOKING_STATUS.PENDING_PROVIDER,
          page: 0,
          size: 1,
        }),
        getMyProviderBookings({
          status: BOOKING_STATUS.CONFIRMED,
          page: 0,
          size: 1,
        }),
        getMyProviderBookings({
          status: BOOKING_STATUS.IN_PROGRESS,
          page: 0,
          size: 1,
        }),
        getMyProviderBookings({ status: 'ALL', page: 0, size: 5 }),
        getProviderEarningsSummary(),
        getMyServicesPage({ status: 'PUBLISHED', page: 0, size: 1 }),
        getProviderReviewSummary(),
      ])

      if (!isMounted) return

      if (meRes.status === 'fulfilled' && meRes.value) {
        setMeData(meRes.value)
      }
      if (profileRes.status === 'fulfilled' && profileRes.value?.data) {
        setProviderProfile(profileRes.value.data)
      }

      const pendingCount =
        pendingRes.status === 'fulfilled'
          ? Number(pendingRes.value?.pageData?.totalElements ?? 0)
          : 0
      const confirmedCount =
        confirmedRes.status === 'fulfilled'
          ? Number(confirmedRes.value?.pageData?.totalElements ?? 0)
          : 0
      const inProgressCount =
        inProgressRes.status === 'fulfilled'
          ? Number(inProgressRes.value?.pageData?.totalElements ?? 0)
          : 0
      const earnings =
        earningsRes.status === 'fulfilled' ? earningsRes.value : null
      const publishedServicesCount =
        servicesRes.status === 'fulfilled'
          ? Number(servicesRes.value?.pageData?.totalElements ?? 0)
          : 0
      const reviewSummary =
        reviewsRes.status === 'fulfilled' ? reviewsRes.value : null

      setMetrics({
        pendingCount,
        activeCount: confirmedCount + inProgressCount,
        paidVnd: Number(earnings?.paidVnd ?? 0),
        expectedVnd: Number(earnings?.expectedVnd ?? 0),
        publishedServicesCount,
        averageRating: Number(reviewSummary?.averageRating ?? 0),
        totalReviews: Number(reviewSummary?.totalReviews ?? 0),
      })

      if (recentRes.status === 'fulfilled') {
        setRecentBookings(recentRes.value?.pageData?.items || [])
      }

      setIsLoading(false)
    }

    loadDashboard()
    return () => {
      isMounted = false
    }
  }, [])

  const currentAccount = meData || account
  const statusInfo = ACCOUNT_STATUS_META[currentAccount?.status] || {
    label: 'Đang cập nhật',
    tone: 'neutral',
    icon: Clock,
  }
  const businessTitle =
    providerProfile?.businessName ||
    currentAccount?.displayName ||
    'Đối tác dịch vụ'
  const initialLetter = businessTitle.trim().charAt(0).toUpperCase()

  const shortcutRows = [
    {
      to: '/provider/bookings',
      label: 'Quản lý đơn đặt lịch',
      desc: 'Xác nhận yêu cầu mới và cập nhật tiến độ',
      icon: ClipboardList,
      badge: metrics.pendingCount,
    },
    {
      to: '/provider/services',
      label: 'Gói dịch vụ đang bán',
      desc: `${metrics.publishedServicesCount} gói đang hiển thị cho khách hàng`,
      icon: Wrench,
    },
    {
      to: '/provider/availability',
      label: 'Lịch làm việc',
      desc: 'Thiết lập khung giờ nhận đơn và ngày bận',
      icon: CalendarClock,
    },
    {
      to: '/provider/earnings',
      label: 'Thu nhập & Ngân hàng',
      desc: 'Xem đối soát đơn và lịch sử chuyển khoản',
      icon: Wallet,
    },
    {
      to: '/provider/messages',
      label: 'Tin nhắn khách hàng',
      desc: 'Trao đổi trực tiếp về yêu cầu và lịch hẹn',
      icon: MessageSquare,
    },
    {
      to: '/provider/profile',
      label: 'Hồ sơ cơ sở',
      desc: 'Cập nhật tên, khu vực và ảnh đại diện',
      icon: Store,
    },
  ]

  return (
    <div className="max-w-7xl mx-auto space-y-6 font-sans">
      {/* Header Banner đối tác */}
      <section className="nestify-card nestify-section-enter p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="flex items-start sm:items-center gap-4 min-w-0">
          {providerProfile?.logoUrl ? (
            <img
              src={providerProfile.logoUrl}
              alt={businessTitle}
              className="w-14 h-14 rounded-2xl object-cover border border-[#dce7f5] shrink-0 bg-white"
            />
          ) : (
            <div className="nestify-icon-tile w-14 h-14 flex items-center justify-center font-display text-xl font-bold shrink-0">
              {initialLetter}
            </div>
          )}

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-ink truncate">
                {businessTitle}
              </h1>
              <StatusText
                icon={statusInfo.icon}
                label={statusInfo.label}
                tone={statusInfo.tone}
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-500">
              {providerProfile?.city && (
                <span className="inline-flex items-center gap-1 text-neutral-600 font-medium">
                  <MapPin className="w-3.5 h-3.5 text-primary-500" />
                  {providerProfile.city}
                </span>
              )}
              <span>{currentAccount?.email || '—'}</span>
              {currentAccount?.phone && (
                <span className="tabular-nums">{currentAccount.phone}</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/provider/availability"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#dce7f5] bg-white px-4 text-sm font-semibold text-ink hover:bg-[#f4f8ff] hover:text-primary-700 transition-colors"
          >
            <CalendarClock className="w-4 h-4 text-primary-600" />
            <span>Mở lịch làm việc</span>
          </Link>
          <Link
            to="/provider/services"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 text-sm font-semibold text-white shadow-[0_8px_18px_-8px_rgba(17,99,237,0.5)] hover:bg-primary-700 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Gói dịch vụ</span>
          </Link>
        </div>
      </section>

      {/* Thanh 4 chỉ số vận hành đồng nhất — rõ ràng, không màu mè */}
      <section
        aria-label="Chỉ số vận hành đối tác"
        className="nestify-card nestify-section-enter overflow-hidden"
        style={{ animationDelay: '40ms' }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#edf3fc]">
          <Link
            to="/provider/bookings?status=PENDING_PROVIDER"
            className="group p-5 sm:p-6 hover:bg-[#f8fbff] transition-colors space-y-1.5"
          >
            <p className="text-xs font-medium text-neutral-500">
              Đơn chờ xác nhận
            </p>
            <p
              className={`font-display text-2xl font-bold tabular-nums ${
                metrics.pendingCount > 0 ? 'text-primary-600' : 'text-ink'
              }`}
            >
              {isLoading ? '—' : metrics.pendingCount}
            </p>
            <p className="text-xs text-neutral-500">
              {metrics.pendingCount > 0
                ? 'Cần phản hồi để giữ lịch hẹn'
                : 'Chưa có yêu cầu chờ duyệt'}
            </p>
          </Link>

          <Link
            to="/provider/bookings?status=CONFIRMED"
            className="group p-5 sm:p-6 hover:bg-[#f8fbff] transition-colors space-y-1.5"
          >
            <p className="text-xs font-medium text-neutral-500">
              Đơn sắp tới / đang làm
            </p>
            <p className="font-display text-2xl font-bold text-ink tabular-nums">
              {isLoading ? '—' : metrics.activeCount}
            </p>
            <p className="text-xs text-neutral-500">
              Đã đặt cọc & sẵn sàng thực hiện
            </p>
          </Link>

          <Link
            to="/provider/earnings"
            className="group p-5 sm:p-6 hover:bg-[#f8fbff] transition-colors space-y-1.5"
          >
            <p className="text-xs font-medium text-neutral-500">
              Thu nhập đã nhận
            </p>
            <p className="font-display text-2xl font-bold text-ink tabular-nums">
              {isLoading ? '—' : formatVnd(metrics.paidVnd)}
            </p>
            <p className="text-xs text-neutral-500 tabular-nums">
              Dự kiến: {isLoading ? '—' : formatVnd(metrics.expectedVnd)}
            </p>
          </Link>

          <Link
            to="/provider/reviews"
            className="group p-5 sm:p-6 hover:bg-[#f8fbff] transition-colors space-y-1.5"
          >
            <p className="text-xs font-medium text-neutral-500">
              Đánh giá khách hàng
            </p>
            <div className="flex items-baseline gap-1.5">
              <p className="font-display text-2xl font-bold text-ink tabular-nums">
                {isLoading
                  ? '—'
                  : metrics.totalReviews > 0
                    ? metrics.averageRating.toFixed(1)
                    : '—'}
              </p>
              {!isLoading && metrics.totalReviews > 0 && (
                <Star className="w-4 h-4 fill-amber-400 text-amber-400 self-center" />
              )}
            </div>
            <p className="text-xs text-neutral-500 tabular-nums">
              {isLoading
                ? 'Đang tải...'
                : `${metrics.totalReviews} lượt đánh giá · ${metrics.publishedServicesCount} gói đang bán`}
            </p>
          </Link>
        </div>
      </section>

      {/* Bố cục 2 cột không đối xứng: Đơn đặt lịch mới nhất + Lối tắt vận hành */}
      <div
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start nestify-section-enter"
        style={{ animationDelay: '80ms' }}
      >
        {/* Cột trái: Đơn đặt lịch mới nhất */}
        <section className="lg:col-span-7 nestify-card overflow-hidden">
          <div className="px-6 py-4 border-b border-[#edf3fc] flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-ink">
              Đơn đặt lịch mới nhất
            </h2>
            <Link
              to="/provider/bookings"
              className="group inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:text-primary-900 transition-colors"
            >
              <span>Xem tất cả</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </div>

          {isLoading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-16 rounded-xl bg-[#f4f8ff] animate-pulse"
                />
              ))}
            </div>
          ) : recentBookings.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="nestify-icon-tile mx-auto w-12 h-12 flex items-center justify-center">
                <ClipboardList className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-ink">
                  Chưa có đơn đặt lịch nào
                </p>
                <p className="text-xs text-neutral-500 max-w-sm mx-auto leading-relaxed">
                  Hãy đảm bảo bạn đã mở bán ít nhất một gói dịch vụ và bật khung giờ rảnh để khách hàng có thể đặt lịch.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <Link
                  to="/provider/services"
                  className="inline-flex h-9 items-center justify-center rounded-xl bg-primary-600 px-4 text-xs font-semibold text-white hover:bg-primary-700 transition-colors"
                >
                  Tạo gói dịch vụ
                </Link>
                <Link
                  to="/provider/availability"
                  className="inline-flex h-9 items-center justify-center rounded-xl border border-[#dce7f5] bg-white px-4 text-xs font-semibold text-ink hover:bg-[#f4f8ff] transition-colors"
                >
                  Cài đặt lịch làm việc
                </Link>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#edf3fc]">
              {recentBookings.map((booking) => (
                <Link
                  key={booking.id}
                  to={`/provider/bookings?status=${booking.status}`}
                  className="group flex items-center justify-between gap-4 px-6 py-4 hover:bg-[#f8fbff] transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-neutral-500 tabular-nums">
                        {booking.bookingCode}
                      </span>
                      <StatusBadge status={booking.status} />
                    </div>
                    <p className="text-sm font-bold text-ink truncate group-hover:text-primary-700 transition-colors">
                      {booking.serviceTitle}
                    </p>
                    <p className="text-xs text-neutral-500 flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-primary-500" />
                        {formatDateTimeVi(booking.startsAt)}
                      </span>
                      {booking.recipientName && (
                        <span>Khách: {booking.recipientName}</span>
                      )}
                    </p>
                  </div>

                  <div className="text-right shrink-0 flex items-center gap-2.5">
                    <span className="text-sm font-bold text-ink tabular-nums whitespace-nowrap">
                      {formatVnd(booking.totalAmountVnd)}
                    </span>
                    <ArrowRight className="w-4 h-4 text-neutral-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary-600" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Cột phải: Lối tắt vận hành gọn gàng */}
        <section className="lg:col-span-5 nestify-card overflow-hidden">
          <div className="px-6 py-4 border-b border-[#edf3fc]">
            <h2 className="text-sm font-bold text-ink">Lối tắt vận hành</h2>
          </div>

          <div className="divide-y divide-[#edf3fc]">
            {shortcutRows.map(({ to, label, desc, icon: Icon, badge }) => (
              <Link
                key={to}
                to={to}
                className="group flex items-center gap-3.5 px-5 py-3.5 hover:bg-[#f8fbff] transition-colors"
              >
                <span className="nestify-icon-tile w-10 h-10 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-ink group-hover:text-primary-700 transition-colors truncate">
                      {label}
                    </p>
                    {Number(badge || 0) > 0 && (
                      <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold tabular-nums shrink-0">
                        {badge > 99 ? '99+' : badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-500 truncate mt-0.5">
                    {desc}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-neutral-400 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary-600" />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}

export default ProviderDashboardPage
