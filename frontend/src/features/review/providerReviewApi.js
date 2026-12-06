import { http } from '../../lib/http'

const unwrapResponse = (responseData) => {
  if (
    responseData &&
    typeof responseData === 'object' &&
    'data' in responseData &&
    'success' in responseData
  ) {
    return responseData.data
  }
  return responseData
}

const cleanParams = (raw = {}) => {
  const params = {}
  Object.entries(raw).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '' || value === 'ALL') {
      return
    }
    params[key] = value
  })
  return params
}

/**
 * UC25 — Danh sách đánh giá của Nhà cung cấp.
 * Endpoint: GET /api/v1/provider/reviews?serviceId=&rating=&page=&size=
 */
export const getProviderReviews = async ({
  serviceId,
  rating,
  page = 0,
  size = 10,
} = {}) => {
  const params = cleanParams({ serviceId, rating, page, size })
  const response = await http.get('/v1/provider/reviews', { params })
  const unwrapped = unwrapResponse(response.data)
  const items = Array.isArray(unwrapped)
    ? unwrapped
    : unwrapped?.items || unwrapped?.content || []

  return {
    pageData: {
      items,
      page: unwrapped?.page ?? unwrapped?.number ?? page,
      size: unwrapped?.size ?? size,
      totalElements: unwrapped?.totalElements ?? items.length,
      totalPages: Math.max(1, unwrapped?.totalPages ?? 1),
    },
  }
}

/**
 * UC25 — Thống kê điểm đánh giá của Nhà cung cấp.
 * Endpoint: GET /api/v1/provider/reviews/summary?serviceId=
 */
export const getProviderReviewSummary = async ({ serviceId } = {}) => {
  const params = cleanParams({ serviceId })
  const response = await http.get('/v1/provider/reviews/summary', { params })
  return unwrapResponse(response.data)
}
