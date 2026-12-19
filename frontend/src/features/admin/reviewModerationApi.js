import { z } from 'zod'
import { http, unwrapResponse } from '../../lib/http'

export const hideReviewSchema = z.object({
  reason: z
    .string()
    .max(500, 'Lý do ẩn tối đa 500 ký tự.')
    .transform((val) => val.trim())
    .pipe(
      z
        .string()
        .min(1, 'Vui lòng nhập lý do ẩn đánh giá.')
        .max(500, 'Lý do ẩn tối đa 500 ký tự.')
    ),
})

export const getAdminReviews = async (filter = {}, config = {}) => {
  const params = {
    page: filter.page ?? 0,
    size: filter.size ?? 10,
  }
  if (filter.status && filter.status !== 'ALL') {
    params.status = filter.status
  }
  if (filter.rating && filter.rating !== 'ALL') {
    params.rating = Number(filter.rating)
  }
  if (filter.providerId) {
    params.providerId = Number(filter.providerId)
  }

  const response = await http.get('/v1/admin/reviews', {
    params,
    signal: config.signal,
  })
  const unwrapped = unwrapResponse(response.data)
  const items = Array.isArray(unwrapped)
    ? unwrapped
    : unwrapped?.items || unwrapped?.content || []

  return {
    items,
    page: unwrapped?.page ?? unwrapped?.number ?? params.page,
    size: unwrapped?.size ?? params.size,
    totalElements: unwrapped?.totalElements ?? items.length,
    totalPages: unwrapped?.totalPages ?? (items.length > 0 ? 1 : 0),
  }
}

export const getAdminReviewDetail = async (reviewId) => {
  const response = await http.get(`/v1/admin/reviews/${reviewId}`)
  return unwrapResponse(response.data)
}

export const hideAdminReview = async (reviewId, { reason }) => {
  const response = await http.post(`/v1/admin/reviews/${reviewId}/hide`, {
    reason: String(reason || '').trim(),
  })
  return {
    data: unwrapResponse(response.data),
    message: response.data?.message || 'Đã ẩn đánh giá.',
  }
}

export const unhideAdminReview = async (reviewId, { reason } = {}) => {
  const trimmed = reason?.trim()
  const response = await http.post(
    `/v1/admin/reviews/${reviewId}/unhide`,
    trimmed ? { reason: trimmed } : {}
  )
  return {
    data: unwrapResponse(response.data),
    message: response.data?.message || 'Đã hiện lại đánh giá.',
  }
}
