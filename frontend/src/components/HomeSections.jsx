import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Droplets,
  GraduationCap,
  Hammer,
  Info,
  MapPin,
  MessageCircle,
  PawPrint,
  Plus,
  ShieldCheck,
  Sparkles,
  Star,
  Wrench,
  Zap,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { useAuthStore } from '../features/auth/authStore'
import { ROLES } from '../constants/roles'
import {
  getPublicCategoryTree,
  searchCustomerServices,
} from '../features/catalog/customerCatalogApi'
import { ScrollReveal } from './ui/ScrollReveal'
import { SpotlightCard } from './motion/MotionPrimitives'

const icons = {
  Zap,
  Droplets,
  Sparkles,
  PawPrint,
  GraduationCap,
  Hammer,
  Wrench,
}

const VALUE_CARDS = [
  {
    icon: CalendarCheck,
    title: 'Chọn đúng khung giờ rảnh',
    description:
      'Xem trực tiếp lịch trống theo từng ngày của nhà cung cấp và chốt giờ phù hợp ngay khi đặt.',
  },
  {
    icon: CreditCard,
    title: 'Đặt cọc 30% minh bạch',
    description:
      'Giá dịch vụ niêm yết sẵn; chỉ thanh toán 30% cọc qua VNPay sau khi đối tác xác nhận nhận đơn.',
  },
  {
    icon: BadgeCheck,
    title: 'Đối tác kiểm duyệt rõ ràng',
    description:
      'Mọi nhà cung cấp đều qua kiểm duyệt hồ sơ, hiển thị khu vực phục vụ và đánh giá từ đơn hoàn thành.',
  },
  {
    icon: MessageCircle,
    title: 'Trao đổi & hỗ trợ trực tiếp',
    description:
      'Nhắn tin trực tiếp với nhà cung cấp theo từng đơn và gửi yêu cầu hỗ trợ khi phát sinh vấn đề.',
  },
]

const BOOKING_STEPS = [
  {
    step: '01',
    shortTitle: 'Bước 1',
    icon: CalendarCheck,
    title: 'Chọn dịch vụ & khung giờ rảnh',
    description:
      'Lọc theo danh mục, tỉnh/thành hoặc khoảng giá phù hợp. Chọn địa chỉ phục vụ và bấm trực tiếp khung giờ trống của nhà cung cấp.',
    previewTitle: 'Chọn khung giờ hẹn',
    previewSubtitle: 'Vệ sinh máy lạnh tiêu chuẩn · Hà Nội',
    previewRows: [
      { label: '08:00 – 10:00', meta: 'Còn trống', active: true },
      { label: '10:30 – 12:30', meta: 'Còn trống', active: false },
      { label: '14:00 – 16:00', meta: 'Còn trống', active: false },
    ],
    previewFoot: 'Giá niêm yết: 350.000 đ · Cọc dự kiến 30%: 105.000 đ',
  },
  {
    step: '02',
    shortTitle: 'Bước 2',
    icon: ShieldCheck,
    title: 'Nhà cung cấp xác nhận nhận đơn',
    description:
      'Yêu cầu đặt lịch được chuyển ngay tới nhà cung cấp. Trạng thái đơn tự động đồng bộ theo thời gian thực khi đối tác tiếp nhận.',
    previewTitle: 'Đơn đặt đã được tiếp nhận',
    previewSubtitle: 'Nhà cung cấp xác nhận lịch hẹn của bạn',
    previewRows: [
      { label: 'Trạng thái hiện tại', meta: 'Chờ đặt cọc 30%', active: true },
      { label: 'Thời gian phục vụ', meta: '08:00 · Đúng hẹn', active: false },
      { label: 'Kênh trao đổi', meta: 'Nhắn tin trực tiếp', active: false },
    ],
    previewFoot: 'Tự động cập nhật tiến độ ngay trên trang chi tiết đơn',
  },
  {
    step: '03',
    shortTitle: 'Bước 3',
    icon: CreditCard,
    title: 'Đặt cọc 30% qua VNPay để giữ chỗ',
    description:
      'Hoàn tất khoản cọc 30% qua cổng VNPay để khóa lịch hẹn. Nếu hủy trước 30 phút so với giờ hẹn sẽ được hoàn lại 50% tiền cọc.',
    previewTitle: 'Thanh toán đặt cọc VNPay',
    previewSubtitle: 'Giữ chỗ an toàn với chính sách hoàn cọc rõ ràng',
    previewRows: [
      { label: 'Tiền cọc giữ chỗ (30%)', meta: '105.000 đ', active: true },
      { label: 'Phần còn lại sau hoàn thành', meta: '245.000 đ', active: false },
      { label: 'Cổng thanh toán', meta: 'VNPay Sandbox', active: false },
    ],
    previewFoot: 'Nhà cung cấp hủy đột xuất được hoàn 100% tiền đã thanh toán',
  },
  {
    step: '04',
    shortTitle: 'Bước 4',
    icon: CheckCircle2,
    title: 'Hoàn thành, trả 70% & đánh giá',
    description:
      'Sau khi kiểm tra chất lượng công việc tại nhà, bạn thanh toán nốt 70% còn lại trong vòng 24 giờ và để lại đánh giá thực tế.',
    previewTitle: 'Hoàn tất & đánh giá dịch vụ',
    previewSubtitle: 'Ghi nhận chất lượng cho cộng đồng khách hàng',
    previewRows: [
      { label: 'Phần còn lại (70%)', meta: 'Đã thanh toán đủ', active: true },
      { label: 'Chất lượng dịch vụ', meta: '5 / 5 sao', active: false },
      { label: 'Biên lai điện tử', meta: 'Lưu tại Lịch sử thanh toán', active: false },
    ],
    previewFoot: 'Mọi giao dịch và biên lai đều lưu đầy đủ trong tài khoản',
  },
]

