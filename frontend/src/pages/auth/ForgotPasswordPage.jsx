import { useState, useEffect, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Mail, Lock, Eye, EyeOff, RotateCw, ArrowLeft } from 'lucide-react'

import {
  forgotPasswordSchema,
  resetPasswordSchema,
} from '../../features/auth/schemas'
import { forgotPassword, resetPassword } from '../../features/auth/api'
import { clearCsrfToken } from '../../lib/http'
import { BrandLogo } from '../../components/ui/BrandLogo'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { FormField } from '../../components/ui/FormField'

const calculateRemainingSeconds = (targetIso) => {
  if (!targetIso) return 60
  const targetMs = new Date(targetIso).getTime()
  if (Number.isNaN(targetMs)) return 60
  const diff = Math.ceil((targetMs - Date.now()) / 1000)
  return diff > 0 ? diff : 0
}

const parseRetryAfterSeconds = (error, fallback = 60) => {
  const retryHeader =
    error?.response?.headers?.['retry-after'] ||
    error?.response?.headers?.['Retry-After']
  const parsed = parseInt(retryHeader, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

const RequestCodeStep = ({
  initialEmail,
  loginPath,
  rateLimitSeconds,
  onRateLimit,
  onCodeSent,
}) => {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: initialEmail,
    },
    mode: 'onTouched',
  })

  const onSubmit = async (values) => {
    if (rateLimitSeconds > 0) return

    try {
      const data = await forgotPassword({ email: values.email })
      toast.success(
        data?.message ||
          'Nếu email hợp lệ và thuộc tài khoản đang hoạt động, hệ thống đã gửi mã xác thực đặt lại mật khẩu.'
      )
      onCodeSent({
        email: values.email.trim(),
        resendSeconds: calculateRemainingSeconds(data?.resendAvailableAt),
      })
    } catch (error) {
      const errorData = error.response?.data
      const status = error.response?.status
      const code = errorData?.code

      if (status === 400 && code === 'VALIDATION_ERROR') {
        const fieldErrors = errorData?.fieldErrors
        if (fieldErrors && typeof fieldErrors === 'object') {
          Object.entries(fieldErrors).forEach(([field, msg]) => {
            if (field === 'email' && msg) {
              setError('email', { type: 'server', message: msg })
            }
          })
        }
        toast.error(
          errorData?.message || 'Vui lòng kiểm tra lại địa chỉ email.'
        )
        return
      }

      if (status === 429 || code === 'LOGIN_RATE_LIMITED') {
        const seconds = parseRetryAfterSeconds(error, 60)
        onRateLimit(seconds)
        toast.error(
          errorData?.message ||
            `Bạn đã gửi yêu cầu quá nhiều lần. Vui lòng thử lại sau ${seconds} giây.`
        )
        return
      }

      if (status === 503 || code === 'EMAIL_DELIVERY_FAILED') {
        toast.error(
          errorData?.message ||
            'Hệ thống gửi email tạm thời gián đoạn. Vui lòng thử lại sau.'
        )
        return
      }

      toast.error(
        errorData?.message ||
          'Không thể gửi yêu cầu lúc này. Vui lòng kiểm tra lại kết nối.'
      )
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 w-full" noValidate>
      <FormField
        label="Địa chỉ email"
        htmlFor="forgot-email"
        required
        error={errors.email?.message}
      >
        <Input
          {...register('email')}
          id="forgot-email"
          type="email"
          placeholder="name@example.com"
          autoComplete="email"
          disabled={rateLimitSeconds > 0 || isSubmitting}
          leftIcon={<Mail className="w-4 h-4" />}
        />
      </FormField>

      <div className="pt-2">
        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          isLoading={isSubmitting}
          disabled={rateLimitSeconds > 0}
          className={rateLimitSeconds > 0 ? 'tabular-nums' : ''}
        >
          {rateLimitSeconds > 0
            ? `Thử lại sau ${rateLimitSeconds}s`
            : 'Gửi mã xác thực'}
        </Button>
      </div>

      <div className="pt-3 border-t border-neutral-100 text-center">
        <Link
          to={loginPath}
          className="inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-primary-600 transition-colors font-sans"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Quay lại đăng nhập</span>
        </Link>
      </div>
    </form>
  )
}

