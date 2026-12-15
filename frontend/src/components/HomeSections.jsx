import { useEffect, useState } from 'react'
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Droplets,
  GraduationCap,
  Hammer,
  MapPin,
  PawPrint,
  ShieldCheck,
  Sparkles,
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

const icons = {
  Zap,
  Droplets,
  Sparkles,
  PawPrint,
  GraduationCap,
  Hammer,
  Wrench,
}

const BOOKING_STEPS = [
  {
    step: 'Bước 1',
    icon: CalendarCheck,
    title: 'Chọn dịch vụ & lịch rảnh',
    description:
      'Tìm gói dịch vụ theo nhu cầu, xem giá niêm yết rõ ràng và chọn trực tiếp khung giờ trống của nhà cung cấp.',
  },
  {
    step: 'Bước 2',
    icon: ShieldCheck,
    title: 'Xác nhận cọc 30% minh bạch',
    description:
      'Sau khi nhà cung cấp nhận đơn, bạn đặt cọc 30% qua VNPay để giữ lịch hẹn chắc chắn với chính sách hoàn cọc công khai.',
  },
  {
    step: 'Bước 3',
    icon: CheckCircle2,
    title: 'Hoàn thành & thanh toán 70% còn lại',
    description:
      'Nhà cung cấp đến đúng giờ, thực hiện công việc tại nhà; bạn kiểm tra kết quả và thanh toán nốt 70% còn lại.',
  },
]

const container = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8'

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

