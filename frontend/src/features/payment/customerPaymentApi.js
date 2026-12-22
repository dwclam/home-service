import { z } from 'zod'
import { http, unwrapResponse } from '../../lib/http'
import { generateClientRequestKey } from '../booking/api'

const DEPOSIT_REQUEST_KEY_PREFIX = 'nestify_deposit_req_'
const BALANCE_REQUEST_KEY_PREFIX = 'nestify_balance_req_'

const buildStorageKey = (prefix, bookingId) => `${prefix}${bookingId}`

const getOrCreateRequestKeyByPrefix = (prefix, bookingId) => {
  if (bookingId == null) return generateClientRequestKey()
  const storageKey = buildStorageKey(prefix, bookingId)
  try {
    const existing = sessionStorage.getItem(storageKey)
    if (existing && existing.trim()) {
      return existing.trim()
    }
    const created = generateClientRequestKey()
    sessionStorage.setItem(storageKey, created)
    return created
  } catch {
    return generateClientRequestKey()
  }
}

const resetRequestKeyByPrefix = (prefix, bookingId) => {
  const nextKey = generateClientRequestKey()
  if (bookingId == null) return nextKey
  const storageKey = buildStorageKey(prefix, bookingId)
  try {
    sessionStorage.setItem(storageKey, nextKey)
  } catch {
    // Bỏ qua nếu trình duyệt chặn sessionStorage
  }
  return nextKey
}

const clearRequestKeyByPrefix = (prefix, bookingId) => {
  if (bookingId == null) return
  const storageKey = buildStorageKey(prefix, bookingId)
  try {
    sessionStorage.removeItem(storageKey)
  } catch {
    // Bỏ qua nếu trình duyệt chặn sessionStorage
  }
}

/**
 * Bảng nhãn tiếng Việt chuẩn cho lý do phát sinh nghĩa vụ hoàn tiền.
 */
export const REFUND_REASON_LABELS = {
  CANCEL_POLICY: 'Hoàn tiền theo chính sách hủy đơn',
  DUPLICATE: 'Phát hiện thu trùng nhiều lượt thanh toán — cần hoàn lại',
  AMOUNT_MISMATCH: 'Số tiền thực thu không khớp yêu cầu — cần hoàn lại',
  LATE_AFTER_EXPIRY: 'Tiền về sau khi đơn hết hạn giữ chỗ — cần hoàn lại',
  INVALID_PHASE: 'Giao dịch phát sinh ở trạng thái đơn không hợp lệ — cần hoàn lại',
}

const ACCOUNT_NUMBER_RE = /^[A-Za-z0-9]{6,30}$/
const ACCOUNT_HOLDER_RE = /^[A-Za-z ]{2,150}$/

export const normalizeRefundAccountNumber = (value = '') =>
  String(value).replace(/\s+/g, '').toUpperCase()

export const normalizeRefundAccountHolder = (value = '') =>
  String(value)
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[đĐ]/g, 'D')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()

/**
 * Schema kiểm tra thông tin tài khoản nhận hoàn tiền của khách hàng (UC50).
 * Khớp quy tắc chuẩn hóa & kiểm tra với Backend CustomerRefundAccountService.
 */
