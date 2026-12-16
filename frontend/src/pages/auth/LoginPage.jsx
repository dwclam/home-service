import { AuthLayout } from '../../layouts/AuthLayout'
import { LoginForm } from '../../features/auth/components/LoginForm'

export const LoginPage = () => (
  <AuthLayout title="Đăng nhập" description="Chào mừng bạn trở lại Nestify!" customer accent>
    <LoginForm />
  </AuthLayout>
)

export default LoginPage
