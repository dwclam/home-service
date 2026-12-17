import { http, unwrapResponse } from '../../lib/http'

/**
 * Lấy danh sách thông báo của tài khoản hiện tại kèm unreadCount.
 * Endpoint: GET /api/v1/notifications
 */
export const getMyNotifications = async ({
  unreadOnly = false,
  page = 0,
  size = 15,
} = {}) => {
  const response = await http.get('/v1/notifications', {
    params: { unreadOnly, page, size },
  })
  const data = unwrapResponse(response.data)
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    unreadCount: Number(data?.unreadCount ?? 0),
    page: Number(data?.page ?? page),
    size: Number(data?.size ?? size),
    totalElements: Number(data?.totalElements ?? 0),
    totalPages: Number(data?.totalPages ?? 0),
  }
}

/**
 * Đánh dấu 1 thông báo là đã đọc.
 * Endpoint: POST /api/v1/notifications/{id}/read
 */
export const markNotificationRead = async (notificationId) => {
  const response = await http.post(`/v1/notifications/${notificationId}/read`, null)
  const data = unwrapResponse(response.data)
  return {
    unreadCount: Number(data?.unreadCount ?? 0),
  }
}

/**
 * Đánh dấu tất cả thông báo là đã đọc.
 * Endpoint: POST /api/v1/notifications/read-all
 */
export const markAllNotificationsRead = async () => {
  const response = await http.post('/v1/notifications/read-all', null)
  const data = unwrapResponse(response.data)
  return {
    updatedCount: Number(data?.updatedCount ?? 0),
    unreadCount: 0,
  }
}
