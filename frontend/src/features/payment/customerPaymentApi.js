import { http, unwrapResponse } from '../../lib/http'
import { generateClientRequestKey } from '../booking/api'

const DEPOSIT_REQUEST_KEY_PREFIX = 'nestify_deposit_req_'

const buildDepositStorageKey = (bookingId) =>
  `${DEPOSIT_REQUEST_KEY_PREFIX}${bookingId}`

/**
 * Bảng nhãn tiếng Việt chuẩn cho lý do phát sinh nghĩa vụ hoàn tiền.
 */
export const REFUND_REASON_LABELS = {
  CANCEL_POLICY: 'Hoàn tiền theo chính sách hủy đơn',
  DUPLICATE: 'Phát hiện thu trùng nhiều lượt cọc — cần hoàn lại',
  AMOUNT_MISMATCH: 'Số tiền thực thu không khớp yêu cầu — cần hoàn lại',
  LATE_AFTER_EXPIRY: 'Tiền về sau khi đơn hết hạn giữ chỗ — cần hoàn lại',
  INVALID_PHASE: 'Giao dịch phát sinh ở trạng thái đơn không hợp lệ — cần hoàn lại',
}

/**
 * Lấy hoặc sinh mới khóa idempotency (UUID v4) cho lượt thanh toán cọc theo từng đơn.
 * Chỉ lưu UUID ngẫu nhiên trong sessionStorage để chống bấm đúp, không lưu token hay mật khẩu.
 */
export const getOrCreateDepositRequestKey = (bookingId) => {
  if (bookingId == null) return generateClientRequestKey()
  const storageKey = buildDepositStorageKey(bookingId)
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

/**
 * Sinh mới khóa idempotency cho đơn (dùng khi bấm "Thử thanh toán lại" hoặc khi xung đột khóa).
 */
export const resetDepositRequestKey = (bookingId) => {
  const nextKey = generateClientRequestKey()
  if (bookingId == null) return nextKey
  const storageKey = buildDepositStorageKey(bookingId)
  try {
    sessionStorage.setItem(storageKey, nextKey)
  } catch {
    // Bỏ qua nếu trình duyệt chặn sessionStorage
  }
  return nextKey
}

/**
 * Xóa khóa idempotency của đơn sau khi đã thanh toán thành công hoặc đơn không còn thanh toán được.
 */
export const clearDepositRequestKey = (bookingId) => {
  if (bookingId == null) return
  const storageKey = buildDepositStorageKey(bookingId)
  try {
    sessionStorage.removeItem(storageKey)
  } catch {
    // Bỏ qua nếu trình duyệt chặn sessionStorage
  }
}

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
