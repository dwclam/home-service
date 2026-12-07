import { http, unwrapResponse } from '../../lib/http'

/**
 * Lấy đánh giá hiện có của khách hàng cho một đơn đặt lịch (UC12).
 * Backend trả 404 khi đơn chưa được đánh giá -> trả về null để UI hiển thị form đánh giá.
 * Endpoint: GET /api/v1/customer/bookings/{bookingId}/review
 */
export const getMyBookingReview = async (bookingId) => {
  try {
    const response = await http.get(`/v1/customer/bookings/${bookingId}/review`)
    return unwrapResponse(response.data)
  } catch (error) {
    if (error?.response?.status === 404) {
      return null
    }
    throw error
  }
}

/**
 * Gửi đánh giá mới cho đơn đặt lịch đã hoàn thành (UC12).
 * Mỗi đơn chỉ được đánh giá 1 lần, không sửa/xóa.
 * Endpoint: POST /api/v1/customer/bookings/{bookingId}/review
 * @param {number|string} bookingId
 * @param {{ rating: number, comment?: string | null }} payload
 */
export const createMyBookingReview = async (bookingId, { rating, comment }) => {
  const response = await http.post(`/v1/customer/bookings/${bookingId}/review`, {
    rating: Number(rating),
    comment: comment?.trim() || null,
  })
  return unwrapResponse(response.data)
}
