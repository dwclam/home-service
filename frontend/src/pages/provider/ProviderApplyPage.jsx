import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuthStore } from '../../features/auth/authStore'
import { ROLES, ROLE_DEFAULT_ROUTES } from '../../constants/roles'
import { AuthLayout } from '../../layouts/AuthLayout'
import { ProviderApplyForm } from '../../features/provider/components/ProviderApplyForm'

export const ProviderApplyPage = () => {
  const [step, setStep] = useState(1)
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

  return (
    <AuthLayout
      title={step === 1 ? 'Trở thành đối tác' : 'Hồ sơ dịch vụ'}
      description={step === 1
        ? 'Điền thông tin liên hệ của người đại diện.'
        : 'Giới thiệu cơ sở và công việc bạn nhận làm.'}
      compact
    >
      <ProviderApplyForm step={step} onStepChange={setStep} />
    </AuthLayout>
  )
}

export default ProviderApplyPage
