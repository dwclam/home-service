import { z } from 'zod'

/**
 * Schema đóng khiếu nại (Giải quyết / Từ chối) cho Admin (UC33).
 * Khớp AdminCloseComplaintRequest.java: resolution @NotBlank, 5..1000 ký tự.
 */
export const adminCloseComplaintSchema = z.object({
  resolution: z
    .string()
    .trim()
    .min(5, 'Nội dung kết luận xử lý phải từ 5 đến 1000 ký tự')
    .max(1000, 'Nội dung kết luận xử lý tối đa 1000 ký tự'),
})