const FAQ_ITEMS = [
  {
    question: 'Tại sao cần đặt cọc 30% sau khi nhà cung cấp xác nhận?',
    answer:
      'Khoản cọc 30% giúp khóa khung giờ phục vụ riêng cho bạn, tránh trùng lịch và đảm bảo nhà cung cấp chuẩn bị đầy đủ dụng cụ trước khi di chuyển đến địa chỉ hẹn.',
  },
  {
    question: 'Chính sách hủy đơn và hoàn tiền cọc được tính như thế nào?',
    answer:
      'Nếu bạn hủy đơn trước giờ hẹn ít nhất 30 phút, hệ thống hoàn lại 50% tiền cọc. Nếu hủy sát giờ (dưới 30 phút) thì không hoàn cọc. Trường hợp nhà cung cấp hủy đơn, bạn được hoàn 100% số tiền đã thanh toán.',
  },
  {
    question: 'Khi nào tôi cần thanh toán 70% còn lại?',
    answer:
      'Sau khi nhà cung cấp hoàn tất công việc tại nhà và bấm hoàn thành đơn, bạn kiểm tra kết quả và thanh toán nốt 70% còn lại qua VNPay trong vòng 24 giờ.',
  },
  {
    question: 'Nếu có thay đổi hoặc sự cố thì liên hệ bằng cách nào?',
    answer:
      'Bạn có thể nhắn tin trực tiếp với nhà cung cấp ngay trong trang chi tiết đơn, hoặc mở yêu cầu hỗ trợ / khiếu nại để quản trị viên Nestify tiếp nhận và xử lý kịp thời.',
  },
]

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8'

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

function SectionHeading({ title, subtitle, href, to, centered = false }) {
  if (centered) {
    return (
      <div className="mx-auto mb-12 max-w-2xl text-center">
        <h2 className="font-display text-3xl font-bold tracking-[-0.025em] leading-tight text-ink sm:text-[36px]">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-3 text-[15px] leading-relaxed text-neutral-600 sm:text-base [text-wrap:balance]">
            {subtitle}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="mb-8 flex items-end justify-between gap-4">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-[-0.025em] leading-tight text-ink sm:text-3xl">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-1.5 text-sm text-neutral-600">{subtitle}</p>
        )}
      </div>
      {to ? (
        <Link
          to={to}
          className="group inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-primary-700 transition-colors hover:text-primary-800"
        >
          Xem tất cả
          <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
        </Link>
      ) : href ? (
        <a
          href={href}
          className="group inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-primary-700 transition-colors hover:text-primary-800"
        >
          Xem tất cả
          <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
        </a>
      ) : null}
    </div>
  )
}

