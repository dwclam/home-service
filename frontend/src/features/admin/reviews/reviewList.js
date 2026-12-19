export const STATUS_TABS = [
  ['ALL', 'Tất cả'],
  ['VISIBLE', 'Đang hiển thị'],
  ['HIDDEN', 'Đã ẩn'],
]

export const RATING_OPTIONS = [
  ['ALL', 'Tất cả mức sao'],
  ['5', '5 sao'],
  ['4', '4 sao'],
  ['3', '3 sao'],
  ['2', '2 sao'],
  ['1', '1 sao'],
]

export const PAGE_SIZES = [8, 16, 32]
export const DEFAULT_FILTERS = { status: 'ALL', rating: 'ALL', providerId: '' }

export function parseProviderId(value) {
  const trimmed = String(value || '').trim()
  return /^\d+$/.test(trimmed) ? trimmed : ''
}

export function readReviewFilters(params) {
  const status = params.get('status')
  const rating = params.get('rating')
  return {
    status: STATUS_TABS.some(([key]) => key === status) ? status : DEFAULT_FILTERS.status,
    rating: RATING_OPTIONS.some(([key]) => key === rating) ? rating : DEFAULT_FILTERS.rating,
    providerId: parseProviderId(params.get('providerId')),
  }
}

export function writeReviewFilters(params, filters) {
  const next = new URLSearchParams(params)
  for (const key of Object.keys(DEFAULT_FILTERS)) {
    if (filters[key] === DEFAULT_FILTERS[key]) next.delete(key)
    else next.set(key, filters[key])
  }
  return next
}
