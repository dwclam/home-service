import { http, unwrapResponse } from '../../lib/http'

/**
 * Lấy danh sách địa chỉ đã lưu của khách hàng đang đăng nhập (mặc định lên đầu, mới nhất trước).
 * Backend trả StandardResponse<AddressResponse[]>.
 */
export const getCustomerAddresses = async () => {
  const response = await http.get('/v1/customer/addresses')
  const unwrapped = unwrapResponse(response.data)
  return Array.isArray(unwrapped) ? unwrapped : []
}

/**
 * Thêm mới một địa chỉ vào sổ địa chỉ khách hàng.
 * Backend trả StandardResponse<AddressResponse>.
 */
export const createCustomerAddress = async (payload) => {
  const response = await http.post('/v1/customer/addresses', {
    label: payload.label.trim(),
    recipientName: payload.recipientName.trim(),
    recipientPhone: payload.recipientPhone.trim(),
    addressLine: payload.addressLine.trim(),
    ward: payload.ward?.trim() || null,
    city: payload.city.trim(),
    instructions: payload.instructions?.trim() || null,
    isDefault: Boolean(payload.isDefault),
  })
  return unwrapResponse(response.data)
}

/**
 * Cập nhật thông tin một địa chỉ đã lưu (không gửi isDefault vì đặt mặc định có API riêng).
 */
export const updateCustomerAddress = async (id, payload) => {
  const response = await http.put(`/v1/customer/addresses/${id}`, {
    label: payload.label.trim(),
    recipientName: payload.recipientName.trim(),
    recipientPhone: payload.recipientPhone.trim(),
    addressLine: payload.addressLine.trim(),
    ward: payload.ward?.trim() || null,
    city: payload.city.trim(),
    instructions: payload.instructions?.trim() || null,
  })
  return unwrapResponse(response.data)
}

/**
 * Đặt một địa chỉ làm địa chỉ mặc định.
 */
export const setDefaultCustomerAddress = async (id) => {
  const response = await http.put(`/v1/customer/addresses/${id}/default`)
  return unwrapResponse(response.data)
}

/**
 * Lưu trữ (xóa mềm) địa chỉ khỏi sổ; không ảnh hưởng dữ liệu đơn đặt lịch cũ.
 */
export const archiveCustomerAddress = async (id) => {
  await http.delete(`/v1/customer/addresses/${id}`)
}
