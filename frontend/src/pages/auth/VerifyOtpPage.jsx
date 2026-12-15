import { useLocation, Link } from 'react-router-dom'
import { BrandLogo } from '../../components/ui/BrandLogo'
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
    <div className="min-h-screen bg-neutral-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md flex flex-col items-center">
        <BrandLogo size="lg" className="mb-4" />

        <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink text-center tracking-tight">
          Xác thực tài khoản
        </h1>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-white py-8 px-6 sm:px-8 shadow-sm border border-neutral-200 rounded-lg">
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
        </div>
      </div>
    </div>
  )
}

export default VerifyOtpPage
