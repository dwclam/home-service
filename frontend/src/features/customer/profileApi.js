import { http, unwrapResponse } from '../../lib/http'

/**
 * Lấy thông tin hồ sơ cá nhân của khách hàng đang đăng nhập (UC14).
 * Backend trả StandardResponse<CustomerProfileResponse>.
 */
export const getCustomerProfile = async () => {
  const response = await http.get('/v1/customer/profile')
  return unwrapResponse(response.data)
}

/**
 * Cập nhật tên hiển thị và số điện thoại của khách hàng (UC14).
 * Chuỗi rỗng hoặc chỉ gồm khoảng trắng ở trường phone sẽ được gửi là null để gỡ số điện thoại.
 * @param {{ displayName: string, phone?: string | null }} payload
 */
export const updateCustomerProfile = async ({ displayName, phone }) => {
  const response = await http.put('/v1/customer/profile', {
    displayName: displayName.trim(),
    phone: phone?.trim() || null,
  })
  return unwrapResponse(response.data)
}
