import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate, Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  User,
  Phone,
  Mail,
  Building2,
  MapPin,
  Link2,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react'

import { providerApplicationSchema } from '../schemas'
import { submitProviderApplication } from '../api'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import { FormField } from '../../../components/ui/FormField'
import { ApplicationSteps } from './ApplicationSteps'

const contactFields = ['applicantName', 'phone', 'email']

export const ProviderApplyForm = ({ step, onStepChange }) => {
  const navigate = useNavigate()

  const {
    register,
    handleSubmit,
    setError,
    trigger,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(providerApplicationSchema),
    defaultValues: {
      applicantName: '',
      phone: '',
      email: '',
      businessName: '',
      city: '',
      documentUrl: '',
      description: '',
    },
    mode: 'onTouched',
  })

  const changeStep = (next, focusField) => {
    onStepChange(next)
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'instant' })
      setFocus(focusField, { shouldSelect: false })
    })
  }

  const continueToService = async (event) => {
    event.preventDefault()
    if (await trigger(contactFields, { shouldFocus: true })) {
      changeStep(2, 'businessName')
    }
  }

  // Lỗi thông tin liên hệ có thể được trả về sau khi gửi ở bước dịch vụ.
  const revealContactError = (fieldErrors) => {
    const field = contactFields.find((key) => fieldErrors[key])
    if (field) changeStep(1, field)
  }

  const onSubmit = async (values) => {
    try {
      const response = await submitProviderApplication(values)

      const pendingState = {
        email: response.email,
        registrationToken: response.registrationToken,
        expiresAt: response.expiresAt,
        resendAvailableAt: response.resendAvailableAt,
        businessName: values.businessName.trim(),
      }

      // Lưu dự phòng vào sessionStorage để bảo toàn phiên khi người dùng reload trang /provider/verify-otp
      try {
        sessionStorage.setItem(
          'nestify_pending_provider_app',
          JSON.stringify(pendingState)
        )
      } catch (storageError) {
        console.warn('Cannot write to sessionStorage:', storageError)
      }

      toast.success('Đã gửi mã OTP xác thực hồ sơ về email của bạn!')
      navigate('/provider/verify-otp', { state: pendingState })
    } catch (error) {
      const errorData = error.response?.data
      const status = error.response?.status
      const code = errorData?.code

      // Xử lý xung đột hồ sơ / email đã tồn tại (409 Conflict)
      if (
        status === 409 ||
        code === 'EMAIL_ALREADY_USED' ||
        code === 'APPLICATION_ALREADY_EXISTS'
      ) {
        const message =
          errorData?.message ||
          (code === 'APPLICATION_ALREADY_EXISTS'
            ? 'Hồ sơ với email này đang chờ xét duyệt hoặc đã được phê duyệt.'
            : 'Email này đã được sử dụng trong hệ thống.')
        changeStep(1, 'email')
        setError('email', {
          type: 'manual',
          message,
        })
        toast.error(message)
        return
      }

      // Xử lý lỗi validation từ phía backend (400)
      const fieldErrors = errorData?.fieldErrors
      if (fieldErrors) {
        const entries = Array.isArray(fieldErrors)
          ? fieldErrors.map((err) => [err.field, err.message])
          : Object.entries(fieldErrors)

        if (entries.length > 0) {
          entries.forEach(([field, message]) => {
            if (field && message) {
              const targetField =
                field === 'documentUrlValid' ? 'documentUrl' : field
              setError(targetField, { type: 'manual', message })
            }
          })
          revealContactError(Object.fromEntries(entries))
          toast.error('Vui lòng kiểm tra lại thông tin hồ sơ.')
          return
        }
      }

      // Lỗi chung khác
      const message =
        errorData?.message ||
        'Không thể gửi hồ sơ đăng ký lúc này. Vui lòng kiểm tra lại kết nối.'
      toast.error(message)
    }
  }

  return (
    <>
      <ApplicationSteps current={step} />
      <form
        onSubmit={step === 1 ? continueToService : handleSubmit(onSubmit, revealContactError)}
        className="mt-5 space-y-4"
        noValidate
      >
        <fieldset hidden={step !== 1} className="min-w-0 space-y-4">
          <FormField
            label="Họ tên người đại diện"
            htmlFor="applicantName"
            required
            error={errors.applicantName?.message}
          >
            <Input
              {...register('applicantName')}
              placeholder="Nguyễn Văn A"
              autoComplete="name"
              leftIcon={<User className="w-4 h-4" />}
            />
          </FormField>
          <FormField
            label="Số điện thoại"
            htmlFor="phone"
            required
            error={errors.phone?.message}
          >
            <Input
              {...register('phone')}
              type="tel"
              autoComplete="tel"
              placeholder="09xx xxx xxx"
              leftIcon={<Phone className="w-4 h-4" />}
            />
          </FormField>
          <FormField
            label="Email liên hệ"
            htmlFor="email"
            required
            error={errors.email?.message}
          >
            <Input
              {...register('email')}
              type="email"
              placeholder="provider@example.com"
              autoComplete="email"
              leftIcon={<Mail className="w-4 h-4" />}
            />
          </FormField>
        </fieldset>
        <fieldset hidden={step !== 2} className="min-w-0 space-y-4">
          <FormField
            label="Tên cơ sở kinh doanh"
            htmlFor="businessName"
            required
            error={errors.businessName?.message}
          >
            <Input
              {...register('businessName')}
              placeholder="Điện Lạnh Bách Khoa"
              leftIcon={<Building2 className="w-4 h-4" />}
            />
          </FormField>
          <FormField
            label="Khu vực hoạt động"
            htmlFor="city"
            required
            error={errors.city?.message}
          >
            <Input
              {...register('city')}
              placeholder="Hà Nội"
              leftIcon={<MapPin className="w-4 h-4" />}
            />
          </FormField>
          <FormField
            label="Dịch vụ và kinh nghiệm"
            htmlFor="description"
            required
            error={errors.description?.message}
          >
            <textarea
              {...register('description')}
              id="description"
              rows={3}
              placeholder="Mô tả ngắn về công việc, đội ngũ và kinh nghiệm…"
              className={`w-full rounded-md border px-3.5 py-2.5 text-sm font-sans text-ink outline-none transition-colors duration-150 placeholder:text-neutral-400 ${
                errors.description
                  ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
                  : 'border-neutral-300 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20'
              }`}
            />
          </FormField>
          <FormField
            label="Tài liệu năng lực"
            htmlFor="documentUrl"
            required
            error={errors.documentUrl?.message}
          >
            <Input
              {...register('documentUrl')}
              type="url"
              aria-describedby="document-help"
              placeholder="Link Google Drive hoặc Google Docs"
              leftIcon={<Link2 className="w-4 h-4" />}
            />
          </FormField>
          <p id="document-help" className="text-xs text-neutral-600">
            Hãy cấp quyền xem tài liệu cho người duyệt hồ sơ.
          </p>
        </fieldset>

        <Button
          type="submit"
          fullWidth
          size="lg"
          isLoading={isSubmitting}
          rightIcon={<ArrowRight size={18} aria-hidden="true" />}
        >
          {step === 1 ? 'Tiếp tục' : 'Nộp hồ sơ đăng ký'}
        </Button>

        {step === 2 && (
          <button
            type="button"
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2 py-1 text-sm font-medium text-neutral-600 hover:text-primary-600"
            onClick={() => changeStep(1, 'applicantName')}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Sửa thông tin liên hệ
          </button>
        )}
        {step === 1 && (
          <p className="text-center text-sm text-neutral-600">
            Đã được duyệt?{' '}
            <Link to="/provider/login" className="font-semibold text-primary-600 hover:underline">
              Đăng nhập đối tác
            </Link>
          </p>
        )}
      </form>
    </>
  )
}

export default ProviderApplyForm
