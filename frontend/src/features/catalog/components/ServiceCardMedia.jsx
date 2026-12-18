import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Clock,
  Snowflake,
  Sparkles,
  Zap,
  Droplets,
  Paintbrush,
  Wrench,
  Home,
} from 'lucide-react'

import { formatDurationVi } from '../customerCatalogApi'
import { FavoriteButton } from '../../favorites/components/FavoriteButton'

const getCategoryVisual = (categoryName = '', title = '') => {
  const text = `${categoryName} ${title}`.toLowerCase()

  if (text.includes('điều hòa') || text.includes('lạnh') || text.includes('tủ lạnh') || text.includes('máy giặt')) {
    return {
      icon: Snowflake,
      bgClass: 'from-[#e8f4ff] via-[#f1f8ff] to-[#dff0ff]',
      iconWrapClass: 'bg-sky-100/90 text-sky-700 border-sky-200/80',
      accentTextClass: 'text-sky-700/80',
    }
  }
  if (text.includes('vệ sinh') || text.includes('dọn') || text.includes('giặt') || text.includes('sofa') || text.includes('nệm')) {
    return {
      icon: Sparkles,
      bgClass: 'from-[#eaf7f2] via-[#f3fbf8] to-[#dff3ec]',
      iconWrapClass: 'bg-emerald-100/90 text-emerald-700 border-emerald-200/80',
      accentTextClass: 'text-emerald-700/80',
    }
  }
  if (text.includes('điện') && !text.includes('điện lạnh')) {
    return {
      icon: Zap,
      bgClass: 'from-[#fff7e6] via-[#fffaf0] to-[#ffefc9]',
      iconWrapClass: 'bg-amber-100/90 text-amber-700 border-amber-200/80',
      accentTextClass: 'text-amber-800/80',
    }
  }
  if (text.includes('nước') || text.includes('ống') || text.includes('bồn')) {
    return {
      icon: Droplets,
      bgClass: 'from-[#e6f7fb] via-[#f2fbfd] to-[#d6f1f8]',
      iconWrapClass: 'bg-cyan-100/90 text-cyan-700 border-cyan-200/80',
      accentTextClass: 'text-cyan-800/80',
    }
  }
  if (text.includes('sơn') || text.includes('cải tạo') || text.includes('nội thất')) {
    return {
      icon: Paintbrush,
      bgClass: 'from-[#f3efff] via-[#f8f6ff] to-[#e9e2ff]',
      iconWrapClass: 'bg-indigo-100/90 text-indigo-700 border-indigo-200/80',
      accentTextClass: 'text-indigo-700/80',
    }
  }
  if (text.includes('sửa') || text.includes('lắp') || text.includes('khóa') || text.includes('máy')) {
    return {
      icon: Wrench,
      bgClass: 'from-[#edf3ff] via-[#f5f8ff] to-[#e2ebff]',
      iconWrapClass: 'bg-primary-100/90 text-primary-700 border-primary-200/80',
      accentTextClass: 'text-primary-700/80',
    }
  }
  return {
    icon: Home,
    bgClass: 'from-[#eef4ff] via-[#f6f9ff] to-[#e4eeff]',
    iconWrapClass: 'bg-primary-100/90 text-primary-700 border-primary-200/80',
    accentTextClass: 'text-primary-700/80',
  }
}

/**
 * Khung ảnh cố định tỷ lệ aspect-[3/2] gọn gàng cho lưới thẻ dịch vụ (chuẩn 4 cột).
 * - Góc trên trái: nhãn danh mục gọn (kiểu Klook).
 * - Góc trên phải: nút tim lưu yêu thích (kiểu Airbnb).
 * - Góc dưới phải: thời lượng gói dịch vụ (chỉ hiển thị duy nhất 1 lần).
 */
export function ServiceCardMedia({
  service,
  serviceId,
  showFavorite = true,
  showCategoryBadge = true,
  onFavoriteToggled,
}) {
  const imageSrc =
    service.thumbnailUrl ||
    service.image ||
    service.images?.[0]?.imageUrl ||
    ''
  const [failedSrc, setFailedSrc] = useState('')
  const showImage = Boolean(imageSrc) && failedSrc !== imageSrc
  const durationLabel = formatDurationVi(service.durationMinutes)
  const visual = getCategoryVisual(service.categoryName, service.title)
  const Icon = visual.icon

  return (
    <div className="relative">
      <Link
        to={`/services/${serviceId}`}
        tabIndex={-1}
        aria-hidden="true"
        className="nestify-media-frame relative block aspect-[3/2] w-full overflow-hidden border-b border-[#edf3fc] bg-[#f4f8ff]"
      >
        {showImage ? (
          <img
            src={imageSrc}
            alt=""
            loading="lazy"
            onError={() => setFailedSrc(imageSrc)}
            className="nestify-media-img h-full w-full object-cover"
          />
        ) : (
          <div
            className={`relative flex h-full w-full flex-col items-center justify-center bg-gradient-to-br ${visual.bgClass} p-4 transition-transform duration-300 group-hover:scale-[1.03]`}
          >
            {/* Họa tiết lưới chấm nhẹ */}
            <div
              className="pointer-events-none absolute inset-0 opacity-30"
              style={{
                backgroundImage:
                  'radial-gradient(rgba(15, 23, 42, 0.14) 1px, transparent 1px)',
                backgroundSize: '14px 14px',
              }}
            />
            <div
              className={`relative flex h-11 w-11 items-center justify-center rounded-xl border shadow-2xs ${visual.iconWrapClass}`}
            >
              <Icon className="h-5 w-5" />
            </div>
          </div>
        )}

        {showCategoryBadge && service.categoryName && (
          <span className="pointer-events-none absolute top-2 left-2 max-w-[68%] truncate rounded-md bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-ink shadow-xs backdrop-blur-sm">
            {service.categoryName}
          </span>
        )}

        {durationLabel && (
          <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-ink/75 px-1.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm tabular-nums shadow-xs">
            <Clock className="h-3 w-3 shrink-0" />
            <span>{durationLabel}</span>
          </span>
        )}
      </Link>

      {showFavorite && serviceId && (
        <div className="absolute top-2 right-2 z-10">
          <FavoriteButton
            type="service"
            itemId={serviceId}
            variant="overlay"
            onToggled={onFavoriteToggled}
          />
        </div>
      )}
    </div>
  )
}
