import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Faucet, Loader2, MapPin, MessageCircle, Star } from 'lucide-react'
import { ServiceIcon } from '../../../components/customer/ServiceIcon'
import { money } from '../../payment/history/paymentDisplay'
import { FavoriteButton } from './FavoriteButton'

const ratingFormat = new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})
const logoColors = ['bg-primary-50 text-primary-700', 'bg-emerald-50 text-emerald-700', 'bg-amber-50 text-amber-800']

function Rating({ item }) {
  const { averageRating, reviewCount } = item
  if (!reviewCount || averageRating == null) {
    return <span className="ph-meta">Chưa có đánh giá</span>
  }
  const score = ratingFormat.format(averageRating)
  return (
    <div className="flex items-center gap-1 text-xs tabular-nums">
      <Star size={15} className="fill-amber-400 text-amber-400" aria-hidden="true" />
      <span className="font-semibold text-ink">{score}<span className="sr-only"> trên 5 sao</span></span>
      <span className="ph-meta">({reviewCount}<span className="sr-only"> đánh giá</span>)</span>
    </div>
  )
}

function ProviderLogo({ provider }) {
  const [failed, setFailed] = useState(false)
  const initials = provider.businessName?.trim().split(/\s+/).slice(-2)
    .map(word => word[0]).join('').toUpperCase()
  const color = provider.available
    ? logoColors[(provider.providerId - 1) % logoColors.length]
    : 'bg-neutral-100 text-neutral-500'

  return (
    <span className={`flex size-full items-center justify-center overflow-hidden rounded-full font-logo text-base font-bold ${color}`}>
      {provider.logoUrl && !failed ? (
        <img src={provider.logoUrl} alt="" onError={() => setFailed(true)} className="size-full object-cover" />
      ) : initials || 'N'}
    </span>
  )
}

function FavoriteCard({ type, item, id, title, to, icon, detail, onRemove, children }) {
  return (
    <article className="favorite-card" aria-label={title}>
      <div className="favorite-info">
        <span aria-hidden="true" className="favorite-icon">{icon}</span>
        <div className="min-w-0">
          <h2 className="ph-service truncate" title={title}>
            {to ? <Link to={to} className="favorite-title">{title}</Link> : <span className="text-neutral-500">{title}</span>}
          </h2>
          <div className="favorite-meta ph-meta">{detail}</div>
          <Rating item={item} />
        </div>
        <FavoriteButton
          type={type}
          itemId={id}
          className="favorite-heart"
          notifyOnRemove={false}
          onToggled={saved => { if (!saved) onRemove() }}
        />
      </div>
      <div className="favorite-actions">{children}</div>
    </article>
  )
}

function DetailLink({ to, children }) {
  return (
    <Link className="ph-link inline-flex items-center gap-1" to={to}>
      {children}<ChevronRight size={16} aria-hidden="true" />
    </Link>
  )
}

export function SavedServiceCard({ service, onRemove }) {
  const id = service.serviceId || service.id
  const to = service.available ? `/services/${id}` : null
  return (
    <FavoriteCard
      type="service"
      item={service}
      id={id}
      title={service.title}
      to={to}
      icon={/vòi nước|voi nuoc/i.test(service.title)
        ? <Faucet className="size-full" strokeWidth={1.15} />
        : <ServiceIcon title={service.title} />}
      detail={
        <>
          {service.providerName && (
            <Link to={`/providers/${service.providerId}`} title={service.providerName} className="truncate hover:text-primary-600">
              {service.providerName}
            </Link>
          )}
          {service.providerName && service.providerCity && <span className="max-[490px]:hidden" aria-hidden="true">·</span>}
          {service.providerCity && (
            <span className={service.providerName ? 'truncate max-[490px]:hidden' : 'truncate'}>{service.providerCity}</span>
          )}
        </>
      }
      onRemove={onRemove}
    >
      <span className="ph-amount mr-auto tabular-nums">{money(service.basePriceVnd)}</span>
      {to ? <DetailLink to={to}>Xem chi tiết</DetailLink> : <span className="ph-meta">Tạm ngưng</span>}
    </FavoriteCard>
  )
}

export function SavedProviderCard({ provider, onRemove, onChat, openingChat }) {
  const to = `/providers/${provider.providerId}`
  const location = [provider.address, provider.city].filter(Boolean).join(', ')
  return (
    <FavoriteCard
      type="provider"
      item={provider}
      id={provider.providerId}
      title={provider.businessName}
      to={to}
      icon={<ProviderLogo provider={provider} />}
      detail={location && (
        <>
          <MapPin size={14} className="shrink-0" aria-hidden="true" />
          <span className="truncate" title={location}>{location}</span>
        </>
      )}
      onRemove={onRemove}
    >
      <span className="ph-meta mr-auto">{provider.completedBookingCount || 0} đơn hoàn thành</span>
      <button type="button" onClick={onChat} disabled={openingChat} className="inline-flex items-center gap-1.5 font-medium hover:text-primary-600 disabled:opacity-60">
        {openingChat ? <Loader2 size={16} className="animate-spin" /> : <MessageCircle size={16} aria-hidden="true" />}
        Nhắn tin
      </button>
      {provider.available ? <DetailLink to={to}>Xem dịch vụ</DetailLink> : <span className="ph-meta">Tạm ẩn</span>}
    </FavoriteCard>
  )
}
