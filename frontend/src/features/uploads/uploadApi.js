import { http, unwrapResponse } from '../../lib/http'

export const MAX_UPLOAD_IMAGE_BYTES = 5 * 1024 * 1024
export const ACCEPTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]
export const IMAGE_FILE_ACCEPT = '.jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif'

/**
 * Kiểm tra tệp ảnh phía client trước khi upload (JPG/PNG/WEBP/GIF, tối đa 5MB).
 */
export const validateImageFile = (file) => {
  if (!file) {
    return 'Vui lòng chọn tệp ảnh.'
  }
  if (file.size <= 0) {
    return 'Tệp ảnh không được để trống.'
  }
  if (file.size > MAX_UPLOAD_IMAGE_BYTES) {
    return 'Kích thước ảnh tối đa 5MB.'
  }
  if (file.type && !ACCEPTED_IMAGE_MIME_TYPES.includes(file.type)) {
    return 'Chỉ chấp nhận ảnh định dạng JPG, PNG, WEBP hoặc GIF.'
  }
  return ''
}

/**
 * Tải 1 ảnh lên hạ tầng /api/v1/uploads/images (dùng chung cho Chat & Khiếu nại).
 * Trả về { url, fileName, contentType, size }.
 */
export const uploadImageFile = async (file) => {
  const validationError = validateImageFile(file)
  if (validationError) {
    throw new Error(validationError)
  }

  const formData = new FormData()
  formData.append('file', file)

  const response = await http.post('/v1/uploads/images', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  })
  return unwrapResponse(response.data)
}
