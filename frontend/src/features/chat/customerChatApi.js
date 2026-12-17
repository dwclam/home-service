import { http, unwrapResponse } from '../../lib/http'

/**
 * API #1: Mở hoặc lấy cuộc hội thoại duy nhất với một Nhà cung cấp (UC13).
 * Endpoint: POST /api/v1/customer/conversations
 * @param {{ providerId: number|string, bookingId?: number|string|null }} payload
 */
export const openCustomerConversation = async ({ providerId, bookingId } = {}) => {
  const body = {
    providerId: Number(providerId),
    ...(bookingId ? { bookingId: Number(bookingId) } : {}),
  }
  const response = await http.post('/v1/customer/conversations', body)
  return unwrapResponse(response.data)
}

/**
 * API #2: Lấy danh sách hộp thư chat của Khách hàng với các Nhà cung cấp (UC13).
 * Endpoint: GET /api/v1/customer/conversations?keyword=&unreadOnly=&page=0&size=20
 */
export const getCustomerConversations = async ({
  keyword = '',
  unreadOnly = false,
  page = 0,
  size = 20,
} = {}) => {
  const params = { page, size }
  if (typeof keyword === 'string' && keyword.trim() !== '') {
    params.keyword = keyword.trim()
  }
  if (unreadOnly) {
    params.unreadOnly = true
  }

  const response = await http.get('/v1/customer/conversations', { params })
  const data = unwrapResponse(response.data)
  const items = Array.isArray(data?.items) ? data.items : []

  return {
    items,
    page: data?.page ?? page,
    size: data?.size ?? size,
    totalElements: data?.totalElements ?? items.length,
    totalPages: Math.max(1, data?.totalPages ?? 1),
  }
}

/**
 * API #3: Xem chi tiết một cuộc hội thoại của Khách hàng với Nhà cung cấp (UC13).
 * Endpoint: GET /api/v1/customer/conversations/{id}
 */
export const getCustomerConversationDetail = async (conversationId) => {
  const response = await http.get(`/v1/customer/conversations/${conversationId}`)
  return unwrapResponse(response.data)
}

/**
 * API #4: Lấy lịch sử tin nhắn (cursor beforeId hoặc polling afterId) (UC13).
 * Tuyệt đối không truyền đồng thời beforeId và afterId.
 * Endpoint: GET /api/v1/customer/conversations/{id}/messages
 */
export const getCustomerConversationMessages = async (
  conversationId,
  { beforeId, afterId, limit = 30 } = {}
) => {
  const params = { limit }
  if (beforeId != null) {
    params.beforeId = beforeId
  } else if (afterId != null) {
    params.afterId = afterId
  }

  const response = await http.get(
    `/v1/customer/conversations/${conversationId}/messages`,
    { params }
  )
  return unwrapResponse(response.data)
}

/**
 * API #5: Gửi tin nhắn văn bản tới Nhà cung cấp (tùy chọn đính kèm bookingId đúng cặp) (UC13).
 * Endpoint: POST /api/v1/customer/conversations/{id}/messages
 */
export const sendCustomerConversationMessage = async (
  conversationId,
  { body = '', attachmentUrl, bookingId } = {}
) => {
  const payload = {
    body: String(body || '').trim(),
    ...(attachmentUrl ? { attachmentUrl } : {}),
    ...(bookingId ? { bookingId: Number(bookingId) } : {}),
  }
  const response = await http.post(
    `/v1/customer/conversations/${conversationId}/messages`,
    payload
  )
  return unwrapResponse(response.data)
}

/**
 * API #6: Đánh dấu đã đọc các tin nhắn từ Nhà cung cấp trong cuộc hội thoại (UC13).
 * Endpoint: POST /api/v1/customer/conversations/{id}/read
 */
export const markCustomerConversationRead = async (conversationId) => {
  const response = await http.post(
    `/v1/customer/conversations/${conversationId}/read`
  )
  return unwrapResponse(response.data)
}
