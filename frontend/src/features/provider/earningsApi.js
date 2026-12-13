import { http, unwrapResponse } from '../../lib/http'

const cleanParams = (raw = {}) => {
  const params = {}
  Object.entries(raw).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') {
      return
    }
    params[key] = value
  })
  return params
}

/* ============================================================================
 * UC23 — NHÀ CUNG CẤP XEM THU NHẬP
 * ========================================================================== */

export const getProviderEarningsSummary = async ({ from, to } = {}, config = {}) => {
  const params = cleanParams({ from, to })
  const response = await http.get('/v1/provider/earnings/summary', {
    params,
    signal: config.signal,
  })
  return unwrapResponse(response.data)
}

export const getProviderEarningsBookings = async (
  { from, to, page = 0, size = 15 } = {},
  config = {}
) => {
  const params = cleanParams({ from, to, page, size })
  const response = await http.get('/v1/provider/earnings/bookings', {
    params,
    signal: config.signal,
  })
  const unwrapped = unwrapResponse(response.data)
  const items = Array.isArray(unwrapped)
    ? unwrapped
    : unwrapped?.items || unwrapped?.content || []

  return {
    items,
    page: unwrapped?.page ?? unwrapped?.number ?? page,
    size: unwrapped?.size ?? size,
    totalElements: unwrapped?.totalElements ?? items.length,
    totalPages: unwrapped?.totalPages ?? (items.length > 0 ? 1 : 0),
  }
}
