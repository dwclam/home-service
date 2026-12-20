import { ROLES, ROLE_LABELS } from '../../../constants/roles'

export const roleLabels = { ...ROLE_LABELS, [ROLES.PROVIDER]: 'Đối tác' }
export const statusLabels = {
  ACTIVE: 'Hoạt động',
  PENDING_EMAIL: 'Chờ xác thực',
  SUSPENDED: 'Đã khóa',
}

export function readUserFilters(params) {
  const type = params.get('type')
  const status = params.get('status')
  const page = Number(params.get('page'))
  return {
    keyword: params.get('keyword')?.trim() || '',
    type: Object.hasOwn(roleLabels, type) ? type : '',
    status: Object.hasOwn(statusLabels, status) ? status : '',
    page: Number.isSafeInteger(page) && page > 0 ? page : 0,
    size: 10,
  }
}

export function getAccessAction(user, currentId) {
  if (user.status === 'SUSPENDED') return 'Mở khóa tài khoản'
  if (user.status === 'ACTIVE' && user.accountType !== ROLES.ADMIN && String(user.id) !== String(currentId)) {
    return 'Khóa tài khoản'
  }
  return null
}
