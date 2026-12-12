import { z } from 'zod'

/**
 * Schema xác thực biểu mẫu cập nhật hồ sơ cá nhân khách hàng.
 */
export const updateCustomerProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Họ và tên không được để trống')
    .max(150, 'Họ và tên tối đa 150 ký tự'),

  phone: z
    .string()
    .trim()
    .max(32, 'Số điện thoại tối đa 32 ký tự')
    .optional()
    .or(z.literal(''))
    .refine(
      (val) =>
        !val || /^(0|\+84)[35789][0-9]{8}$/.test(val.replace(/[\s.-]/g, '')),
      'Số điện thoại không hợp lệ (ví dụ: 0912345678)'
    ),
})
