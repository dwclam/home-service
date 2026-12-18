import { Link } from 'react-router-dom'
import { ArrowRight, MapPin } from 'lucide-react'

import { ServiceCardMedia } from './ServiceCardMedia'
import { ServiceTrustBadge } from './ServiceTrustBadge'

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

/**
 * Thẻ dịch vụ tinh gọn dùng chung cho toàn bộ trang khách hàng (4 cột trên desktop):
 * - Ảnh 3:2 kèm nhãn danh mục, nút tim yêu thích và thời lượng.
 * - Thân thẻ cô đọng 3 lớp: Tiêu đề (tối đa 2 dòng) -> NCC & Khu vực (1 dòng) -> Điểm sao & đơn xong.
 * - Chân thẻ: Giá nổi bật bên trái + nút đặt gọn thanh thoát (đậm dần khi hover thẻ).
 */
export function ServiceCard({
  service,
  hideProvider = false,
  available = true,
  onFavoriteToggled,
  actionHref,
  actionLabel = 'Đặt ngay',
}) {
  const serviceId = service.serviceId || service.id
  const detailUrl = `/services/${serviceId}`
  const ctaUrl = actionHref || `/booking/new?serviceId=${serviceId}`

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#e1ebf7] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#c3d9f7] hover:shadow-[0_12px_28px_-14px_rgba(17,63,142,0.22)]">
      <ServiceCardMedia
        service={service}
        serviceId={serviceId}
        onFavoriteToggled={onFavoriteToggled}
      />

      <div className="flex flex-1 flex-col justify-between gap-2.5 p-3.5">
        <div className="space-y-1.5">
          {/* Tiêu đề dịch vụ (cố định tối đa 2 dòng) */}
          <h3 className="line-clamp-2 min-h-[2.45rem] text-[14px] font-bold leading-[1.35] text-ink">
            {available ? (
              <Link
                to={detailUrl}
                className="transition-colors hover:text-primary-600"
              >
                {service.title}
              </Link>
            ) : (
              <span className="text-neutral-500">{service.title}</span>
            )}
          </h3>

          {/* Nhà cung cấp & Khu vực (1 dòng gọn) */}
          {!hideProvider && (service.providerName || service.providerCity) && (
            <div className="flex items-center gap-1.5 text-xs text-neutral-500 min-w-0">
              {service.providerName && (
                <Link
                  to={`/providers/${service.providerId}`}
                  className="truncate font-medium text-neutral-600 transition-colors hover:text-primary-600"
                >
                  {service.providerName}
                </Link>
              )}
              {service.providerName && service.providerCity && (
                <span className="text-neutral-300 shrink-0" aria-hidden="true">
                  ·
                </span>
              )}
              {service.providerCity && (
                <span className="inline-flex items-center gap-0.5 shrink-0 text-neutral-500">
                  <MapPin
                    className="h-3 w-3 text-primary-500/75 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{service.providerCity}</span>
                </span>
              )}
            </div>
          )}

          {/* Chỉ số tin cậy (1 dòng inline) */}
          <ServiceTrustBadge service={service} />
        </div>

        {/* Chân thẻ: Giá + CTA thanh thoát */}
        <div className="flex items-center justify-between gap-2 border-t border-[#eef4fc] pt-2.5">
          <p className="text-[15px] font-bold text-ink whitespace-nowrap tabular-nums">
            {formatVnd(service.basePriceVnd)}
          </p>

          {available ? (
            <Link
              to={ctaUrl}
              className="inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-lg border border-primary-100 bg-primary-50/80 px-2.5 text-xs font-semibold text-primary-700 transition-colors duration-150 group-hover:border-primary-600 group-hover:bg-primary-600 group-hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30"
            >
              <span>{actionLabel}</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          ) : (
            <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-500">
              Tạm ngưng
            </span>
          )}
        </div>
      </div>
    </article>
  )
}

export default ServiceCard
