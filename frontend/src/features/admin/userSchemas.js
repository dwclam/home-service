import { z } from 'zod'

/**
 * Schema xác thực biểu mẫu khóa tài khoản người dùng.
 */
export const suspendUserSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập lý do khóa tài khoản')
    .max(500, 'Lý do tối đa 500 ký tự'),
})

/**
 * Schema xác thực biểu mẫu mở khóa tài khoản người dùng.
 */
export const unsuspendUserSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(500, 'Lý do tối đa 500 ký tự')
    .optional()
    .or(z.literal('')),
})
