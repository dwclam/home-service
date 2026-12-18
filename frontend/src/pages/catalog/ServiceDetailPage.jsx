import { useState, useEffect, useMemo } from 'react'
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom'
import {
  MapPin,
  Clock,
  Star,
  CheckCircle2,
  Building,
  ShieldCheck,
  ArrowRight,
  CalendarCheck,
  ChevronRight,
  MessageCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getCustomerServiceDetail,
  getCustomerServiceAvailableSlots,
  formatDurationVi,
} from '../../features/catalog/customerCatalogApi'
import { ServiceReviewsSection } from '../../features/catalog/components/ServiceReviewsSection'
import { FavoriteButton } from '../../features/favorites/components/FavoriteButton'
import { openCustomerConversation } from '../../features/chat/customerChatApi'
import { useAuthStore } from '../../features/auth/authStore'
import { ROLES } from '../../constants/roles'
import { Button } from '../../components/ui/Button'
import { StatusText } from '../../components/ui/StatusText'
import {
  SpotlightCard,
  CountUpVnd,
} from '../../components/motion/MotionPrimitives'
import { formatWeekdayAndDayMonthVi } from '../../lib/date'

export const ServiceDetailPage = () => {
  const { serviceId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { isAuthenticated, account } = useAuthStore()

  const [service, setService] = useState(null)
  const [availabilityData, setAvailabilityData] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [selectedImageIndex, setSelectedImageIndex] = useState(0)
  const [failedImageUrls, setFailedImageUrls] = useState({})
  const [failedProviderLogoUrl, setFailedProviderLogoUrl] = useState('')
  const [isOpeningChat, setIsOpeningChat] = useState(false)

  // Mốc thời gian hiện tại
  const [currentTimestamp] = useState(() => Date.now())

  // State chọn lịch rảnh (UC38)
  const [selectedDate, setSelectedDate] = useState('')
  const [selectedTime, setSelectedTime] = useState('')

  // Tải thông tin chi tiết dịch vụ và lịch rảnh công khai (mở cho cả khách chưa đăng nhập)
  useEffect(() => {
    let isMounted = true

    Promise.resolve().then(() => {
      if (isMounted) {
        setIsLoading(true)
      }
    })

    Promise.all([
      getCustomerServiceDetail(serviceId),
      getCustomerServiceAvailableSlots(serviceId),
    ])
      .then(([svc, avail]) => {
        if (!isMounted) return
        setService(svc)
        setAvailabilityData(avail)
      })
      .catch((err) => {
        if (!isMounted) return
        console.warn('Lỗi lấy dữ liệu dịch vụ:', err)
        toast.error('Không thể tải chi tiết dịch vụ.')
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [serviceId])

  // Nhóm các khoảng rảnh availableSlots theo ngày (YYYY-MM-DD theo giờ địa phương)
  const slotsByDate = useMemo(() => {
    if (!availabilityData?.availableSlots) return {}
    const grouped = {}

    availabilityData.availableSlots.forEach((slot) => {
      try {
        const startDate = new Date(slot.startsAt)
        const y = startDate.getFullYear()
        const m = String(startDate.getMonth() + 1).padStart(2, '0')
        const d = String(startDate.getDate()).padStart(2, '0')
        const dateKey = `${y}-${m}-${d}`

        if (!grouped[dateKey]) {
          grouped[dateKey] = []
        }
        grouped[dateKey].push(slot)
      } catch (e) {
        console.warn('Invalid slot date:', e)
      }
    })

    return grouped
  }, [availabilityData])

  // Danh sách các ngày có lịch rảnh
  const availableDateKeys = useMemo(() => {
    return Object.keys(slotsByDate).sort()
  }, [slotsByDate])

  // Ngày đang chọn (mặc định ngày đầu tiên nếu chưa chọn)
  const activeDate = selectedDate || availableDateKeys[0] || ''

  // Tách các mốc giờ bắt đầu hợp lệ cho ngày đang chọn:
  // startsAt <= T <= endsAt - durationMinutes và T >= now + 60 phút
  const validStartTimesForSelectedDate = useMemo(() => {
    if (!activeDate || !slotsByDate[activeDate] || !service) return []
    const duration = service.durationMinutes || 60
    const minAllowedTime = currentTimestamp + 60 * 60 * 1000 // Quy tắc lead-time MD01: >= 60 phút
    const times = new Set()

    slotsByDate[activeDate].forEach((range) => {
      const rangeStart = new Date(range.startsAt).getTime()
      const rangeEnd = new Date(range.endsAt).getTime()
      const maxStart = rangeEnd - duration * 60 * 1000

      if (maxStart >= rangeStart) {
        // Bước nhảy mỗi 30 phút (1.800.000 ms)
        for (let t = rangeStart; t <= maxStart; t += 30 * 60 * 1000) {
          if (t >= minAllowedTime) {
            const dateObj = new Date(t)
            const hours = String(dateObj.getHours()).padStart(2, '0')
            const mins = String(dateObj.getMinutes()).padStart(2, '0')
            times.add(`${hours}:${mins}`)
          }
        }
      }
    })

    return Array.from(times).sort()
  }, [activeDate, slotsByDate, service, currentTimestamp])

  // Tính toán chi phí dự kiến
  const pricing = useMemo(() => {
    const total = service?.basePriceVnd || 0
    const deposit = Math.round((total * 30) / 100)
    const balance = total - deposit
    return { total, deposit, balance }
  }, [service])

  // Điều hướng sang trang Đặt lịch với thông tin đã chọn (nếu khách chưa đăng nhập -> chuyển sang /login giữ nguyên lịch vừa chọn)
  const handleProceedToBooking = () => {
    if (!activeDate || !selectedTime) {
      toast.error('Vui lòng chọn ngày và khung giờ bạn muốn đặt lịch.')
      return
    }

    const startsAtParam = `${activeDate}T${selectedTime}:00`
    const bookingSearch = `?serviceId=${service.id || service.serviceId}&startsAt=${encodeURIComponent(
      startsAtParam
    )}&date=${activeDate}&time=${selectedTime}`

    if (!isAuthenticated) {
      navigate('/login', {
        state: {
          from: {
            pathname: '/booking/new',
            search: bookingSearch,
          },
        },
      })
      return
    }

    navigate(`/booking/new${bookingSearch}`)
  }

  const handleOpenChatWithProvider = async () => {
    const targetProviderId = service?.providerId
    if (!targetProviderId) return
    if (!isAuthenticated) {
      navigate('/login', { state: { from: location } })
      return
    }
    if (account?.accountType !== ROLES.CUSTOMER) {
      toast.error('Chỉ tài khoản Khách hàng mới có thể nhắn tin trực tiếp với nhà cung cấp.')
      return
    }
    setIsOpeningChat(true)
    try {
      const conversation = await openCustomerConversation({
        providerId: targetProviderId,
      })
      navigate(`/customer/messages/${conversation.id}`)
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể mở cuộc trò chuyện lúc này.'
      )
    } finally {
      setIsOpeningChat(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center py-24 font-sans">
        <p className="text-sm text-neutral-500">Đang tải thông tin dịch vụ...</p>
      </div>
    )
  }

  if (!service) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-20 px-4 font-sans text-center">
        <div className="nestify-card nestify-section-enter max-w-md w-full p-8 space-y-4">
          <h2 className="text-xl font-bold font-display text-ink">
            Không tìm thấy dịch vụ
          </h2>
          <p className="text-sm text-neutral-600">
            Dịch vụ không tồn tại hoặc đã tạm dừng phục vụ. Vui lòng quay lại danh sách dịch vụ.
          </p>
          <Button
            type="button"
            variant="primary"
            onClick={() => navigate('/services')}
          >
            Khám phá dịch vụ khác
          </Button>
        </div>
      </div>
    )
  }

  const rawImages =
    Array.isArray(service.images) && service.images.length > 0
      ? service.images.filter((img) => Boolean(img?.imageUrl))
      : service.image
        ? [{ id: 'primary', imageUrl: service.image }]
        : []
  const visibleImages = rawImages.filter(
    (img) => !failedImageUrls[img.imageUrl]
  )
  const currentImage = visibleImages[selectedImageIndex] || visibleImages[0] || null
  const providerLogoSrc =
    service.providerLogoUrl || service.provider?.logoUrl || ''
  const showProviderLogo =
    Boolean(providerLogoSrc) && failedProviderLogoUrl !== providerLogoSrc
  const providerInitial = (service.providerName || 'N')
    .trim()
    .charAt(0)
    .toUpperCase()
  const activeDateInfo = activeDate ? formatWeekdayAndDayMonthVi(activeDate) : null

  return (
    <div className="flex-1 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Breadcrumb Navigation */}
        <nav aria-label="Breadcrumb" className="nestify-section-enter flex items-center gap-2 text-xs text-neutral-500 flex-wrap">
          <Link to="/" className="hover:text-primary-600 transition-colors">
            Trang chủ
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
          <Link to="/services" className="hover:text-primary-600 transition-colors">
            Dịch vụ
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
          <Link
            to={`/services?categoryId=${service.categoryId}`}
            className="hover:text-primary-600 transition-colors font-medium text-ink"
          >
            {service.categoryName}
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
          <span className="text-neutral-400 truncate max-w-xs">{service.title}</span>
        </nav>

        {/* 2-Column Detail Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Cột trái (7 cols) — Chi tiết dịch vụ & NCC */}
          <div className="lg:col-span-7 space-y-6 nestify-section-enter">
            {/* Gallery ảnh dịch vụ với crossfade mượt (chỉ hiển thị khi có ảnh thật hợp lệ) */}
            {currentImage && (
              <div className="nestify-card p-4 space-y-3">
                <div className="relative h-72 sm:h-96 rounded-[6px] overflow-hidden bg-[#f4f8ff] ring-1 ring-[#e1ebf7]">
                  <img
                    key={currentImage.imageUrl}
                    src={currentImage.imageUrl}
                    alt={service.title}
                    onError={() =>
                      setFailedImageUrls((prev) => ({
                        ...prev,
                        [currentImage.imageUrl]: true,
                      }))
                    }
                    className="nestify-photo-enter w-full h-full object-cover"
                  />
                </div>

                {/* Thumbnails nếu có nhiều ảnh */}
                {visibleImages.length > 1 && (
                  <div className="flex gap-2.5 overflow-x-auto pb-1">
                    {visibleImages.map((img, idx) => (
                      <button
                        key={img.id || idx}
                        type="button"
                        onClick={() => setSelectedImageIndex(idx)}
                        aria-label={`Xem ảnh ${idx + 1}`}
                        className={`relative w-20 h-16 rounded-[6px] overflow-hidden border-2 transition-[border-color,opacity,transform] duration-200 shrink-0 cursor-pointer hover:-translate-y-0.5 ${
                          selectedImageIndex === idx
                            ? 'border-primary-600 shadow-sm opacity-100'
                            : 'border-transparent opacity-65 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={img.imageUrl}
                          alt=""
                          onError={() =>
                            setFailedImageUrls((prev) => ({
                              ...prev,
                              [img.imageUrl]: true,
                            }))
                          }
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Thông tin tiêu đề & Mô tả */}
            <SpotlightCard interactive={false} topAccent className="p-6 sm:p-7 space-y-5">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-2 min-w-0">
                    <span className="inline-block text-xs font-semibold uppercase tracking-wide text-primary-600">
                      {service.categoryName || 'Dịch vụ'}
                    </span>
                    <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-[-0.02em] text-ink leading-tight">
                      {service.title}
                    </h1>
                  </div>
                  <FavoriteButton
                    type="service"
                    itemId={service.id || service.serviceId}
                    variant="button"
                    className="shrink-0"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-neutral-500">
                  {Number(service.reviewCount || 0) > 0 && service.averageRating != null && (
                    <a
                      href="#service-reviews"
                      className="inline-flex items-center gap-1 text-ink hover:text-primary-700 transition-colors tabular-nums"
                    >
                      <Star className="w-4 h-4 fill-amber-400 text-amber-400 shrink-0" />
                      <strong className="font-bold">
                        {Number(service.averageRating).toFixed(1)}
                      </strong>
                      <span className="text-neutral-500 underline underline-offset-2">
                        ({service.reviewCount} đánh giá)
                      </span>
                    </a>
                  )}
                  {Number(service.completedBookingCount || 0) > 0 && (
                    <span className="inline-flex items-center gap-1.5 tabular-nums text-emerald-700 font-medium">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{service.completedBookingCount} đơn hoàn thành</span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-primary-500/80" />
                    <span>Khu vực: <strong className="text-ink">{service.providerCity || 'Toàn quốc'}</strong></span>
                  </span>
                  {service.durationMinutes > 0 && (
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Clock className="w-4 h-4 text-primary-500/80" />
                      <span>
                        Thời lượng dự kiến:{' '}
                        <strong className="text-ink">
                          {formatDurationVi(service.durationMinutes)}
                        </strong>
                      </span>
                    </span>
                  )}
                </div>
              </div>

              {/* Mô tả dịch vụ */}
              <div className="border-t border-[#edf3fc] pt-5 space-y-2.5">
                <h2 className="font-display font-bold text-base text-ink">
                  Mô tả dịch vụ
                </h2>
                <p className="text-sm text-neutral-600 leading-relaxed whitespace-pre-line">
                  {service.description}
                </p>
              </div>
            </SpotlightCard>

            {/* Thẻ Hồ sơ Nhà cung cấp công khai (UC07 + UC13 link) */}
            <SpotlightCard interactive={false} topAccent className="p-6 sm:p-7 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-[#edf3fc] pb-3.5">
                <h3 className="font-display font-bold text-base text-ink flex items-center gap-2.5">
                  <span className="nestify-icon-tile flex h-8 w-8 items-center justify-center">
                    <Building className="w-4 h-4 shrink-0" />
                  </span>
                  <span>Đơn vị cung cấp dịch vụ</span>
                </h3>
                <StatusText icon={ShieldCheck} label="Đối tác xác thực" tone="success" />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-[6px] overflow-hidden bg-primary-600 text-white font-display font-semibold text-base flex items-center justify-center shrink-0 ring-1 ring-[#dce7f5]">
                    {showProviderLogo ? (
                      <img
                        src={providerLogoSrc}
                        alt={service.providerName || 'Logo nhà cung cấp'}
                        onError={() => setFailedProviderLogoUrl(providerLogoSrc)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      providerInitial
                    )}
                  </div>

                  <div className="space-y-1 min-w-0">
                    <h4 className="font-bold text-ink text-base truncate">
                      {service.providerName}
                    </h4>
                    <p className="text-xs text-neutral-500">
                      Khu vực hoạt động: <strong className="text-ink">{service.providerCity}</strong>
                    </p>
                    {service.providerBio && (
                      <p className="text-xs text-neutral-600 line-clamp-2 max-w-lg leading-relaxed">
                        {service.providerBio}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(!isAuthenticated || account?.accountType === 'CUSTOMER') && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      isLoading={isOpeningChat}
                      leftIcon={<MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />}
                      onClick={handleOpenChatWithProvider}
                    >
                      Nhắn tin
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    rightIcon={<ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />}
                    onClick={() => navigate(`/providers/${service.providerId}`)}
                  >
                    Xem hồ sơ NCC
                  </Button>
                </div>
              </div>
            </SpotlightCard>

            {/* Khối Đánh giá công khai từ khách hàng đã sử dụng dịch vụ */}
            <ServiceReviewsSection
              key={service.id || serviceId}
              serviceId={service.id || serviceId}
              averageRating={service.averageRating}
              reviewCount={service.reviewCount}
              completedBookingCount={service.completedBookingCount}
              ratingBreakdown={service.ratingBreakdown}
            />
          </div>

          {/* Cột phải (5 cols) — Widget Xem Lịch Rảnh Thực Tế & Đặt Lịch (UC38) */}
          <div className="lg:col-span-5 sticky top-20 space-y-4 nestify-section-enter" style={{ animationDelay: '75ms' }}>
            <SpotlightCard interactive={false} topAccent className="is-active p-6 sm:p-7 space-y-5">
              {/* Bảng giá dịch vụ */}
              <div className="border-b border-[#edf3fc] pb-5 space-y-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-primary-600">
                    Giá niêm yết trọn gói
                  </p>
                  <div className="mt-1 flex items-baseline gap-2">
                    <CountUpVnd
                      value={pricing.total}
                      className="text-3xl font-display font-bold text-ink whitespace-nowrap"
                    />
                    <span className="text-xs text-neutral-500">/ gói</span>
                  </div>
                </div>

                <div className="nestify-note p-3.5 text-xs text-neutral-700 space-y-1.5">
                  <div className="flex items-center justify-between gap-3">
                    <span>Đặt cọc giữ chỗ (30%):</span>
                    <CountUpVnd
                      value={pricing.deposit}
                      className="font-bold text-primary-800 whitespace-nowrap shrink-0"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>Thanh toán khi hoàn thành (70%):</span>
                    <CountUpVnd
                      value={pricing.balance}
                      className="font-bold text-ink whitespace-nowrap shrink-0"
                    />
                  </div>
                </div>
              </div>

              {/* Lịch rảnh thực tế */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-display font-bold text-sm text-ink flex items-center gap-2">
                    <span className="nestify-icon-tile flex h-7 w-7 items-center justify-center">
                      <CalendarCheck className="w-4 h-4 shrink-0" />
                    </span>
                    <span>Lịch rảnh của thợ trong tuần</span>
                  </h4>
                  <span className="text-[11px] font-medium text-neutral-500">7 ngày tới</span>
                </div>

                {/* Danh sách ngày có lịch rảnh */}
                {availableDateKeys.length === 0 ? (
                  <div className="nestify-note p-4 text-center text-xs text-neutral-600">
                    Hiện thợ chưa có khoảng lịch rảnh nào khả dụng trong 7 ngày tới.
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-neutral-600 mb-2">
                        1. Chọn ngày thực hiện:
                      </label>
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                        {availableDateKeys.map((dateKey) => {
                          const { weekday: dayName, dayMonth: dayDate } =
                            formatWeekdayAndDayMonthVi(dateKey)
                          const isSelected = activeDate === dateKey

                          return (
                            <button
                              key={dateKey}
                              type="button"
                              onClick={() => {
                                setSelectedDate(dateKey)
                                setSelectedTime('')
                              }}
                              className={`p-2.5 rounded-[6px] border text-center transition-[border-color,background-color,color,transform] duration-150 active:scale-[0.98] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30 ${
                                isSelected
                                  ? 'nestify-slot-selected border-primary-600 bg-[#f0f6ff] text-primary-700 font-bold shadow-xs ring-1 ring-primary-500/25'
                                  : 'border-[#dce7f5] bg-white text-neutral-700 hover:border-primary-300 hover:bg-[#f8fbff]'
                              }`}
                            >
                              <p className="text-[11px] uppercase">{dayName}</p>
                              <p className="text-xs mt-0.5 tabular-nums">{dayDate}</p>
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {/* Danh sách mốc giờ bắt đầu hợp lệ */}
                    <div>
                      <label className="block text-xs font-semibold text-neutral-600 mb-2">
                        2. Chọn mốc giờ bắt đầu phù hợp:
                      </label>

                      {validStartTimesForSelectedDate.length === 0 ? (
                        <p className="text-xs text-neutral-500 italic p-3 bg-[#f4f8ff] rounded-[6px] border border-[#d9e7fb]">
                          Không còn khung giờ trống phù hợp trong ngày này.
                        </p>
                      ) : (
                        <div
                          key={activeDate}
                          className="nestify-slot-grid-enter grid grid-cols-4 gap-2 p-2.5 bg-[#f8fbff] rounded-[6px] border border-[#e1ebf7]"
                        >
                          {validStartTimesForSelectedDate.map((timeStr) => {
                            const isTimeSelected = selectedTime === timeStr
                            return (
                              <button
                                key={timeStr}
                                type="button"
                                onClick={() => setSelectedTime(timeStr)}
                                className={`py-2 px-1 text-center rounded-[5px] text-xs font-semibold border transition-[border-color,background-color,color,transform] duration-150 active:scale-[0.97] cursor-pointer tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30 ${
                                  isTimeSelected
                                    ? 'nestify-slot-selected bg-primary-600 border-primary-600 text-white shadow-[0_6px_14px_-6px_rgba(17,99,237,0.5)]'
                                    : 'bg-white border-[#dce7f5] text-ink hover:border-primary-300 hover:text-primary-700'
                                }`}
                              >
                                {timeStr}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>

                    {selectedTime && activeDateInfo && (
                      <div
                        key={`${activeDate}-${selectedTime}`}
                        className="nestify-value-tick flex items-center justify-between gap-2 rounded-[6px] border border-primary-200 bg-[#f4f8ff] px-3.5 py-2.5 text-xs"
                      >
                        <span className="text-neutral-600">Khung giờ đã chọn</span>
                        <span className="font-bold text-primary-700 tabular-nums">
                          {selectedTime} · {activeDateInfo.weekday}, {activeDateInfo.dayMonth}
                        </span>
                      </div>
                    )}
                  </>
                )}

                {/* Nút Đặt lịch */}
                <div className="pt-1 space-y-2">
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    fullWidth
                    onClick={handleProceedToBooking}
                    disabled={!activeDate || !selectedTime}
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                  >
                    Tiếp tục đặt lịch
                  </Button>
                  {!isAuthenticated && (
                    <p className="text-center text-[11px] text-neutral-500">
                      Bạn sẽ đăng nhập tài khoản Khách hàng ở bước tiếp theo để xác nhận đơn.
                    </p>
                  )}
                </div>
              </div>
            </SpotlightCard>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ServiceDetailPage
