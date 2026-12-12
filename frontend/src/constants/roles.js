export const ROLES = {
  CUSTOMER: 'CUSTOMER',
  PROVIDER: 'PROVIDER',
  ADMIN: 'ADMIN',
}

export const ROLE_LABELS = {
  [ROLES.CUSTOMER]: 'Khách hàng',
  [ROLES.PROVIDER]: 'Nhà cung cấp',
  [ROLES.ADMIN]: 'Quản trị viên',
}

export const ROLE_DEFAULT_ROUTES = {
  [ROLES.CUSTOMER]: '/',
  [ROLES.PROVIDER]: '/provider',
  [ROLES.ADMIN]: '/admin/dashboard',
}

export const ROLE_LOGIN_ROUTES = {
  [ROLES.CUSTOMER]: '/login',
  [ROLES.PROVIDER]: '/provider/login',
  [ROLES.ADMIN]: '/admin/login',
}

/**
 * Trả về đường dẫn tương đối an toàn để điều hướng Khách hàng sau khi đăng nhập.
 * Chặn open-redirect (//) và không đưa Khách hàng vào các route thuộc vai trò khác.
 */
export function resolveCustomerReturnPath(fromState) {
  const raw =
    typeof fromState === 'string'
      ? fromState
      : fromState?.pathname
        ? `${fromState.pathname}${fromState.search || ''}${fromState.hash || ''}`
        : ''

  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return ROLE_DEFAULT_ROUTES[ROLES.CUSTOMER]
  }
  if (
    raw === '/login' ||
    raw === '/register' ||
    raw === '/verify-otp' ||
    raw === '/forgot-password' ||
    raw.startsWith('/forgot-password?') ||
    raw.startsWith('/provider') ||
    raw.startsWith('/admin')
  ) {
    return ROLE_DEFAULT_ROUTES[ROLES.CUSTOMER]
  }
  return raw
}

export default ROLES
