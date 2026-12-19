import { Star, X } from 'lucide-react'
import { ChoiceMenu } from '../bookings/BookingToolbar'
import { ProviderFilter } from './ProviderFilter'
import { RATING_OPTIONS, STATUS_TABS } from './reviewList'

export function ReviewToolbar({
  filters,
  providerLabel,
  onChange,
  onSelectProvider,
  onClearFilters,
}) {
  const { status, rating, providerId } = filters
  const hasRating = rating !== 'ALL'
  const ratingLabel = hasRating ? `${rating} sao` : 'Mức sao'
  const providerName = providerLabel || `NCC #${providerId}`

  return (
    <>
      <div className="bk-tabs" role="group" aria-label="Trạng thái đánh giá">
        {STATUS_TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={status === key}
            onClick={() => onChange({ status: key })}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="bk-toolbar rv-toolbar">
        <div className="rv-star-pills" role="group" aria-label="Lọc theo số sao">
          {RATING_OPTIONS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="rv-star-pill"
              aria-pressed={rating === value}
              onClick={() => onChange({ rating: value })}
            >
              {value !== 'ALL' && (
                <Star size={13} aria-hidden="true" className="rv-star-on" />
              )}
              <span>{value === 'ALL' ? 'Tất cả sao' : label}</span>
            </button>
          ))}
        </div>

        <div className="rv-star-menu">
          <ChoiceMenu
            className="bk-sort rv-rating-menu"
            buttonClassName="ov-btn"
            label="Mức sao"
            options={RATING_OPTIONS}
            selected={rating}
            onSelect={(rating) => onChange({ rating })}
          >
            <Star size={15} aria-hidden="true" className={hasRating ? 'rv-star-on' : ''} />
            <span>{ratingLabel}</span>
          </ChoiceMenu>
        </div>

        <div className="rv-toolbar-right">
          <ProviderFilter
            value={providerId}
            selectedName={providerLabel}
            onSelect={onSelectProvider}
          />
        </div>
      </div>

      {(hasRating || providerId) && (
        <div className="bk-filters">
          {hasRating && (
            <button type="button" aria-label={`Bỏ lọc ${ratingLabel}`} onClick={() => onChange({ rating: 'ALL' })}>
              {ratingLabel} <X aria-hidden="true" />
            </button>
          )}
          {providerId && (
            <button
              type="button"
              className="rv-provider-chip"
              aria-label={`Bỏ lọc nhà cung cấp ${providerName}`}
              title={providerName}
              onClick={() => onSelectProvider('', '')}
            >
              <span className="truncate">{providerName}</span>
              <X aria-hidden="true" />
            </button>
          )}
          <button type="button" onClick={onClearFilters}>
            Xóa bộ lọc
          </button>
        </div>
      )}
    </>
  )
}
