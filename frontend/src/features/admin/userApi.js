import { http, unwrapResponse } from '../../lib/http'

/**
 * Lấy danh sách tài khoản người dùng cho Quản trị viên (phân trang, lọc, tìm kiếm).
 * Endpoint Backend: GET /api/v1/admin/users (StandardResponse<PageResponse<AdminUserSummaryResponse>>).
 */
export const getAdminUsers = async (
  {
    type,
    status,
    keyword,
    page = 0,
    size = 10,
  } = {},
  config = {}
) => {
  const params = { page, size }

  if (type && type !== 'ALL') {
    params.type = type
  }
  if (status && status !== 'ALL') {
    params.status = status
  }
  if (typeof keyword === 'string' && keyword.trim() !== '') {
    params.keyword = keyword.trim()
  }

  const response = await http.get('/v1/admin/users', {
    params,
    signal: config.signal,
  })
  return unwrapResponse(response.data)
}

/**
 * Lấy chi tiết tài khoản người dùng theo id.
 * Endpoint: GET /api/v1/admin/users/{id} (StandardResponse<AdminUserDetailResponse>).
 */
export const getAdminUserDetail = async (id, config = {}) => {
  const response = await http.get(`/v1/admin/users/${id}`, {
    params: config.includeSuspensionHistory ? { includeSuspensionHistory: true } : undefined,
    signal: config.signal,
  })
  return unwrapResponse(response.data)
}

/**
 * Khóa tài khoản người dùng đang hoạt động kèm lý do bắt buộc.
 * Endpoint: POST /api/v1/admin/users/{id}/suspend (StandardResponse<AdminUserDetailResponse>).
 */
export const suspendAdminUser = async (id, { reason }) => {
  const response = await http.post(`/v1/admin/users/${id}/suspend`, {
    reason: reason.trim(),
  })
  return unwrapResponse(response.data)
}

/**
 * Mở khóa tài khoản người dùng đang bị khóa (lý do/ghi chú tùy chọn).
 * Endpoint: POST /api/v1/admin/users/{id}/unsuspend (StandardResponse<AdminUserDetailResponse>).
 */
export const unsuspendAdminUser = async (id, { reason } = {}) => {
  const cleanReason = typeof reason === 'string' ? reason.trim() : ''
  const response = await http.post(
    `/v1/admin/users/${id}/unsuspend`,
    cleanReason ? { reason: cleanReason } : {}
  )
  return unwrapResponse(response.data)
}
