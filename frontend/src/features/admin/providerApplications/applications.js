import { formatDateVi, formatTimeVi } from '../../../lib/date'

export const PAGE_SIZE = 7
export const statusLabels = {
  PENDING_REVIEW: 'Chờ duyệt',
  PENDING_EMAIL: 'Chờ xác thực email',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Đã từ chối',
}

export const deliveryLabels = {
  SENT: 'Đã gửi mật khẩu tạm',
  FAILED: 'Gửi mật khẩu tạm thất bại',
  UNCONFIRMED: 'Chưa xác nhận được việc gửi mật khẩu tạm',
}

export function canReissue(application) {
  return application.status === 'APPROVED' &&
    ['FAILED', 'UNCONFIRMED'].includes(application.credentialsEmailStatus)
}

export function submittedAt(value) {
  const today = formatDateVi(new Date())
  const date = formatDateVi(value)
  if (today === date) return formatTimeVi(value)
  return today.slice(6) === date.slice(6) ? date.slice(0, 5) : date
}

export function documentLink(value) {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) ? url : null
  } catch {
    return null
  }
}