const ResetPasswordStep = ({
  email,
  loginPath,
  resendSeconds,
  rateLimitSeconds,
  onResendSecondsChange,
  onRateLimit,
  onChangeEmail,
}) => {
  const navigate = useNavigate()
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', ''])
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [isResending, setIsResending] = useState(false)
  const otpInputRefs = useRef([])

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      code: '',
      newPassword: '',
      confirmPassword: '',
    },
    mode: 'onTouched',
  })

  useEffect(() => {
    otpInputRefs.current[0]?.focus()
  }, [])

  const syncOtpDigits = (nextDigits) => {
    setOtpDigits(nextDigits)
    const joined = nextDigits.join('')
    setValue('code', joined, {
      shouldDirty: true,
      shouldValidate: joined.length === 6,
    })
    if (errors.code && joined.length < 6) {
      clearErrors('code')
    }
  }

  const handlePaste = (pastedSource) => {
    if (typeof pastedSource !== 'string') {
      pastedSource.preventDefault()
    }
    const rawText =
      typeof pastedSource === 'string'
        ? pastedSource
        : pastedSource.clipboardData.getData('text')

    const cleanDigits = rawText.replace(/\D/g, '').slice(0, 6)
    if (!cleanDigits) return

    const nextDigits = ['', '', '', '', '', '']
    cleanDigits.split('').forEach((digit, idx) => {
      nextDigits[idx] = digit
    })
    syncOtpDigits(nextDigits)

    const focusIdx = Math.min(cleanDigits.length, 5)
    otpInputRefs.current[focusIdx]?.focus()
  }

  const handleDigitChange = (index, rawValue) => {
    const clean = rawValue.replace(/\D/g, '')

    if (clean.length > 1) {
      handlePaste(clean)
      return
    }

    const nextDigits = [...otpDigits]
    nextDigits[index] = clean
    syncOtpDigits(nextDigits)

    if (clean && index < 5) {
      otpInputRefs.current[index + 1]?.focus()
    }
  }

  const handleOtpKeyDown = (index, event) => {
    if (event.key === 'Backspace') {
      if (!otpDigits[index] && index > 0) {
        otpInputRefs.current[index - 1]?.focus()
      }
    } else if (event.key === 'ArrowLeft' && index > 0) {
      otpInputRefs.current[index - 1]?.focus()
    } else if (event.key === 'ArrowRight' && index < 5) {
      otpInputRefs.current[index + 1]?.focus()
    }
  }

  const handleResendCode = async () => {
    if (resendSeconds > 0 || rateLimitSeconds > 0 || isResending || isSubmitting) {
      return
    }
    setIsResending(true)
    try {
      const data = await forgotPassword({ email })
      onResendSecondsChange(calculateRemainingSeconds(data?.resendAvailableAt))
      clearErrors('code')
      toast.success(
        data?.message ||
          'Nếu email hợp lệ và thuộc tài khoản đang hoạt động, hệ thống đã gửi lại mã xác thực.'
      )
    } catch (error) {
      const errorData = error.response?.data
      const status = error.response?.status
      const code = errorData?.code

      if (status === 429 || code === 'LOGIN_RATE_LIMITED') {
        const seconds = parseRetryAfterSeconds(error, 60)
        onRateLimit(seconds)
        toast.error(
          errorData?.message ||
            `Bạn đã gửi yêu cầu quá nhiều lần. Vui lòng thử lại sau ${seconds} giây.`
        )
        return
      }

      if (status === 503 || code === 'EMAIL_DELIVERY_FAILED') {
        toast.error(
          errorData?.message ||
            'Hệ thống gửi email tạm thời gián đoạn. Vui lòng thử lại sau.'
        )
        return
      }

      toast.error(
        errorData?.message || 'Không thể gửi lại mã lúc này. Vui lòng thử lại sau.'
      )
    } finally {
      setIsResending(false)
    }
  }

  const onSubmit = async (values) => {
    if (rateLimitSeconds > 0) return

    try {
      const data = await resetPassword({
        email,
        code: values.code,
        newPassword: values.newPassword,
      })

      clearCsrfToken()
      toast.success(
        data?.message ||
          'Đặt lại mật khẩu thành công. Vui lòng đăng nhập bằng mật khẩu mới.'
      )
      navigate(loginPath, { replace: true })
    } catch (error) {
      const errorData = error.response?.data
      const status = error.response?.status
      const code = errorData?.code

      if (status === 400 && code === 'VALIDATION_ERROR') {
        const fieldErrors = errorData?.fieldErrors
        if (fieldErrors && typeof fieldErrors === 'object') {
          if (fieldErrors.code) {
            setError('code', { type: 'server', message: fieldErrors.code })
          }
          if (fieldErrors.newPassword) {
            setError('newPassword', {
              type: 'server',
              message: fieldErrors.newPassword,
            })
          }
          if (fieldErrors.email) {
            toast.error(fieldErrors.email)
            return
          }
        }
        toast.error(
          errorData?.message || 'Vui lòng kiểm tra lại thông tin đặt lại mật khẩu.'
        )
        return
      }

      if (code === 'PASSWORD_TOO_LONG') {
        const message =
          errorData?.message || 'Mật khẩu mới không được vượt quá 72 byte UTF-8.'
        setError('newPassword', { type: 'server', message })
        toast.error(message)
        return
      }

      if (code === 'PASSWORD_UNCHANGED') {
        const message =
          errorData?.message || 'Mật khẩu mới phải khác mật khẩu hiện tại.'
        setError('newPassword', { type: 'server', message })
        toast.error(message)
        return
      }

      if (code === 'OTP_INVALID') {
        const message =
          errorData?.message || 'Mã xác thực không chính xác hoặc đã hết hạn.'
        setError('code', { type: 'server', message })
        toast.error(message)
        return
      }

      if (code === 'OTP_ATTEMPTS_EXCEEDED') {
        const message =
          errorData?.message ||
          'Bạn đã nhập sai mã quá số lần quy định. Vui lòng yêu cầu mã mới.'
        setError('code', { type: 'server', message })
        setOtpDigits(['', '', '', '', '', ''])
        setValue('code', '', { shouldDirty: false, shouldValidate: false })
        onResendSecondsChange(0)
        toast.error(message)
        return
      }

      if (status === 429 || code === 'LOGIN_RATE_LIMITED') {
        const seconds = parseRetryAfterSeconds(error, 60)
        onRateLimit(seconds)
        toast.error(
          errorData?.message ||
            `Bạn đã thử quá số lần quy định. Vui lòng thử lại sau ${seconds} giây.`
        )
        return
      }

      toast.error(
        errorData?.message ||
          'Không thể đặt lại mật khẩu lúc này. Vui lòng thử lại sau.'
      )
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 w-full" noValidate>
      <input type="hidden" {...register('code')} />

      {/* Email đang khôi phục */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-neutral-100 font-sans">
        <div className="min-w-0">
          <p className="text-xs text-neutral-500">Mã xác thực đã gửi tới</p>
          <p className="text-sm font-semibold text-ink truncate">{email}</p>
        </div>
        <button
          type="button"
          onClick={onChangeEmail}
          disabled={isSubmitting || isResending}
          className="text-xs font-semibold text-primary-600 hover:text-primary-700 hover:underline underline-offset-4 shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Đổi email
        </button>
      </div>

      {/* 6 ô nhập OTP */}
      <FormField
        label="Mã xác thực"
        htmlFor="reset-otp-0"
        required
        error={errors.code?.message}
      >
        <div
          id="reset-otp-group"
          className="flex justify-between gap-1.5 sm:gap-2.5 w-full"
          onPaste={handlePaste}
        >
          {otpDigits.map((digit, index) => (
            <input
              key={index}
              id={`reset-otp-${index}`}
              ref={(el) => {
                otpInputRefs.current[index] = el
              }}
              type="text"
              inputMode="numeric"
              autoComplete={index === 0 ? 'one-time-code' : 'off'}
              maxLength={1}
              value={digit}
              onChange={(e) => handleDigitChange(index, e.target.value)}
              onKeyDown={(e) => handleOtpKeyDown(index, e)}
              disabled={isSubmitting || rateLimitSeconds > 0}
              aria-label={`Chữ số xác thực thứ ${index + 1}`}
              className={`
                w-11 h-12 sm:w-12 sm:h-12 text-center text-lg sm:text-xl font-bold font-sans text-ink tabular-nums
                bg-white border rounded-md outline-none transition-colors duration-150
                focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20
                disabled:bg-neutral-100 disabled:text-neutral-400 disabled:cursor-not-allowed
                ${errors.code ? 'border-red-500' : digit ? 'border-primary-500' : 'border-neutral-200'}
              `.trim().replace(/\s+/g, ' ')}
            />
          ))}
        </div>
      </FormField>

      {/* Dòng gửi lại mã */}
      <div className="flex items-center justify-between text-xs font-sans">
        <span className="text-neutral-500">Chưa nhận được mã?</span>
        <button
          type="button"
          onClick={handleResendCode}
          disabled={
            resendSeconds > 0 ||
            rateLimitSeconds > 0 ||
            isResending ||
            isSubmitting
          }
          className={`inline-flex items-center gap-1.5 font-semibold transition-colors tabular-nums ${
            resendSeconds > 0 ||
            rateLimitSeconds > 0 ||
            isResending ||
            isSubmitting
              ? 'text-neutral-400 cursor-not-allowed'
              : 'text-primary-600 hover:text-primary-700 hover:underline underline-offset-4 cursor-pointer'
          }`}
        >
          <RotateCw
            className={`w-3.5 h-3.5 ${isResending ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>
            {resendSeconds > 0
              ? `Gửi lại sau ${resendSeconds}s`
              : 'Gửi lại mã'}
          </span>
        </button>
      </div>

      {/* Mật khẩu mới */}
      <FormField
        label="Mật khẩu mới"
        htmlFor="reset-new-password"
        required
        error={errors.newPassword?.message}
      >
        <Input
          {...register('newPassword')}
          id="reset-new-password"
          type={showNewPassword ? 'text' : 'password'}
          placeholder="Nhập mật khẩu mới"
          autoComplete="new-password"
          disabled={rateLimitSeconds > 0 || isSubmitting}
          leftIcon={<Lock className="w-4 h-4" />}
          rightIcon={
            <button
              type="button"
              onClick={() => setShowNewPassword((prev) => !prev)}
              className="text-neutral-400 hover:text-ink outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 rounded cursor-pointer"
              aria-label={showNewPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            >
              {showNewPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          }
        />
      </FormField>

      {/* Xác nhận mật khẩu mới */}
      <FormField
        label="Xác nhận mật khẩu mới"
        htmlFor="reset-confirm-password"
        required
        error={errors.confirmPassword?.message}
      >
        <Input
          {...register('confirmPassword')}
          id="reset-confirm-password"
          type={showConfirmPassword ? 'text' : 'password'}
          placeholder="Nhập lại mật khẩu mới"
          autoComplete="new-password"
          disabled={rateLimitSeconds > 0 || isSubmitting}
          leftIcon={<Lock className="w-4 h-4" />}
          rightIcon={
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              className="text-neutral-400 hover:text-ink outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 rounded cursor-pointer"
              aria-label={showConfirmPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            >
              {showConfirmPassword ? (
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
          variant="primary"
          size="lg"
          fullWidth
          isLoading={isSubmitting}
          disabled={rateLimitSeconds > 0}
          className={rateLimitSeconds > 0 ? 'tabular-nums' : ''}
        >
          {rateLimitSeconds > 0
            ? `Thử lại sau ${rateLimitSeconds}s`
            : 'Đặt lại mật khẩu'}
        </Button>
      </div>

      <div className="pt-3 border-t border-neutral-100 text-center">
        <Link
          to={loginPath}
          className="inline-flex items-center gap-1.5 text-sm text-neutral-500 hover:text-primary-600 transition-colors font-sans"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Quay lại đăng nhập</span>
        </Link>
      </div>
    </form>
  )
}

export const ForgotPasswordPage = () => {
  const location = useLocation()
  const [searchParams] = useSearchParams()

  const rawSource = location.state?.source || searchParams.get('source')
  const source = rawSource === 'provider' ? 'provider' : 'customer'
  const loginPath = source === 'provider' ? '/provider/login' : '/login'

  const [step, setStep] = useState(1)
  const [submittedEmail, setSubmittedEmail] = useState('')
  const [resendSeconds, setResendSeconds] = useState(0)
  const [rateLimitSeconds, setRateLimitSeconds] = useState(0)

  const isResendCounting = resendSeconds > 0
  useEffect(() => {
    if (!isResendCounting) return

    const timer = setInterval(() => {
      setResendSeconds((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)

    return () => clearInterval(timer)
  }, [isResendCounting])

  const isRateLimited = rateLimitSeconds > 0
  useEffect(() => {
    if (!isRateLimited) return

    const timer = setInterval(() => {
      setRateLimitSeconds((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)

    return () => clearInterval(timer)
  }, [isRateLimited])

  const handleCodeSent = ({ email, resendSeconds: nextResendSeconds }) => {
    setSubmittedEmail(email)
    setResendSeconds(nextResendSeconds)
    setStep(2)
  }

  const handleChangeEmail = () => {
    setStep(1)
    setResendSeconds(0)
  }

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md flex flex-col items-center">
        <BrandLogo size="lg" className="mb-4" />

        <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink text-center tracking-tight">
          {step === 1 ? 'Quên mật khẩu' : 'Đặt lại mật khẩu'}
        </h1>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-white py-8 px-6 sm:px-8 shadow-sm border border-neutral-200 rounded-lg">
          {step === 1 ? (
            <RequestCodeStep
              initialEmail={submittedEmail}
              loginPath={loginPath}
              rateLimitSeconds={rateLimitSeconds}
              onRateLimit={setRateLimitSeconds}
              onCodeSent={handleCodeSent}
            />
          ) : (
            <ResetPasswordStep
              email={submittedEmail}
              loginPath={loginPath}
              resendSeconds={resendSeconds}
              rateLimitSeconds={rateLimitSeconds}
              onResendSecondsChange={setResendSeconds}
              onRateLimit={setRateLimitSeconds}
              onChangeEmail={handleChangeEmail}
            />
          )}
        </div>
      </div>
    </div>
  )
}

export default ForgotPasswordPage
