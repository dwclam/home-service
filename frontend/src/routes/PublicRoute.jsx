import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useAuthStore } from '../features/auth/authStore'
import { ROLES, ROLE_DEFAULT_ROUTES, resolveCustomerReturnPath } from '../constants/roles'
import { ScrollToTop } from '../components/ui/ScrollToTop'

export const PublicRoute = ({ children }) => {
  const location = useLocation()
  const { isAuthenticated, isInitialized, account } = useAuthStore()

  // Chờ bootstrap kiểm tra refresh cookie hoàn tất
  if (!isInitialized) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 font-sans">
        <Loader2 className="w-10 h-10 text-primary-500 animate-spin mb-3" />
        <p className="text-sm font-medium text-neutral-500">Đang tải...</p>
      </div>
    )
  }

  // Đã đăng nhập: giữ đúng returnUrl của Khách hàng (state.from) hoặc về trang mặc định theo vai trò
  if (isAuthenticated) {
    const role = account?.accountType || account?.role
    const target =
      role === ROLES.CUSTOMER
        ? resolveCustomerReturnPath(location.state?.from)
        : ROLE_DEFAULT_ROUTES[role] || '/'
    return <Navigate to={target} replace />
  }

  return (
    <>
      <ScrollToTop />
      {children || <Outlet />}
    </>
  )
}

export default PublicRoute
