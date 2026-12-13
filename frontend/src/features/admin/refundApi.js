import { z } from 'zod'
import { http, unwrapResponse } from '../../lib/http'
import { localDateKeyToInstantIso } from './paymentReconciliationApi'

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

export const REFUND_FAILURE_CODES = [
  'INVALID_BANK_ACCOUNT',
  'HOLDER_NAME_MISMATCH',
  'BANK_REJECTED',
  'CANCELLED_BY_ADMIN',
]

export const adminCreateRefundSchema = z.object({
  note: z
    .string()
    .transform((val) => val.trim())
    .pipe(z.string().max(500, 'Ghi chú tối đa 500 ký tự.'))
    .optional()
    .or(z.literal('')),
})

export const adminConfirmRefundSchema = z.object({
  externalRefundId: z
    .string()
    .transform((val) => val.trim())
    .pipe(
      z
        .string()
        .min(3, 'Mã giao dịch chuyển khoản phải có ít nhất 3 ký tự.')
        .max(150, 'Mã giao dịch chuyển khoản tối đa 150 ký tự.')
    ),
  processingFeeVnd: z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? undefined : Number(val)),
    z
      .number({
        error: 'Phí chuyển khoản phải là số nguyên không âm.',
      })
      .int('Phí chuyển khoản phải là số nguyên VND.')
      .min(0, 'Phí chuyển khoản không được âm.')
      .optional()
  ),
  note: z
    .string()
    .transform((val) => val.trim())
    .pipe(z.string().max(500, 'Ghi chú tối đa 500 ký tự.'))
    .optional()
    .or(z.literal('')),
})

export const adminFailRefundSchema = z.object({
  failureCode: z.enum(REFUND_FAILURE_CODES, {
    message: 'Vui lòng chọn mã lý do thất bại.',
  }),
  reason: z
    .string()
    .transform((val) => val.trim())
    .pipe(
      z
        .string()
        .min(10, 'Lý do thất bại phải có ít nhất 10 ký tự.')
        .max(500, 'Lý do thất bại tối đa 500 ký tự.')
    ),
})

/* ============================================================================
 * UC50 — ADMIN QUẢN LÝ & XỬ LÝ HOÀN TIỀN THỦ CÔNG
 * ========================================================================== */

export const getAdminRefunds = async (filter = {}, config = {}) => {
  const params = cleanParams({
    status: filter.status,
    bookingId: filter.bookingId ? Number(filter.bookingId) : undefined,
    paymentTransactionId: filter.paymentTransactionId
      ? Number(filter.paymentTransactionId)
      : undefined,
    customerId: filter.customerId ? Number(filter.customerId) : undefined,
    keyword: filter.keyword?.trim(),
    requestedFrom: filter.requestedFrom
      ? localDateKeyToInstantIso(filter.requestedFrom, false)
      : undefined,
    requestedTo: filter.requestedTo
      ? localDateKeyToInstantIso(filter.requestedTo, true)
      : undefined,
    page: filter.page ?? 0,
    size: filter.size ?? 20,
  })

  const response = await http.get('/v1/admin/refunds', {
    params,
    signal: config.signal,
  })
  return normalizePageResponse(
    unwrapResponse(response.data),
    filter.page ?? 0,
    filter.size ?? 20
  )
}

export const getAdminRefundDetail = async (refundId, config = {}) => {
  const response = await http.get(`/v1/admin/refunds/${refundId}`, {
    signal: config.signal,
  })
  return unwrapResponse(response.data)
}

export const createAdminRefund = async (paymentId, { note } = {}) => {
  const trimmedNote = note?.trim()
  const body = trimmedNote ? { note: trimmedNote } : {}
  const response = await http.post(`/v1/admin/payments/${paymentId}/refunds`, body)
  return {
    data: unwrapResponse(response.data),
    message: response.data?.message || 'Đã tạo lệnh hoàn tiền mới.',
  }
}

export const confirmAdminRefundSucceeded = async (
  refundId,
  { externalRefundId, processingFeeVnd, note }
) => {
  const body = {
    externalRefundId: externalRefundId.trim(),
    ...(processingFeeVnd !== undefined && processingFeeVnd !== null && processingFeeVnd !== ''
      ? { processingFeeVnd: Number(processingFeeVnd) }
      : {}),
    ...(note?.trim() ? { note: note.trim() } : {}),
  }
  const response = await http.post(
    `/v1/admin/refunds/${refundId}/confirm-succeeded`,
    body
  )
  return {
    data: unwrapResponse(response.data),
    message: response.data?.message || 'Đã xác nhận chuyển khoản hoàn tiền thành công.',
  }
}

export const markAdminRefundFailed = async (refundId, { failureCode, reason }) => {
  const response = await http.post(`/v1/admin/refunds/${refundId}/mark-failed`, {
    failureCode,
    reason: reason.trim(),
  })
  return {
    data: unwrapResponse(response.data),
    message: response.data?.message || 'Đã ghi nhận lệnh hoàn tiền thất bại.',
  }
}
