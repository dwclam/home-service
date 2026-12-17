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
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-500">
        <span className="inline-flex items-center gap-1 rounded-md border border-[#dce7f5] bg-[#f4f8ff] px-2 py-0.5 text-primary-700 font-semibold">
          <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Dịch vụ mới</span>
        </span>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs tabular-nums">
      {reviewCount > 0 && avgRating ? (
        <span className="inline-flex items-center gap-1">
          <Star
            className="h-3.5 w-3.5 fill-amber-400 text-amber-400 shrink-0"
            aria-hidden="true"
          />
          <strong className="font-bold text-ink">{avgRating}</strong>
          <span className="text-neutral-500">({reviewCount})</span>
        </span>
      ) : (
        <span className="text-[11px] text-neutral-400">Chưa có đánh giá</span>
      )}

      {completedCount > 0 && (
        <span className="inline-flex items-center gap-1 text-neutral-600">
          <CheckCircle2
            className="h-3.5 w-3.5 text-emerald-600 shrink-0"
            aria-hidden="true"
          />
          <span>{completedCount} đơn xong</span>
        </span>
      )}
    </div>
  )
}