export const customerRefundBankAccountSchema = z
  .object({
    bankName: z
      .string()
      .transform((val) => val.trim())
      .pipe(
        z
          .string()
          .min(2, 'Tên ngân hàng phải từ 2 đến 100 ký tự.')
          .max(100, 'Tên ngân hàng phải từ 2 đến 100 ký tự.')
      ),
    accountNumber: z
      .string()
      .refine(
        (val) => ACCOUNT_NUMBER_RE.test(String(val).replace(/\s+/g, '')),
        'Số tài khoản phải gồm 6–30 chữ số hoặc chữ cái không dấu.'
      ),
    accountHolderName: z
      .string()
      .refine(
        (val) => ACCOUNT_HOLDER_RE.test(normalizeRefundAccountHolder(val)),
        'Tên chủ tài khoản chỉ gồm chữ cái và khoảng trắng (2–150 ký tự).'
      ),
  })
  .superRefine((values, ctx) => {
    const normalizedNumber = normalizeRefundAccountNumber(values.accountNumber)
    if (!normalizedNumber) return

    const normalizedBank = values.bankName.replace(/\s+/g, '').toUpperCase()
    if (normalizedBank.includes(normalizedNumber)) {
      ctx.addIssue({
        code: 'custom',
        path: ['bankName'],
        message: 'Tên ngân hàng không được chứa số tài khoản.',
      })
    }

    const normalizedHolderNoSpaces = normalizeRefundAccountHolder(
      values.accountHolderName
    ).replace(/\s+/g, '')
    if (normalizedHolderNoSpaces.includes(normalizedNumber)) {
      ctx.addIssue({
        code: 'custom',
        path: ['accountHolderName'],
        message: 'Tên chủ tài khoản không được chứa số tài khoản.',
      })
    }
  })

/**
 * Lấy hoặc sinh mới khóa idempotency (UUID v4) cho lượt thanh toán cọc 30% theo từng đơn.
 */
export const getOrCreateDepositRequestKey = (bookingId) =>
  getOrCreateRequestKeyByPrefix(DEPOSIT_REQUEST_KEY_PREFIX, bookingId)

/**
 * Sinh mới khóa idempotency cho lượt thanh toán cọc 30%.
 */
export const resetDepositRequestKey = (bookingId) =>
  resetRequestKeyByPrefix(DEPOSIT_REQUEST_KEY_PREFIX, bookingId)

/**
 * Xóa khóa idempotency cọc 30% của đơn.
 */
export const clearDepositRequestKey = (bookingId) =>
  clearRequestKeyByPrefix(DEPOSIT_REQUEST_KEY_PREFIX, bookingId)

/**
 * Lấy hoặc sinh mới khóa idempotency (UUID v4) tách biệt cho lượt thanh toán 70% còn lại.
 */
export const getOrCreateBalanceRequestKey = (bookingId) =>
  getOrCreateRequestKeyByPrefix(BALANCE_REQUEST_KEY_PREFIX, bookingId)

/**
 * Sinh mới khóa idempotency cho lượt thanh toán 70% còn lại.
 */
export const resetBalanceRequestKey = (bookingId) =>
  resetRequestKeyByPrefix(BALANCE_REQUEST_KEY_PREFIX, bookingId)

/**
 * Xóa khóa idempotency 70% còn lại của đơn.
 */
export const clearBalanceRequestKey = (bookingId) =>
  clearRequestKeyByPrefix(BALANCE_REQUEST_KEY_PREFIX, bookingId)

/**
 * Khởi tạo hoặc lấy lại lượt thanh toán cọc 30% qua VNPay.
 * Endpoint: POST /api/v1/customer/bookings/{bookingId}/payments
 */
export const createDepositPayment = async (bookingId, clientRequestKey) => {
  const response = await http.post(`/v1/customer/bookings/${bookingId}/payments`, {
    kind: 'DEPOSIT',
    clientRequestKey,
  })
  return unwrapResponse(response.data)
}

/**
 * Khởi tạo hoặc lấy lại lượt thanh toán phần còn lại 70% qua VNPay.
 * Endpoint: POST /api/v1/customer/bookings/{bookingId}/payments
 */
export const createBalancePayment = async (bookingId, clientRequestKey) => {
  const response = await http.post(`/v1/customer/bookings/${bookingId}/payments`, {
    kind: 'BALANCE',
    clientRequestKey,
  })
  return unwrapResponse(response.data)
}

/**
 * Đọc trạng thái giao dịch thanh toán đã xác minh trong DB (chỉ đọc, không gọi VNPay).
 * Endpoint: GET /api/v1/customer/payments/{paymentId}
 */
export const getCustomerPaymentDetail = async (paymentId) => {
  const response = await http.get(`/v1/customer/payments/${paymentId}`)
  return unwrapResponse(response.data)
}

/**
 * Yêu cầu Backend chủ động đồng bộ trạng thái giao dịch qua VNPay QueryDR.
 * Endpoint: POST /api/v1/customer/payments/{paymentId}/sync
 */
