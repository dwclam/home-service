import { z } from 'zod'
import { http, unwrapResponse } from '../../lib/http'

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

const normalizePage = (unwrapped, fallbackPage = 0, fallbackSize = 20) => {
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

/* ============================================================================
 * VALIDATION SCHEMAS (UC44, UC47, UC48)
 * ========================================================================== */

export const finalizeSettlementSchema = z.object({
  note: z
    .string()
    .transform((val) => val.trim())
    .pipe(z.string().max(500, 'Ghi chú tối đa 500 ký tự.'))
    .optional()
    .or(z.literal('')),
})

export const reopenSettlementSchema = z.object({
  reason: z
    .string()
    .max(500, 'Lý do tối đa 500 ký tự.')
    .transform((val) => val.trim())
    .pipe(
      z
        .string()
        .min(5, 'Lý do thu hồi đối soát phải từ 5 đến 500 ký tự.')
        .max(500, 'Lý do tối đa 500 ký tự.')
    ),
})

export const confirmPayoutSchema = z.object({
  externalTransferReference: z
    .string()
    .refine(
      (val) => !/[\r\n]/.test(val),
      'Mã giao dịch chuyển khoản phải nằm trên một dòng.'
    )
    .transform((val) => val.trim())
    .pipe(
      z
        .string()
        .min(3, 'Mã giao dịch ngân hàng phải từ 3 đến 150 ký tự.')
        .max(150, 'Mã giao dịch ngân hàng tối đa 150 ký tự.')
    ),
  processingFeeVnd: z.preprocess(
    (val) =>
      val === '' || val === null || val === undefined ? undefined : Number(val),
    z
      .number({ error: 'Phí chuyển khoản phải là số nguyên không âm.' })
      .int('Phí chuyển khoản phải là số nguyên VND.')
      .min(0, 'Phí chuyển khoản không được âm.')
      .optional()
  ),
  receiptUrl: z
    .string()
    .transform((val) => val.trim())
    .refine(
      (val) =>
        val === '' ||
        (/^https?:\/\/\S+$/i.test(val) && val.length <= 1000),
      'Đường dẫn chứng từ phải bắt đầu bằng http:// hoặc https:// và không chứa khoảng trắng.'
    )
    .optional()
    .or(z.literal('')),
})

export const failPayoutSchema = z.object({
  reason: z
    .string()
    .max(500, 'Lý do tối đa 500 ký tự.')
    .transform((val) => val.trim())
    .pipe(
      z
        .string()
        .min(5, 'Vui lòng nhập lý do từ 5 đến 500 ký tự.')
        .max(500, 'Lý do tối đa 500 ký tự.')
    ),
})

export const unverifyProviderBankSchema = z.object({
  reason: z
    .string()
    .max(500, 'Lý do tối đa 500 ký tự.')
    .transform((val) => val.trim())
    .pipe(
      z
        .string()
        .min(5, 'Lý do gỡ xác minh phải từ 5 đến 500 ký tự.')
        .max(500, 'Lý do tối đa 500 ký tự.')
    ),
})

/* ============================================================================
 * UC47 — ADMIN LẬP VÀ CHỐT ĐỐI SOÁT ĐƠN HÀNG
 * ========================================================================== */

export const getAdminBookingSettlement = async (bookingId, config = {}) => {
  const response = await http.get(`/v1/admin/bookings/${bookingId}/settlement`, {
    signal: config.signal,
  })
  return unwrapResponse(response.data)
}

export const finalizeAdminBookingSettlement = async (
  bookingId,
  { note } = {}
) => {
  const trimmed = note?.trim()
  const body = trimmed ? { note: trimmed } : {}
  const response = await http.post(
    `/v1/admin/bookings/${bookingId}/finalize-settlement`,
    body
  )
  return {
    data: unwrapResponse(response.data),
    message:
      response.data?.message || 'Đã chốt đối soát đơn đặt lịch thành công.',
  }
}

export const reopenAdminBookingSettlement = async (bookingId, { reason }) => {
  const response = await http.post(
    `/v1/admin/bookings/${bookingId}/reopen-settlement`,
    { reason: String(reason || '').trim() }
  )
  return {
    data: unwrapResponse(response.data),
    message:
      response.data?.message || 'Đã thu hồi bản chốt đối soát về trạng thái chờ.',
  }
}

/* ============================================================================
 * UC48 — ADMIN DUYỆT & CHUYỂN TIỀN CHI TRẢ NHÀ CUNG CẤP
 * ========================================================================== */

export const getAdminPayouts = async (filter = {}, config = {}) => {
  const params = cleanParams({
    status: filter.status,
    providerId: filter.providerId ? Number(filter.providerId) : undefined,
    bookingId: filter.bookingId ? Number(filter.bookingId) : undefined,
    keyword: filter.keyword?.trim(),
    page: filter.page ?? 0,
    size: filter.size ?? 20,
  })
  const response = await http.get('/v1/admin/payouts', {
    params,
    signal: config.signal,
  })
  return normalizePage(
    unwrapResponse(response.data),
    filter.page ?? 0,
    filter.size ?? 20
  )
}

export const getAdminPayoutDetail = async (payoutId, config = {}) => {
  const response = await http.get(`/v1/admin/payouts/${payoutId}`, {
    signal: config.signal,
  })
  return unwrapResponse(response.data)
}

export const createAdminPayout = async (bookingId) => {
  const response = await http.post(`/v1/admin/bookings/${bookingId}/payouts`, {})
  return {
    data: unwrapResponse(response.data),
    message:
      response.data?.message || 'Đã lập phiếu chi trả cho Nhà cung cấp.',
  }
}

export const confirmAdminPayoutSucceeded = async (
  payoutId,
  { externalTransferReference, receiptUrl, processingFeeVnd }
) => {
  const body = {
    externalTransferReference: String(externalTransferReference || '').trim(),
    ...(receiptUrl?.trim() ? { receiptUrl: receiptUrl.trim() } : {}),
    ...(processingFeeVnd !== undefined &&
    processingFeeVnd !== null &&
    processingFeeVnd !== ''
      ? { processingFeeVnd: Number(processingFeeVnd) }
      : {}),
  }
  const response = await http.post(
    `/v1/admin/payouts/${payoutId}/confirm-succeeded`,
    body
  )
  return {
    data: unwrapResponse(response.data),
    message:
      response.data?.message || 'Đã xác nhận chuyển tiền cho Nhà cung cấp.',
  }
}

export const markAdminPayoutFailed = async (payoutId, { reason }) => {
  const response = await http.post(`/v1/admin/payouts/${payoutId}/mark-failed`, {
    reason: String(reason || '').trim(),
  })
  return {
    data: unwrapResponse(response.data),
    message:
      response.data?.message || 'Đã đánh dấu phiếu chi trả thất bại / hủy.',
  }
}

/* ============================================================================
 * UC44 — ADMIN XÁC MINH TÀI KHOẢN NGÂN HÀNG NHÀ CUNG CẤP
 * ========================================================================== */

export const getAdminProviderBankAccounts = async (
  filter = {},
  config = {}
) => {
  const params = cleanParams({
    status: filter.status,
    keyword: filter.keyword?.trim(),
    page: filter.page ?? 0,
    size: filter.size ?? 20,
  })
  const response = await http.get('/v1/admin/provider-bank-accounts', {
    params,
    signal: config.signal,
  })
  return normalizePage(
    unwrapResponse(response.data),
    filter.page ?? 0,
    filter.size ?? 20
  )
}

export const getAdminProviderBankAccountDetail = async (
  providerId,
  config = {}
) => {
  const response = await http.get(
    `/v1/admin/provider-bank-accounts/${providerId}`,
    { signal: config.signal }
  )
  return unwrapResponse(response.data)
}

export const verifyAdminProviderBankAccount = async (providerId) => {
  const response = await http.post(
    `/v1/admin/provider-bank-accounts/${providerId}/verify`,
    {}
  )
  return {
    data: unwrapResponse(response.data),
    message:
      response.data?.message ||
      'Đã xác minh tài khoản ngân hàng của Nhà cung cấp.',
  }
}

export const unverifyAdminProviderBankAccount = async (
  providerId,
  { reason }
) => {
  const response = await http.post(
    `/v1/admin/provider-bank-accounts/${providerId}/unverify`,
    { reason: String(reason || '').trim() }
  )
  return {
    data: unwrapResponse(response.data),
    message:
      response.data?.message || 'Đã gỡ xác minh tài khoản ngân hàng NCC.',
  }
}
