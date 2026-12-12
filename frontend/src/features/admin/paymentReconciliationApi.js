import { z } from 'zod'
import { http, unwrapResponse } from '../../lib/http'
import { parseLocalDateKey } from '../../lib/date'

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

const normalizePageResponse = (unwrapped, fallbackPage = 0, fallbackSize = 20) => {
  const items = Array.isArray(unwrapped)
    ? unwrapped
    : unwrapped?.items || unwrapped?.content || []

  return {
    items,
    page: unwrapped?.page ?? unwrapped?.number ?? fallbackPage,
    size: unwrapped?.size ?? fallbackSize,
    totalElements: unwrapped?.totalElements ?? items.length,
    totalPages: unwrapped?.totalPages ?? (items.length > 0 ? 1 : 0),
  }
}

/**
 * Chuyển mốc ngày YYYY-MM-DD (giờ địa phương) sang ISO-8601 Instant cho khoảng nửa mở [from, to).
 * - isEndExclusive = false: 00:00:00.000 của ngày đó.
 * - isEndExclusive = true: 00:00:00.000 của ngày kế tiếp (để bao trọn ngày kết thúc).
 */
export const localDateKeyToInstantIso = (dateKey, isEndExclusive = false) => {
  const dateObj = parseLocalDateKey(dateKey)
  if (!dateObj) return undefined
  if (isEndExclusive) {
    dateObj.setDate(dateObj.getDate() + 1)
  }
  return dateObj.toISOString()
}

/**
 * Schema xác thực lý do đóng giao dịch chưa rõ kết quả sang thất bại.
 * Khớp backend: trim 10–500 ký tự.
 */
export const adminResolveUnknownPaymentSchema = z.object({
  reason: z
    .string()
    .transform((val) => val.trim())
    .pipe(
      z
        .string()
        .min(10, 'Vui lòng nhập lý do đối soát ít nhất 10 ký tự.')
        .max(500, 'Lý do đối soát tối đa 500 ký tự.')
    ),
})

/**
 * Đọc số giây cooldown từ header Retry-After khi gặp lỗi 429 PAYMENT_SYNC_TOO_SOON.
 */
export const extractRetryAfterSeconds = (error) => {
  const raw =
    error?.response?.headers?.['retry-after'] ??
    error?.response?.headers?.['Retry-After']
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 10
}

/* ============================================================================
 * UC46 — ADMIN THEO DÕI VÀ ĐỐI SOÁT GIAO DỊCH CỔNG
 * ========================================================================== */

export const getAdminPayments = async (filter = {}, config = {}) => {
  const params = cleanParams({
    bookingId: filter.bookingId ? Number(filter.bookingId) : undefined,
    customerId: filter.customerId ? Number(filter.customerId) : undefined,
    kind: filter.kind,
    status: filter.status,
    allocationStatus: filter.allocationStatus,
    refundReason: filter.refundReason,
    needsAttention: filter.needsAttention ? true : undefined,
    pendingRefundObligation: filter.pendingRefundObligation ? true : undefined,
    keyword: filter.keyword?.trim(),
    createdFrom: filter.createdFrom
      ? localDateKeyToInstantIso(filter.createdFrom, false)
      : undefined,
    createdTo: filter.createdTo
      ? localDateKeyToInstantIso(filter.createdTo, true)
      : undefined,
    page: filter.page ?? 0,
    size: filter.size ?? 20,
  })

  const response = await http.get('/v1/admin/payments', {
    params,
    signal: config.signal,
  })
  return normalizePageResponse(
    unwrapResponse(response.data),
    filter.page ?? 0,
    filter.size ?? 20
  )
}

export const getAdminPaymentDetail = async (paymentId, config = {}) => {
  const response = await http.get(`/v1/admin/payments/${paymentId}`, {
    signal: config.signal,
  })
  return unwrapResponse(response.data)
}

export const getAdminGatewayEvents = async (filter = {}, config = {}) => {
  const hasPaymentTxId =
    filter.paymentTransactionId !== undefined &&
    filter.paymentTransactionId !== null &&
    String(filter.paymentTransactionId).trim() !== ''

  const params = cleanParams({
    processingStatus: filter.processingStatus,
    eventType: filter.eventType,
    paymentTransactionId: hasPaymentTxId
      ? Number(filter.paymentTransactionId)
      : undefined,
    orphanOnly: !hasPaymentTxId && filter.orphanOnly ? true : undefined,
    keyword: filter.keyword?.trim(),
    receivedFrom: filter.receivedFrom
      ? localDateKeyToInstantIso(filter.receivedFrom, false)
      : undefined,
    receivedTo: filter.receivedTo
      ? localDateKeyToInstantIso(filter.receivedTo, true)
      : undefined,
    page: filter.page ?? 0,
    size: filter.size ?? 20,
  })

  const response = await http.get('/v1/admin/gateway-events', {
    params,
    signal: config.signal,
  })
  return normalizePageResponse(
    unwrapResponse(response.data),
    filter.page ?? 0,
    filter.size ?? 20
  )
}

export const syncAdminPayment = async (paymentId) => {
  const response = await http.post(`/v1/admin/payments/${paymentId}/sync`, null)
  return {
    data: unwrapResponse(response.data),
    message:
      response.data?.message || 'Đồng bộ trạng thái giao dịch thanh toán thành công.',
  }
}

export const reprocessAdminGatewayEvent = async (eventId) => {
  const response = await http.post(
    `/v1/admin/gateway-events/${eventId}/reprocess`,
    null
  )
  return {
    data: unwrapResponse(response.data),
    message:
      response.data?.message || 'Xử lý lại sự kiện cổng thanh toán hoàn tất.',
  }
}

export const resolveAdminUnknownPaymentFailed = async (paymentId, { reason }) => {
  const response = await http.post(
    `/v1/admin/payments/${paymentId}/resolve-failed`,
    { reason: reason.trim() }
  )
  return {
    data: unwrapResponse(response.data),
    message:
      response.data?.message || 'Đã đóng giao dịch chưa thu thành thất bại.',
  }
}
