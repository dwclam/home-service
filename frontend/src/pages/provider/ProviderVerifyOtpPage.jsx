import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../../features/auth/authStore'
import { ROLES, ROLE_DEFAULT_ROUTES } from '../../constants/roles'
import { AuthLayout } from '../../layouts/AuthLayout'
import { ProviderVerifyOtpForm } from '../../features/provider/components/ProviderVerifyOtpForm'
import { Button } from '../../components/ui/Button'

export const ProviderVerifyOtpPage = () => {
  const location = useLocation()
  const navigate = useNavigate()
  const [isPendingReview, setIsPendingReview] = useState(false)
  const { isAuthenticated, isInitialized, account } = useAuthStore()

  if (
    isInitialized &&
    isAuthenticated &&
    account?.accountType &&
    account.accountType !== ROLES.CUSTOMER
  ) {
    return (
      <Navigate
        to={ROLE_DEFAULT_ROUTES[account.accountType] || '/provider'}
        replace
      />
    )
  }

  // Ưu tiên đọc state từ router navigation, nếu không có thì đọc fallback từ sessionStorage
  let initialData = location.state
  if (!initialData?.registrationToken) {
    try {
      const saved = sessionStorage.getItem('nestify_pending_provider_app')
      if (saved) {
        initialData = JSON.parse(saved)
      }
    } catch (e) {
      console.warn('Cannot read from sessionStorage:', e)
      initialData = null
    }
  }

  const hasValidSession = Boolean(
    initialData?.registrationToken && initialData?.email
  )

  return (
    <AuthLayout
      title={isPendingReview ? 'Hồ sơ đang chờ xét duyệt' : 'Xác thực email hồ sơ'}
      compact
    >
      {hasValidSession ? (
        <ProviderVerifyOtpForm
          initialData={initialData}
          isPendingReview={isPendingReview}
          onVerified={() => setIsPendingReview(true)}
        />
      ) : (
        <div className="text-center py-4 font-sans space-y-4">
          <p className="text-sm text-neutral-600">
            Không tìm thấy phiên nộp hồ sơ hợp lệ hoặc phiên đã hết hạn. Vui lòng nộp lại hồ sơ để nhận mã xác thực mới.
          </p>
          <Button
            type="button"
            variant="primary"
            size="md"
            fullWidth
            onClick={() => navigate('/provider/apply')}
          >
            Đi đến trang Nộp hồ sơ đối tác
          </Button>
        </div>
      )}
    </AuthLayout>
  )
}

export default ProviderVerifyOtpPage
