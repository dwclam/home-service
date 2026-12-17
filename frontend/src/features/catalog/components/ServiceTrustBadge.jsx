import { Star, CheckCircle2, Sparkles } from 'lucide-react'

/**
 * Dải chỉ số tin cậy (Social Proof) trên thẻ dịch vụ:
 * điểm sao trung bình, số lượt đánh giá và số đơn đã hoàn thành.
 */
export function ServiceTrustBadge({ service }) {
  const reviewCount = Number(service?.reviewCount || 0)
  const completedCount = Number(service?.completedBookingCount || 0)
  const avgRating =
    service?.averageRating != null && Number.isFinite(Number(service.averageRating))
      ? Number(service.averageRating).toFixed(1)
      : null

  if (reviewCount === 0 && completedCount === 0) {
    return (
      <div className="flex items-center gap-1 text-[11px] font-medium text-primary-600/90">
        <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Dịch vụ mới</span>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2 text-xs tabular-nums whitespace-nowrap overflow-hidden">
      {reviewCount > 0 && avgRating ? (
        <span className="inline-flex items-center gap-1 shrink-0">
          <Star
            className="h-3.5 w-3.5 fill-amber-400 text-amber-400 shrink-0"
            aria-hidden="true"
          />
          <strong className="font-bold text-ink">{avgRating}</strong>
          <span className="text-neutral-400">({reviewCount})</span>
        </span>
      ) : null}

      {reviewCount > 0 && avgRating && completedCount > 0 && (
        <span className="text-neutral-300" aria-hidden="true">
          ·
        </span>
      )}

      {completedCount > 0 && (
        <span className="inline-flex items-center gap-1 text-neutral-500 truncate">
          <CheckCircle2
            className="h-3 w-3 text-emerald-600 shrink-0"
            aria-hidden="true"
          />
          <span>{completedCount} đơn xong</span>
        </span>
      )}
    </div>
  )
}
