import { AuthLayout } from '../../layouts/AuthLayout'
import { RegisterForm } from '../../features/auth/components/RegisterForm'

export const RegisterPage = () => (
  <AuthLayout
    title="Đăng ký tài khoản"
    description="Tạo tài khoản để đặt dịch vụ tại nhà."
    customer
    compact
    accent
  >
    <RegisterForm />
  </AuthLayout>
)

export default RegisterPage
