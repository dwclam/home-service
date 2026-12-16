import { useLocation, Link } from 'react-router-dom'
import { AuthLayout } from '../../layouts/AuthLayout'
import { VerifyOtpForm } from '../../features/auth/components/VerifyOtpForm'

export const VerifyOtpPage = () => {
  const location = useLocation()

  let initialData = location.state
  if (!initialData?.registrationToken) {
    try {
      const saved = sessionStorage.getItem('nestify_pending_registration')
      if (saved) {
        initialData = JSON.parse(saved)
      }
    } catch (e) {
      console.warn('Cannot read from sessionStorage:', e)
      initialData = null
    }
  }

  const hasValidSession = Boolean(initialData?.registrationToken && initialData?.email)

  return (
    <AuthLayout title="Xác thực email" customer>
      {hasValidSession ? (
        <VerifyOtpForm initialData={initialData} />
      ) : (
        <div className="text-center py-4 font-sans space-y-4">
          <p className="text-sm text-neutral-600">
            Phiên đăng ký đã hết hạn. Vui lòng đăng ký lại để nhận mã xác thực.
          </p>
          <Link
            to="/register"
            className="inline-flex w-full h-10 px-4 items-center justify-center rounded-md bg-primary-500 hover:bg-primary-600 active:bg-primary-700 text-white text-sm font-medium transition-colors whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25"
          >
            Đi đến trang Đăng ký
          </Link>
        </div>
      )}
    </AuthLayout>
  )
}

export default VerifyOtpPage
