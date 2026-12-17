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
  const result = {}
  Object.entries(raw).forEach(([key, value]) => {
    if (value === undefined || value === null) return
    if (typeof value === 'string' && value.trim() === '') return
    result[key] = value
  })
  return result
}

/**
 * Lấy cây danh mục dịch vụ công khai (UC30).
 * Endpoint: GET /api/public/categories/tree
 */
export const getPublicCategoryTree = async () => {
  const response = await http.get('/public/categories/tree')
  const unwrapped = unwrapResponse(response.data)
  return Array.isArray(unwrapped) ? unwrapped : []
}

/**
 * Tìm kiếm, lọc và sắp xếp dịch vụ công khai (UC05 — hỗ trợ cả khách vãng lai).
 * Endpoint: GET /api/public/services
 */
export const searchCustomerServices = async (params = {}) => {
  const response = await http.get('/public/services', {
    params: cleanParams(params),
  })
  const data = unwrapResponse(response.data)
  const items = Array.isArray(data)
    ? data
    : data?.items || data?.content || []

  return {
    items,
    page: data?.page ?? data?.number ?? Number(params.page || 0),
    size: data?.size ?? Number(params.size || 9),
    totalElements: data?.totalElements ?? items.length,
    totalPages: Math.max(1, data?.totalPages ?? 1),
  }
}

/**
 * Xem chi tiết một dịch vụ công khai (UC06 — hỗ trợ cả khách vãng lai).
 * Endpoint: GET /api/public/services/{id}
 */
export const getCustomerServiceDetail = async (serviceId) => {
  const response = await http.get(`/public/services/${serviceId}`)
  return unwrapResponse(response.data)
}

/**
 * Xem lịch rảnh và giá của dịch vụ công khai (UC38 — hỗ trợ cả khách vãng lai).
 * Endpoint: GET /api/v1/public/services/{serviceId}/available-slots
 */
export const getCustomerServiceAvailableSlots = async (serviceId, params = {}) => {
  const response = await http.get(
    `/v1/public/services/${serviceId}/available-slots`,
    { params: cleanParams(params) }
  )
  return unwrapResponse(response.data)
}

/**
 * Định dạng thời lượng gói dịch vụ dễ đọc: "60 phút", "90 phút", "2 giờ", "2 giờ 30 phút".
 */
export const formatDurationVi = (minutes) => {
  const m = Number(minutes || 0)
  if (!Number.isFinite(m) || m <= 0) return ''
  if (m < 120) return `${m} phút`
  const hours = Math.floor(m / 60)
  const rem = m % 60
  if (rem === 0) return `${hours} giờ`
  return `${hours} giờ ${rem} phút`
}

/**
 * Xem danh sách đánh giá công khai (VISIBLE) của một dịch vụ.
 * Endpoint: GET /api/public/services/{serviceId}/reviews
 */
export const getPublicServiceReviews = async (
  serviceId,
  { rating, page = 0, size = 5 } = {}
) => {
  const response = await http.get(`/public/services/${serviceId}/reviews`, {
    params: cleanParams({ rating, page, size }),
  })
  const data = unwrapResponse(response.data)
  const items = Array.isArray(data)
    ? data
    : data?.items || data?.content || []

  return {
    items,
    page: data?.page ?? data?.number ?? page,
    size: data?.size ?? size,
    totalElements: data?.totalElements ?? items.length,
    totalPages: Math.max(0, data?.totalPages ?? (items.length > 0 ? 1 : 0)),
  }
}

/**
 * Xem hồ sơ công khai của Nhà cung cấp (UC07 — hỗ trợ cả khách vãng lai).
 * Endpoint: GET /api/public/providers/{id}
 */
export const getPublicProviderProfile = async (providerId) => {
  const response = await http.get(`/public/providers/${providerId}`)
  return unwrapResponse(response.data)
}