export const syncCustomerPayment = async (paymentId) => {
  const response = await http.post(`/v1/customer/payments/${paymentId}/sync`, null)
  return unwrapResponse(response.data)
}

const getPaymentHistoryPage = async (path, filter = {}, signal) => {
  const params = {
    page: filter.page ?? 0,
    size: filter.size ?? 20,
  }

  if (
    filter.bookingId !== undefined &&
    filter.bookingId !== null &&
    String(filter.bookingId).trim() !== ''
  ) {
    const parsedBookingId = Number(filter.bookingId)
    if (Number.isSafeInteger(parsedBookingId) && parsedBookingId > 0) {
      params.bookingId = parsedBookingId
    }
  }

  if (typeof filter.keyword === 'string' && filter.keyword.trim() !== '') {
    params.keyword = filter.keyword.trim()
  }

  if (filter.kind === 'DEPOSIT' || filter.kind === 'BALANCE') {
    params.kind = filter.kind
  }

  if (filter.status && filter.status !== 'ALL') {
    params.status = filter.status
  }

  if (filter.createdFrom) {
    params.createdFrom = filter.createdFrom
  }

  if (filter.createdTo) {
    params.createdTo = filter.createdTo
  }

  const response = await http.get(path, { params, signal })
  const unwrapped = unwrapResponse(response.data)
  const items = Array.isArray(unwrapped?.items) ? unwrapped.items : []

  return {
    items,
    page: unwrapped?.page ?? params.page,
    size: unwrapped?.size ?? params.size,
    totalElements: unwrapped?.totalElements ?? items.length,
    totalPages: unwrapped?.totalPages ?? 0,
  }
}

export const getCustomerPayments = (filter, signal) =>
  getPaymentHistoryPage('/v1/customer/payments', filter, signal)

export const getCustomerPaymentOrders = (filter, signal) =>
  getPaymentHistoryPage('/v1/customer/payments/by-booking', filter, signal)

/**
 * Lấy thống kê tổng quan thanh toán & hoàn tiền của khách hàng (chỉ đọc, không gọi VNPay).
 * Endpoint: GET /api/v1/customer/payments/summary
 */
export const getCustomerPaymentSummary = async (signal) => {
  const response = await http.get('/v1/customer/payments/summary', { signal })
  const unwrapped = unwrapResponse(response.data)
  return {
    totalPaidVnd: Number(unwrapped?.totalPaidVnd ?? 0),
    totalRefundedVnd: Number(unwrapped?.totalRefundedVnd ?? 0),
    pendingPaymentCount: Number(unwrapped?.pendingPaymentCount ?? 0),
    pendingRefundCount: Number(unwrapped?.pendingRefundCount ?? 0),
    totalTransactionCount: Number(unwrapped?.totalTransactionCount ?? 0),
  }
}

/**
 * Lấy toàn bộ giao dịch, các lần hoàn và tổng thu/hoàn của một đơn đặt lịch (chỉ đọc).
 * Endpoint: GET /api/v1/customer/bookings/{bookingId}/payments
 */
export const getCustomerBookingPayments = async (bookingId, signal) => {
  const response = await http.get(`/v1/customer/bookings/${bookingId}/payments`, {
    signal,
  })
  return unwrapResponse(response.data)
}

/**
 * Khách hàng cung cấp hoặc cập nhật tài khoản ngân hàng nhận hoàn tiền cho đơn đặt lịch (UC50).
 * Endpoint: PUT /api/v1/customer/bookings/{bookingId}/refund-bank-account
 */
export const upsertCustomerRefundBankAccount = async (
  bookingId,
  { bankName, accountNumber, accountHolderName }
) => {
  const response = await http.put(
    `/v1/customer/bookings/${bookingId}/refund-bank-account`,
    {
      bankName: String(bankName || '').trim(),
      accountNumber: String(accountNumber || '').replace(/\s+/g, ''),
      accountHolderName: String(accountHolderName || '').trim(),
    }
  )
  return unwrapResponse(response.data)
}
