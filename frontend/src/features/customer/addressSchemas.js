import { z } from 'zod'

/**
 * Schema xác thực biểu mẫu thêm mới và chỉnh sửa địa chỉ trong sổ địa chỉ khách hàng.
 */
export const addressFormSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, 'Tên gợi nhớ không được để trống')
    .max(100, 'Tên gợi nhớ tối đa 100 ký tự'),

  recipientName: z
    .string()
    .trim()
    .min(1, 'Tên người nhận không được để trống')
    .max(150, 'Tên người nhận tối đa 150 ký tự'),

  recipientPhone: z
    .string()
    .trim()
    .min(1, 'Số điện thoại người nhận không được để trống')
    .max(32, 'Số điện thoại tối đa 32 ký tự')
    .refine(
      (val) => /^(0|\+84)[35789][0-9]{8}$/.test(val.replace(/[\s.-]/g, '')),
      'Số điện thoại không hợp lệ (ví dụ: 0912345678)'
    ),

  city: z
    .string()
    .trim()
    .min(1, 'Tỉnh / Thành phố không được để trống')
    .max(150, 'Tỉnh / Thành phố tối đa 150 ký tự'),

  ward: z
    .string()
    .trim()
    .max(150, 'Phường / Xã tối đa 150 ký tự')
    .optional()
    .or(z.literal('')),

  addressLine: z
    .string()
    .trim()
    .min(1, 'Địa chỉ chi tiết không được để trống')
    .max(255, 'Địa chỉ chi tiết tối đa 255 ký tự'),

  instructions: z
    .string()
    .trim()
    .max(500, 'Chỉ dẫn đường đi tối đa 500 ký tự')
    .optional()
    .or(z.literal('')),

  isDefault: z.boolean().optional(),
})
