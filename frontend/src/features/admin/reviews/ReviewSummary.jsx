import { Ban, CheckCircle2, Star } from 'lucide-react'
import { REVIEW_STATUS_CONFIG } from '../../../constants/status'

export function StarRow({ rating, size = 14 }) {
  const value = Number(rating) || 0
  return (
    <span className="rv-stars" aria-label={`${value} trên 5 sao`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          size={size}
          aria-hidden="true"
          className={star <= value ? 'rv-star-on' : 'rv-star-off'}
        />
      ))}
    </span>
  )
}

export function ReviewStatus({ status }) {
  const config = REVIEW_STATUS_CONFIG[status]
  const Icon = status === 'VISIBLE' ? CheckCircle2 : status === 'HIDDEN' ? Ban : null
  return (
    <span className={'rv-status ' + (status || '')}>
      {Icon && <Icon size={14} aria-hidden="true" />}
      {config?.label ?? status ?? '—'}
    </span>
  )
}