function SectionHeading({ title, subtitle, href, to }) {
  return (
    <div className="mb-8 flex items-end justify-between gap-4">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-[-0.02em] leading-tight text-ink sm:text-3xl">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-1.5 text-sm text-neutral-500">{subtitle}</p>
        )}
      </div>
      {to ? (
        <Link
          to={to}
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-medium text-neutral-700 transition-colors hover:text-primary-600"
        >
          Xem tất cả <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      ) : href ? (
        <a
          href={href}
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-medium text-neutral-700 transition-colors hover:text-primary-600"
        >
          Xem tất cả <ArrowRight className="h-4 w-4" aria-hidden="true" />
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
      className="block aspect-[16/10] w-full overflow-hidden border-b border-neutral-100 bg-neutral-50"
    >
      <img
        src={imageSrc}
        alt=""
        loading="lazy"
        onError={() => setFailedSrc(imageSrc)}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      />
    </Link>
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
    <section id="categories" className="bg-neutral-50 py-12 sm:py-14">
      <div className={container}>
        <SectionHeading title="Danh mục dịch vụ" to="/services" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {visibleCategories.map((category) => {
            const Icon = icons[category.iconName] || Wrench
            return (
              <Link
                key={category.id}
                to={`/services?categoryId=${category.id}`}
                className="group flex items-center gap-3 rounded-lg border border-neutral-200 bg-white px-4 py-3.5 transition-colors hover:border-neutral-400 hover:bg-neutral-50/60"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-neutral-100 text-neutral-600 transition-colors group-hover:bg-primary-50 group-hover:text-primary-600">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 truncate text-sm font-medium text-ink">
                  {category.name}
                </span>
              </Link>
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
      className="border-t border-neutral-200/80 bg-white py-12 sm:py-14"
    >
      <div className={container}>
        <SectionHeading title="Dịch vụ mới nhất" to="/services" />
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((service) => (
            <article
              key={service.id}
              className="group flex flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white transition-colors hover:border-neutral-300"
            >
              <ServiceCardMedia service={service} />

              <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                <div className="space-y-2">
                  {/* Danh mục + Thời lượng */}
                  <div className="flex items-center justify-between gap-2 text-xs text-neutral-500">
                    <span className="truncate font-medium">
                      {service.categoryName || 'Dịch vụ'}
                    </span>
                    {service.durationMinutes != null && (
                      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap tabular-nums">
                        <Clock
                          className="h-3.5 w-3.5 text-neutral-400"
                          aria-hidden="true"
                        />
                        {service.durationMinutes} phút
                      </span>
                    )}
                  </div>

                  {/* Tên dịch vụ */}
                  <h3 className="line-clamp-2 min-h-[2.75rem] text-[15px] font-semibold leading-snug text-ink">
                    <Link
                      to={`/services/${service.id}`}
                      className="transition-colors hover:text-primary-600"
                    >
                      {service.title}
                    </Link>
                  </h3>

                  {/* Nhà cung cấp + Khu vực */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500">
                    <Link
                      to={`/providers/${service.providerId}`}
                      className="truncate font-medium text-neutral-700 transition-colors hover:text-ink"
                    >
                      {service.providerName}
                    </Link>
                    {service.providerCity && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin
                            className="h-3.5 w-3.5 text-neutral-400"
                            aria-hidden="true"
                          />
                          {service.providerCity}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Hàng đáy: Giá mực đậm + 1 hành động chính */}
                <div className="flex items-center justify-between gap-3 border-t border-neutral-100 pt-3.5">
                  <p className="text-base font-bold text-ink whitespace-nowrap shrink-0 tabular-nums">
                    {formatVnd(service.basePriceVnd)}
                  </p>
                  <Link
                    to={`/booking/new?serviceId=${service.id}`}
                    className="inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-md bg-primary-500 px-3.5 text-xs font-medium text-white transition-colors hover:bg-primary-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30"
                  >
                    Đặt lịch
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

export function HowItWorks() {
  const { isAuthenticated, account } = useAuthStore()
  const isCustomer = isAuthenticated && account?.accountType === ROLES.CUSTOMER

  if (isCustomer) {
    return (
      <section
        id="how-it-works"
        className="border-t border-neutral-200/80 bg-neutral-50 py-8"
      >
        <div className={container}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6">
            {BOOKING_STEPS.map((item) => {
              const Icon = item.icon
              return (
                <div key={item.step} className="flex items-start gap-3">
                  <Icon
                    className="mt-0.5 h-4 w-4 shrink-0 text-neutral-600"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">
                      {item.step}: {item.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-neutral-500">
                      {item.description}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>
    )
  }

  return (
    <section
      id="how-it-works"
      className="border-t border-neutral-200/80 bg-neutral-50 py-14 sm:py-16"
    >
      <div className={container}>
        <div className="mb-10 max-w-2xl">
          <h2 className="font-display text-2xl font-bold tracking-[-0.02em] leading-tight text-ink sm:text-3xl">
            Quy trình đặt lịch 3 bước
          </h2>
          <p className="mt-2 text-sm text-neutral-600">
            Rõ lịch hẹn, rõ mức giá và rõ tiến độ thanh toán từ đầu đến cuối.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {BOOKING_STEPS.map((item) => {
            const Icon = item.icon
            return (
              <div
                key={item.step}
                className="rounded-lg border border-neutral-200 bg-white p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-neutral-500 tabular-nums">
                    {item.step}
                  </span>
                  <Icon
                    className="h-5 w-5 text-neutral-700"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="mt-4 text-base font-semibold text-ink">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-600">
                  {item.description}
                </p>
              </div>
            )
          })}
        </div>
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
    <section id="provider" className="border-t border-neutral-200/80 bg-white py-14 sm:py-16">
      <div className={container}>
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-8 sm:p-10">
          <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <h2 className="font-display text-2xl font-bold tracking-[-0.02em] leading-tight text-ink sm:text-3xl">
                Trở thành nhà cung cấp dịch vụ trên Nestify
              </h2>
              <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-neutral-600 sm:text-[15px]">
                Chủ động mở khung giờ rảnh, tiếp nhận đơn hàng theo khu vực và theo dõi đối soát minh bạch trên một hệ thống duy nhất.
              </p>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row lg:col-span-5 lg:justify-end">
              <Link
                to="/provider/apply"
                className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-md bg-ink px-5 text-sm font-medium text-white transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
              >
                Đăng ký làm nhà cung cấp
              </Link>
              <Link
                to="/provider/login"
                className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-md border border-neutral-300 bg-white px-4 text-sm font-medium text-ink transition-colors hover:bg-neutral-100"
              >
                Đăng nhập đối tác
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
