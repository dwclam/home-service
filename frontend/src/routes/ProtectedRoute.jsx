import { useState } from 'react'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Loader2, ShieldAlert, ArrowLeft } from 'lucide-react'
import { useAuthStore } from '../features/auth/authStore'
import { logout } from '../features/auth/api'
import { clearCsrfToken } from '../lib/http'
import { broadcastAuthLogout } from '../lib/authBroadcast'
import {
  ROLE_DEFAULT_ROUTES,
  ROLE_LABELS,
  ROLE_LOGIN_ROUTES,
} from '../constants/roles'
import { Button } from '../components/ui/Button'

export const ProtectedRoute = ({ allowedRoles = [], children }) => {
  const location = useLocation()
  const navigate = useNavigate()
  const { isAuthenticated, isInitialized, account, clearAuth } = useAuthStore()
  const [isSwitchingAccount, setIsSwitchingAccount] = useState(false)

  if (!isInitialized) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 font-sans">
        <Loader2 className="w-10 h-10 text-primary-500 animate-spin mb-3" />
        <p className="text-sm font-medium text-neutral-500">
          Đang khởi tạo phiên làm việc...
        </p>
      </div>
    )
  }

  if (!isAuthenticated) {
    const defaultLoginPath =
      (Array.isArray(allowedRoles) && allowedRoles.length > 0
        ? ROLE_LOGIN_ROUTES[allowedRoles[0]]
        : null) || '/login'
    return <Navigate to={defaultLoginPath} replace state={{ from: location }} />
  }

  const userRole = account?.accountType || account?.role
  if (
    Array.isArray(allowedRoles) &&
    allowedRoles.length > 0 &&
    !allowedRoles.includes(userRole)
  ) {
    const requiredRole = allowedRoles[0]
    const requiredRoleLabel = ROLE_LABELS[requiredRole] || requiredRole
    const loginPath = ROLE_LOGIN_ROUTES[requiredRole] || '/login'
    const userPortalPath = ROLE_DEFAULT_ROUTES[userRole] || '/'

    const handleSwitchRole = async () => {
      setIsSwitchingAccount(true)
      try {
        await logout()
      } catch (err) {
        console.warn('Logout network error while switching role:', err)
      } finally {
        clearCsrfToken()
        clearAuth()
        broadcastAuthLogout()
        setIsSwitchingAccount(false)
        navigate(loginPath, { replace: true })
      }
    }

    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 px-4 font-sans">
        <div className="max-w-lg w-full bg-white border border-neutral-200 rounded-lg shadow-sm p-6 text-center">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-[17px] font-semibold text-ink mb-2">
            Giới hạn quyền truy cập
          </h1>
          <p className="text-sm text-neutral-500 mb-6 leading-relaxed">
            Khu vực này yêu cầu vai trò{' '}
            <span className="font-semibold text-ink">{requiredRoleLabel}</span>.
            Tài khoản hiện tại của bạn đang có vai trò{' '}
            <span className="font-semibold text-ink">
              {ROLE_LABELS[userRole] || userRole || 'Khách hàng'}
            </span>
            .
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
            <Button
              type="button"
              variant="secondary"
              size="md"
              className="w-full sm:w-auto"
              disabled={isSwitchingAccount}
              leftIcon={<ArrowLeft className="w-4 h-4" />}
              onClick={() => navigate(userPortalPath, { replace: true })}
            >
              Về cổng làm việc của tôi
            </Button>

            <Button
              type="button"
              variant="primary"
              size="md"
              className="w-full sm:w-auto"
              isLoading={isSwitchingAccount}
              onClick={handleSwitchRole}
            >
              Đăng xuất &amp; đăng nhập {requiredRoleLabel}
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return children || <Outlet />
}

export default ProtectedRoute
