import { z } from 'zod'

/**
 * Schema xác thực form gửi đánh giá đơn đặt lịch đã hoàn thành (UC12).
 * Khớp CreateReviewRequest: rating (1..5 bắt buộc), comment (tùy chọn, tối đa 1000 ký tự).
 */
export const createReviewSchema = z.object({
  rating: z
    .number({ message: 'Vui lòng chọn số sao đánh giá.' })
    .int('Số sao không hợp lệ.')
    .min(1, 'Vui lòng chọn từ 1 đến 5 sao.')
    .max(5, 'Số sao tối đa là 5.'),
  comment: z
    .string()
    .trim()
    .max(1000, 'Nội dung đánh giá tối đa 1000 ký tự.')
    .optional()
    .or(z.literal('')),
})
