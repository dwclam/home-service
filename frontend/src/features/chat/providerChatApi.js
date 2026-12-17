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
    if (value === undefined || value === null || value === '') return
    params[key] = value
  })
  return params
}

/**
 * UC24 — Mở hoặc lấy cuộc hội thoại giữa NCC và Khách hàng.
 * Endpoint: POST /api/v1/provider/conversations
 */
export const openProviderConversation = async ({ customerId, bookingId } = {}) => {
  const payload = {}
  if (customerId) payload.customerId = Number(customerId)
  if (bookingId) payload.bookingId = Number(bookingId)

  const response = await http.post('/v1/provider/conversations', payload)
  return unwrapResponse(response.data)
}

/**
 * UC24 — Danh sách hộp thư chat của Nhà cung cấp.
 * Endpoint: GET /api/v1/provider/conversations
 */
export const getProviderConversations = async ({
  keyword,
  unreadOnly,
  page = 0,
  size = 20,
} = {}) => {
  const params = cleanParams({
    keyword: keyword?.trim(),
    unreadOnly: unreadOnly ? true : undefined,
    page,
    size,
  })
  const response = await http.get('/v1/provider/conversations', { params })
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
 * UC24 — Chi tiết một cuộc hội thoại của Nhà cung cấp.
 * Endpoint: GET /api/v1/provider/conversations/{id}
 */
export const getProviderConversationDetail = async (conversationId) => {
  const response = await http.get(`/v1/provider/conversations/${conversationId}`)
  return unwrapResponse(response.data)
}

/**
 * UC24 — Lịch sử tin nhắn cuộc hội thoại (cursor beforeId & polling afterId).
 * Endpoint: GET /api/v1/provider/conversations/{id}/messages
 */
export const getProviderConversationMessages = async (
  conversationId,
  { beforeId, afterId, limit = 30 } = {}
) => {
  const params = cleanParams({ beforeId, afterId, limit })
  const response = await http.get(
    `/v1/provider/conversations/${conversationId}/messages`,
    { params }
  )
  return unwrapResponse(response.data)
}

/**
 * UC24 — Gửi tin nhắn từ Nhà cung cấp tới Khách hàng.
 * Endpoint: POST /api/v1/provider/conversations/{id}/messages
 */
export const sendProviderConversationMessage = async (
  conversationId,
  { body = '', attachmentUrl, bookingId } = {}
) => {
  const payload = {
    body: String(body || '').trim(),
    ...(attachmentUrl ? { attachmentUrl } : {}),
    ...(bookingId ? { bookingId: Number(bookingId) } : {}),
  }
  const response = await http.post(
    `/v1/provider/conversations/${conversationId}/messages`,
    payload
  )
  return unwrapResponse(response.data)
}

/**
 * UC24 — Đánh dấu đã đọc tin nhắn từ Khách hàng.
 * Endpoint: POST /api/v1/provider/conversations/{id}/read
 */
export const markProviderConversationRead = async (conversationId) => {
  const response = await http.post(
    `/v1/provider/conversations/${conversationId}/read`
  )
  return unwrapResponse(response.data)
}
