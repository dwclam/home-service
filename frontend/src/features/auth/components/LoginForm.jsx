import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Mail, Lock, Eye, EyeOff, ArrowRight, BriefcaseBusiness, ShieldCheck } from 'lucide-react'

import { loginSchema } from '../schemas'
import { login } from '../api'
import { useAuthStore } from '../authStore'
import { clearCsrfToken } from '../../../lib/http'
import { broadcastAuthLogin } from '../../../lib/authBroadcast'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import { FormField } from '../../../components/ui/FormField'
import { resolveCustomerReturnPath } from '../../../constants/roles'

export const LoginForm = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const setAuth = useAuthStore((state) => state.setAuth)

  const from = location.state?.from
  const keyword = typeof from === 'string' && from.startsWith('/services?')
    ? new URLSearchParams(from.split('?')[1]).get('keyword')
    : null

  const verifiedEmail = location.state?.verifiedEmail || ''
  const [showPassword, setShowPassword] = useState(false)
  const [rateLimitSeconds, setRateLimitSeconds] = useState(0)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: verifiedEmail,
      password: '',
    },
    mode: 'onTouched',
  })

  useEffect(() => {
    if (rateLimitSeconds <= 0) return

    const timer = setInterval(() => {
      setRateLimitSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer)
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(timer)
  }, [rateLimitSeconds])

  const onSubmit = async (values) => {
    if (rateLimitSeconds > 0) return

    try {
      const data = await login({
        email: values.email,
        password: values.password,
      })

      setAuth({
        account: data.account,
        accessToken: data.accessToken,
      })

      clearCsrfToken()
      broadcastAuthLogin({
        accountId: data.account?.id,
        accountType: data.account?.accountType,
      })
      toast.success('Đăng nhập thành công!')

      const redirectPath = resolveCustomerReturnPath(from)
      navigate(redirectPath, { replace: true })
    } catch (error) {
      const errorData = error.response?.data
      const status = error.response?.status
      const code = errorData?.code

      if (status === 429 || code === 'LOGIN_RATE_LIMITED') {
        const retryHeader =
          error.response?.headers?.['retry-after'] ||
          error.response?.headers?.['Retry-After']
        const seconds = parseInt(retryHeader, 10) || 60
        setRateLimitSeconds(seconds)
        const message = `Bạn đã nhập sai quá số lần quy định. Vui lòng thử lại sau ${seconds} giây.`
        toast.error(message)
        return
      }

      if (status === 401 || code === 'INVALID_CREDENTIALS') {
        const message =
          errorData?.message || 'Địa chỉ email hoặc mật khẩu không chính xác.'
        toast.error(message)
        return
      }

      const message =
        errorData?.message ||
        'Không thể đăng nhập vào lúc này. Vui lòng kiểm tra lại kết nối.'
      toast.error(message)
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 w-full" noValidate>
      {keyword && (
        <p className="break-words rounded-lg bg-primary-50 px-4 py-2.5 text-center text-sm text-primary-700">
          Tiếp tục tìm <strong>“{keyword}”</strong>
        </p>
      )}

      <FormField
        label="Địa chỉ email"
        htmlFor="email"
        required
        error={errors.email?.message}
      >
        <Input
          {...register('email')}
          type="email"
          placeholder="name@example.com"
          autoComplete="email"
          disabled={rateLimitSeconds > 0}
          leftIcon={<Mail className="w-4 h-4" />}
        />
      </FormField>

      <FormField
        label="Mật khẩu"
        labelAction={
          <Link
            to="/forgot-password"
            state={{ source: 'customer' }}
            className="text-xs font-medium text-primary-600 hover:text-primary-700 hover:underline underline-offset-4 transition-colors"
          >
            Quên mật khẩu?
          </Link>
        }
        htmlFor="password"
        required
        error={errors.password?.message}
      >
        <Input
          {...register('password')}
          type={showPassword ? 'text' : 'password'}
          placeholder="Nhập mật khẩu"
          autoComplete="current-password"
          disabled={rateLimitSeconds > 0}
          leftIcon={<Lock className="w-4 h-4" />}
          rightIcon={
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="text-neutral-400 hover:text-ink outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 rounded cursor-pointer"
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          }
        />
      </FormField>

      <div className="pt-2">
        <Button
          type="submit"
          rightIcon={<ArrowRight size={18} aria-hidden="true" />}
          variant="primary"
          size="lg"
          fullWidth
          isLoading={isSubmitting}
          disabled={rateLimitSeconds > 0}
          className={rateLimitSeconds > 0 ? 'tabular-nums' : ''}
        >
          {rateLimitSeconds > 0
            ? `Thử lại sau ${rateLimitSeconds}s`
            : 'Đăng nhập'}
        </Button>
      </div>

      <p className="text-center text-sm text-neutral-500 font-sans pt-2">
        Chưa có tài khoản?{' '}
        <Link
          to="/register"
          state={keyword ? { from } : undefined}
          className="text-primary-500 hover:text-primary-600 font-semibold underline-offset-4 hover:underline"
        >
          Đăng ký ngay
        </Link>
      </p>

      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-t border-neutral-100 pt-5 text-xs text-neutral-600">
        <Link
          to="/provider/login"
          className="inline-flex items-center gap-1.5 font-medium hover:text-primary-600"
        >
          <BriefcaseBusiness size={16} aria-hidden="true" />
          Đăng nhập đối tác
        </Link>
        <span className="hidden h-4 w-px bg-neutral-200 min-[390px]:block" aria-hidden="true" />
        <Link
          to="/admin/login"
          className="inline-flex items-center gap-1.5 font-medium hover:text-primary-600"
        >
          <ShieldCheck size={16} aria-hidden="true" />
          Quản trị viên
        </Link>
      </div>
    </form>
  )
}

export default LoginForm