function ServiceCardMedia({ service }) {
  const imageSrc =
    service.thumbnailUrl ||
    service.image ||
    service.images?.[0]?.imageUrl ||
    ''
  const [failedSrc, setFailedSrc] = useState('')
  const showImage = Boolean(imageSrc) && failedSrc !== imageSrc

  if (!showImage) {
    return null
  }

  return (
    <Link
      to={`/services/${service.id}`}
      tabIndex={-1}
      aria-hidden="true"
      className="nestify-media-frame block aspect-[16/10] w-full border-b border-[#edf3fc] bg-[#f4f8ff]"
    >
      <img
        src={imageSrc}
        alt=""
        loading="lazy"
        onError={() => setFailedSrc(imageSrc)}
        className="nestify-media-img h-full w-full object-cover"
      />
    </Link>
  )
}

export function WhyChooseNestify() {
  const { isAuthenticated, account } = useAuthStore()
  const isCustomer = isAuthenticated && account?.accountType === ROLES.CUSTOMER

  if (isCustomer) {
    return null
  }

  return (
    <section id="why-nestify" className="py-16 sm:py-24">
      <div className={container}>
        <ScrollReveal>
          <SectionHeading
            centered
            title="An tâm khi đặt dịch vụ trên Nestify"
            subtitle="Thiết kế gọn gàng từ khâu chọn giờ đến thanh toán để bạn luôn chủ động mọi lịch hẹn tại nhà."
          />
        </ScrollReveal>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-7">
          {VALUE_CARDS.map((card, index) => {
            const Icon = card.icon
            const staggerOffset = index % 2 === 1 ? 'lg:mt-8' : 'lg:mb-8'
            return (
              <ScrollReveal
                key={card.title}
                delay={index * 75}
                className={staggerOffset}
              >
                <SpotlightCard topAccent className="group h-full p-7">
                  <div className="nestify-icon-tile mb-5 flex h-11 w-11 items-center justify-center group-hover:-translate-y-0.5">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="text-[17px] font-bold leading-snug text-ink">
                    {card.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-neutral-600">
                    {card.description}
                  </p>
                </SpotlightCard>
              </ScrollReveal>
            )
          })}
        </div>
      </div>
    </section>
  )
}

export function Categories() {
  const { isAuthenticated } = useAuthStore()
  const [categories, setCategories] = useState([])

  useEffect(() => {
    if (!isAuthenticated) return
    let isMounted = true

    getPublicCategoryTree()
      .then((data) => {
        if (isMounted && Array.isArray(data)) {
          setCategories(data)
        }
      })
      .catch(() => {
        if (isMounted) setCategories([])
      })

    return () => {
      isMounted = false
    }
  }, [isAuthenticated])

  if (!isAuthenticated || categories.length === 0) {
    return null
  }

  const visibleCategories = categories.slice(0, 8)

  return (
    <section id="categories" className="py-14 sm:py-16">
      <div className={container}>
        <ScrollReveal>
          <SectionHeading
            title="Danh mục dịch vụ"
            subtitle="Chọn nhanh nhóm công việc bạn cần hỗ trợ tại nhà."
            to="/services"
          />
        </ScrollReveal>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {visibleCategories.map((category, index) => {
            const Icon = icons[category.iconName] || Wrench
            return (
              <ScrollReveal key={category.id} delay={index * 45}>
                <SpotlightCard
                  as={Link}
                  to={`/services?categoryId=${category.id}`}
                  topAccent
                  className="group flex items-center gap-3.5 px-4 py-4"
                >
                  <span className="nestify-icon-tile flex h-10 w-10 shrink-0 items-center justify-center group-hover:bg-primary-600 group-hover:text-white group-hover:-translate-y-0.5">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink transition-colors group-hover:text-primary-700">
                    {category.name}
                  </span>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-primary-600 opacity-0 -translate-x-1.5 transition-[opacity,transform] duration-200 ease-out group-hover:opacity-100 group-hover:translate-x-0"
                    aria-hidden="true"
                  />
                </SpotlightCard>
              </ScrollReveal>
            )
          })}
        </div>
      </div>
    </section>
  )
}

export function FeaturedServices() {
  const { isAuthenticated, account } = useAuthStore()
  const isCustomer = isAuthenticated && account?.accountType === ROLES.CUSTOMER
  const [services, setServices] = useState([])

  useEffect(() => {
    if (!isCustomer) return
    let isMounted = true

    searchCustomerServices({ sort: 'NEWEST', page: 0, size: 6 })
      .then((res) => {
        if (isMounted) {
          setServices(res?.items || [])
        }
      })
      .catch(() => {
        if (isMounted) setServices([])
      })

    return () => {
      isMounted = false
    }
  }, [isCustomer])

  if (!isCustomer || services.length === 0) {
    return null
  }

  return (
    <section
      id="featured"
      className="border-t border-[#e1ebf7]/80 py-14 sm:py-16"
    >
      <div className={container}>
        <ScrollReveal>
          <SectionHeading
            title="Dịch vụ mới nhất"
            subtitle="Giá niêm yết rõ ràng — xem lịch rảnh và đặt ngay trên từng gói."
            to="/services"
          />
        </ScrollReveal>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((service, index) => (
            <ScrollReveal key={service.id} delay={index * 55}>
              <SpotlightCard
                as="article"
                topAccent
                className="group flex h-full flex-col overflow-hidden"
              >
                <ServiceCardMedia service={service} />

                <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-primary-600">
                        {service.categoryName || 'Dịch vụ'}
                      </span>
                    </div>

                    <h3 className="line-clamp-2 min-h-[2.75rem] text-base font-bold leading-snug text-ink">
                      <Link
                        to={`/services/${service.id}`}
                        className="transition-colors hover:text-primary-600"
                      >
                        {service.title}
                      </Link>
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-500">
                      <Link
                        to={`/providers/${service.providerId}`}
                        className="truncate font-medium text-neutral-700 transition-colors hover:text-primary-600"
                      >
                        {service.providerName}
                      </Link>
                      {service.providerCity && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin
                            className="h-3.5 w-3.5 text-primary-500/70"
                            aria-hidden="true"
                          />
                          {service.providerCity}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 border-t border-[#edf3fc] pt-4">
                    <p className="text-base font-bold text-ink whitespace-nowrap shrink-0 tabular-nums">
                      {formatVnd(service.basePriceVnd)}
                    </p>
                    <Link
                      to={`/booking/new?serviceId=${service.id}`}
                      className="group/cta nestify-btn-sheen inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] bg-primary-600 px-3.5 text-xs font-semibold text-white shadow-[0_6px_14px_-6px_rgba(17,99,237,0.45)] transition-colors hover:bg-primary-700 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30"
                    >
                      <span>Đặt lịch</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover/cta:translate-x-0.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </SpotlightCard>
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  )
}

export function HowItWorks() {
  const [activeStep, setActiveStep] = useState(0)
  const current = BOOKING_STEPS[activeStep] || BOOKING_STEPS[0]
  const ActiveIcon = current.icon
  const progressScale = (activeStep + 1) / BOOKING_STEPS.length

  return (
    <section
      id="how-it-works"
      className="border-t border-[#e1ebf7]/80 py-16 sm:py-24"
    >
      <div className={container}>
        <ScrollReveal>
          <SectionHeading
            centered
            title="Cách đặt dịch vụ trên Nestify"
            subtitle="4 bước ngắn gọn — rõ khung giờ hẹn, rõ mức giá và theo dõi trực tiếp tiến độ từng đơn."
          />
        </ScrollReveal>

        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Cột trái: Accordion chọn bước sắc nét */}
          <ScrollReveal className="lg:col-span-6">
            <div className="space-y-2.5">
              {BOOKING_STEPS.map((item, idx) => {
                const isActive = idx === activeStep
                return (
                  <div
                    key={item.step}
                    className={`nestify-top-accent rounded-[8px] border transition-[border-color,background-color,box-shadow] duration-200 ${
                      isActive
                        ? 'is-active border-primary-300 bg-white shadow-[0_14px_30px_-16px_rgba(17,99,237,0.22)]'
                        : 'border-[#dde7f5] bg-white/75 hover:border-[#b7cff6] hover:bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveStep(idx)}
                      aria-expanded={isActive}
                      className="flex w-full items-center gap-4 px-5 py-4 text-left cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 rounded-[8px]"
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] text-xs font-bold tabular-nums transition-colors duration-200 ${
                          isActive
                            ? 'bg-primary-600 text-white shadow-[0_6px_14px_-4px_rgba(17,99,237,0.45)]'
                            : 'nestify-icon-tile'
                        }`}
                      >
                        {item.step}
                      </span>
                      <span className="flex-1 text-[15px] sm:text-[16px] font-bold text-ink">
                        {item.title}
                      </span>
                      <ChevronDown
                        className={`h-5 w-5 shrink-0 transition-transform duration-200 ${
                          isActive
                            ? 'rotate-180 text-primary-600'
                            : 'text-neutral-400'
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    <div
                      className={`nestify-accordion-grid ${
                        isActive ? 'is-open' : ''
                      }`}
                    >
                      <div className="nestify-accordion-inner">
                        <p className="px-5 pb-5 pl-[72px] text-sm leading-relaxed text-neutral-600">
                          {item.description}
                        </p>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </ScrollReveal>

          {/* Cột phải: Khung xem trước trực quan kèm thanh tiến độ trượt mượt */}
          <ScrollReveal delay={100} className="lg:col-span-6">
            <div className="relative rounded-[10px] border border-[#d6e4f7] bg-gradient-to-br from-[#eef5ff] via-[#f7faff] to-[#e9f2ff] p-6 sm:p-9">
              {/* Thanh tiến độ 4 bước trên đỉnh khung preview */}
              <div className="relative z-10 mb-4 flex items-center justify-between gap-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-primary-700 tabular-nums">
                  Tiến trình đặt dịch vụ · {current.step} / 04
                </span>
                <div className="h-1.5 w-32 overflow-hidden rounded-[2px] bg-[#d6e4f7]">
                  <div
                    className="nestify-line-fill h-full w-full bg-primary-600"
                    style={{ transform: `scaleX(${progressScale})` }}
                  />
                </div>
              </div>

              <SpotlightCard
                key={current.step}
                interactive={false}
                topAccent
                className="is-active nestify-panel-switch relative z-10 p-6 sm:p-7"
              >
                <div className="flex items-start justify-between gap-4 border-b border-[#edf3fc] pb-5">
                  <div className="flex items-center gap-3.5">
                    <div className="nestify-icon-tile flex h-11 w-11 shrink-0 items-center justify-center">
                      <ActiveIcon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-primary-600">
                        {current.shortTitle}
                      </p>
                      <h3 className="mt-0.5 text-lg font-bold text-ink">
                        {current.previewTitle}
                      </h3>
                      <p className="text-xs text-neutral-500">
                        {current.previewSubtitle}
                      </p>
                    </div>
                  </div>
                  {activeStep === 3 && (
                    <span className="inline-flex items-center gap-1 rounded-[4px] bg-[#f4f8ff] border border-[#d7e5fb] px-2 py-0.5 text-xs font-semibold text-primary-700 tabular-nums">
                      <Star className="h-3.5 w-3.5 fill-primary-600 text-primary-600" aria-hidden="true" />
                      5.0
                    </span>
                  )}
                </div>

                <div className="mt-5 space-y-2.5">
                  {current.previewRows.map((row, rowIdx) => (
                    <div
                      key={row.label}
                      style={{ animationDelay: `${rowIdx * 45}ms` }}
                      className={`nestify-stagger-item flex items-center justify-between gap-3 rounded-[6px] border px-4 py-3 text-sm ${
                        row.active
                          ? 'border-primary-200 bg-[#f4f8ff] font-semibold text-primary-800'
                          : 'border-[#edf3fc] bg-neutral-50/50 text-neutral-700'
                      }`}
                    >
                      <span>{row.label}</span>
                      <span
                        className={`text-xs font-semibold tabular-nums ${
                          row.active ? 'text-primary-700' : 'text-neutral-500'
                        }`}
                      >
                        {row.meta}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="nestify-note mt-5 flex items-start gap-2.5 px-4 py-3 text-xs leading-relaxed text-primary-900">
                  <Info
                    className="mt-0.5 h-4 w-4 shrink-0 text-primary-600"
                    aria-hidden="true"
                  />
                  <span>{current.previewFoot}</span>
                </div>
              </SpotlightCard>
            </div>
          </ScrollReveal>
        </div>
      </div>
    </section>
  )
}

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState(0)

  return (
    <section id="faq" className="border-t border-[#e1ebf7]/80 py-16 sm:py-24">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <ScrollReveal>
          <SectionHeading
            centered
            title="Câu hỏi thường gặp"
            subtitle="Các quy định về đặt cọc, hủy đơn và hỗ trợ được công khai ngay trước khi bạn đặt lịch."
          />
        </ScrollReveal>

        <ScrollReveal delay={70}>
          <div className="nestify-card divide-y divide-[#e6effb] overflow-hidden">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openIndex === idx
              const stepNum = String(idx + 1).padStart(2, '0')
              return (
                <div
                  key={item.question}
                  className={`border-l-[3px] transition-[border-color,background-color] duration-200 ${
                    isOpen
                      ? 'border-l-primary-600 bg-[#f8fbff]/70'
                      : 'border-l-transparent bg-white hover:bg-[#fafcff]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenIndex(isOpen ? -1 : idx)}
                    aria-expanded={isOpen}
                    className="group flex w-full items-center gap-4 px-5 py-5 sm:px-7 sm:py-6 text-left cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500/25"
                  >
                    <span
                      className={`font-mono text-xs font-bold tabular-nums shrink-0 transition-colors duration-200 ${
                        isOpen ? 'text-primary-600' : 'text-neutral-400 group-hover:text-primary-600'
                      }`}
                    >
                      {stepNum}
                    </span>
                    <span
                      className={`flex-1 text-[15px] sm:text-[16px] font-bold leading-snug transition-colors duration-200 ${
                        isOpen ? 'text-primary-900' : 'text-ink group-hover:text-primary-700'
                      }`}
                    >
                      {item.question}
                    </span>
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] transition-[background-color,color,transform] duration-200 ${
                        isOpen
                          ? 'bg-primary-600 text-white'
                          : 'bg-[#eef4fd] text-primary-700 group-hover:bg-primary-100'
                      }`}
                      aria-hidden="true"
                    >
                      <Plus
                        className={`h-4 w-4 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                          isOpen ? 'rotate-45' : ''
                        }`}
                      />
                    </span>
                  </button>

                  <div
                    className={`nestify-accordion-grid ${
                      isOpen ? 'is-open' : ''
                    }`}
                  >
                    <div className="nestify-accordion-inner">
                      <p className="px-5 pb-5 pl-[52px] sm:px-7 sm:pb-6 sm:pl-[60px] pr-10 sm:pr-16 text-sm leading-relaxed text-neutral-600">
                        {item.answer}
                      </p>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </ScrollReveal>

        <ScrollReveal delay={130}>
          <div className="nestify-note mt-6 p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <Info
                className="mt-0.5 h-5 w-5 shrink-0 text-primary-600"
                aria-hidden="true"
              />
              <div className="space-y-1 text-sm text-neutral-700">
                <p className="font-semibold text-ink">Lưu ý về giao dịch & bảo vệ quyền lợi</p>
                <p className="leading-relaxed">
                  Mọi khoản đặt cọc 30% và thanh toán 70% đều được ghi nhận biên lai điện tử trong mục{' '}
                  <span className="font-medium text-primary-700">Lịch sử thanh toán</span> để đối soát minh bạch khi cần hoàn tiền hoặc giải quyết khiếu nại.
                </p>
              </div>
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  )
}

export function ProviderCallout() {
  const { isAuthenticated, account } = useAuthStore()
  const isCustomer = isAuthenticated && account?.accountType === ROLES.CUSTOMER

  if (isCustomer) {
    return null
  }

  return (
    <section id="provider" className="border-t border-[#e1ebf7]/80 py-16 sm:py-20">
      <div className={container}>
        <ScrollReveal>
          <SpotlightCard
            interactive={false}
            topAccent
            className="overflow-hidden bg-gradient-to-br from-[#f4f8ff] via-white to-[#edf4ff] p-8 sm:p-12"
          >
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <h2 className="font-display text-2xl font-bold tracking-[-0.025em] leading-tight text-ink sm:text-3xl">
                  Trở thành nhà cung cấp dịch vụ trên Nestify
                </h2>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-neutral-600 sm:text-[15px]">
                  Chủ động mở khung giờ rảnh, tiếp nhận đơn hàng theo khu vực và theo dõi đối soát minh bạch trên một hệ thống duy nhất.
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row lg:col-span-5 lg:justify-end">
                <Link
                  to="/provider/apply"
                  className="group nestify-btn-sheen inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-[6px] bg-primary-600 px-6 text-sm font-semibold text-white shadow-[0_8px_18px_-6px_rgba(17,99,237,0.45)] transition-colors hover:bg-primary-700 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30"
                >
                  <span>Đăng ký làm nhà cung cấp</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
                <Link
                  to="/provider/login"
                  className="inline-flex h-11 items-center justify-center whitespace-nowrap rounded-[6px] border border-[#d2e2f8] bg-white px-5 text-sm font-semibold text-ink transition-colors hover:bg-[#f4f8ff] hover:border-primary-300 active:scale-[0.985]"
                >
                  Đăng nhập đối tác
                </Link>
              </div>
            </div>
          </SpotlightCard>
        </ScrollReveal>
      </div>
    </section>
  )
}
