import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Phone,
  User,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { useAuthStore } from '../../features/auth/authStore'
import {
  getCustomerProfile,
  updateCustomerProfile,
} from '../../features/customer/profileApi'
import { updateCustomerProfileSchema } from '../../features/customer/profileSchemas'
import { AddressBookSection } from '../../features/customer/components/AddressBookSection'
import { Button } from '../../components/ui/Button'
import { FormField } from '../../components/ui/FormField'
import { Input } from '../../components/ui/Input'
import { StatusText } from '../../components/ui/StatusText'
import { SpotlightCard } from '../../components/motion/MotionPrimitives'
import { formatDateVi } from '../../lib/date'

const formatJoinedDate = (isoString) => formatDateVi(isoString)

export const CustomerProfilePage = () => {
  const location = useLocation()
  const account = useAuthStore((state) => state.account)
  const updateAccount = useAuthStore((state) => state.updateAccount)

  const [profile, setProfile] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({
    resolver: zodResolver(updateCustomerProfileSchema),
    mode: 'onTouched',
    defaultValues: {
      displayName: '',
      phone: '',
    },
  })

  useEffect(() => {
    let isMounted = true

    const fetchProfile = async () => {
      try {
        const data = await getCustomerProfile()
        if (!isMounted) return
        setProfile(data)
        setLoadError('')
        reset({
          displayName: data?.displayName || '',
          phone: data?.phone || '',
        })
      } catch (error) {
        if (!isMounted) return
        setLoadError(
          error?.response?.data?.message ||
            'Không thể tải thông tin hồ sơ cá nhân. Vui lòng thử lại.'
        )
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    fetchProfile()

    return () => {
      isMounted = false
    }
  }, [reloadTick, reset])

  useEffect(() => {
    if (location.hash !== '#addresses') return
    const target = document.getElementById('addresses')
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [location.hash, isLoading])

  const handleRetry = () => {
    setIsLoading(true)
    setLoadError('')
    setReloadTick((prev) => prev + 1)
  }

  const handleUndo = () => {
    if (!profile) return
    reset({
      displayName: profile.displayName || '',
      phone: profile.phone || '',
    })
  }

  const onSubmit = async (values) => {
    try {
      const updated = await updateCustomerProfile(values)
      setProfile(updated)
      reset({
        displayName: updated?.displayName || '',
        phone: updated?.phone || '',
      })
      updateAccount({
        displayName: updated.displayName,
        phone: updated.phone,
      })
      toast.success('Đã cập nhật hồ sơ cá nhân.')
    } catch (error) {
      const errorData = error?.response?.data
      const fieldErrors = errorData?.fieldErrors

      if (fieldErrors && typeof fieldErrors === 'object') {
        Object.entries(fieldErrors).forEach(([field, message]) => {
          if (field === 'displayName' || field === 'phone') {
            setError(field, { type: 'server', message: String(message) })
          }
        })
      }

      const firstFieldMessage =
        fieldErrors && typeof fieldErrors === 'object'
          ? Object.values(fieldErrors)[0]
          : null

      toast.error(
        errorData?.message ||
          firstFieldMessage ||
          'Không thể cập nhật hồ sơ cá nhân. Vui lòng thử lại.'
      )
    }
  }

  const initialLetter = (profile?.displayName || profile?.email || 'K')
    .trim()
    .charAt(0)
    .toUpperCase()

  return (
    <div className="flex-1 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="nestify-section-enter">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-ink">
            Hồ sơ cá nhân
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Quản lý thông tin liên hệ và sổ địa chỉ nhận dịch vụ của bạn.
          </p>
        </div>

        {isLoading ? (
          <div className="nestify-card p-12 flex flex-col items-center justify-center gap-3">
            <Loader2
              className="w-6 h-6 text-primary-600 animate-spin"
              aria-hidden="true"
            />
            <p className="text-sm text-neutral-500">
              Đang tải hồ sơ cá nhân...
            </p>
          </div>
        ) : loadError || !profile ? (
          <div className="nestify-card nestify-section-enter p-10 text-center space-y-4">
            <AlertCircle
              className="w-8 h-8 text-red-500 mx-auto"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-ink">
                Không thể tải hồ sơ cá nhân
              </h2>
              <p className="text-sm text-neutral-500">
                {loadError || 'Đã xảy ra lỗi khi tải dữ liệu.'}
              </p>
            </div>
            <div>
              <Button variant="secondary" size="sm" onClick={handleRetry}>
                Thử tải lại
              </Button>
            </div>
          </div>
        ) : (
          <SpotlightCard
            interactive={false}
            topAccent
            className="is-active nestify-section-enter divide-y divide-[#edf3fc]"
            style={{ animationDelay: '50ms' }}
          >
            {/* Phần 1 — Thông tin tài khoản cố định */}
            <section className="p-6 sm:p-7 space-y-4">
              <div className="flex items-center gap-4 min-w-0">
                <div
                  className="w-14 h-14 rounded-[6px] bg-primary-600 text-white font-display font-bold text-lg flex items-center justify-center shrink-0 shadow-[0_8px_18px_-6px_rgba(17,99,237,0.45)]"
                  aria-hidden="true"
                >
                  {initialLetter}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h2 className="text-lg font-bold text-ink truncate">
                      {profile.displayName}
                    </h2>
                    {profile.emailVerifiedAt ? (
                      <StatusText
                        icon={CheckCircle2}
                        label="Email đã xác thực"
                        tone="success"
                      />
                    ) : (
                      <StatusText
                        icon={Clock}
                        label="Chưa xác thực email"
                        tone="warning"
                      />
                    )}
                  </div>
                </div>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-sm">
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-neutral-500">
                    Email đăng nhập
                  </dt>
                  <dd className="mt-1 font-medium text-ink break-all">
                    {profile.email}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-neutral-500">
                    Ngày tham gia
                  </dt>
                  <dd className="mt-1 font-medium text-ink tabular-nums">
                    {formatJoinedDate(profile.createdAt)}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Phần 2 — Biểu mẫu cập nhật thông tin liên hệ */}
            <section className="p-6 sm:p-7">
              <h2 className="font-display text-base font-bold text-ink mb-5">
                Thông tin liên hệ
              </h2>

              <form
                onSubmit={handleSubmit(onSubmit)}
                className="space-y-5"
                noValidate
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    label="Họ và tên hiển thị"
                    htmlFor="displayName"
                    required
                    error={errors.displayName?.message}
                  >
                    <Input
                      {...register('displayName')}
                      id="displayName"
                      type="text"
                      autoComplete="name"
                      leftIcon={<User className="w-4 h-4" aria-hidden="true" />}
                    />
                  </FormField>

                  <FormField
                    label="Số điện thoại"
                    htmlFor="phone"
                    error={errors.phone?.message}
                  >
                    <Input
                      {...register('phone')}
                      id="phone"
                      type="tel"
                      autoComplete="tel"
                      placeholder="Ví dụ: 0912345678"
                      leftIcon={<Phone className="w-4 h-4" aria-hidden="true" />}
                    />
                  </FormField>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#edf3fc]">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!isDirty || isSubmitting}
                    onClick={handleUndo}
                  >
                    Hoàn tác
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    isLoading={isSubmitting}
                    disabled={!isDirty || isSubmitting}
                  >
                    Lưu thay đổi
                  </Button>
                </div>
              </form>
            </section>
          </SpotlightCard>
        )}

        <AddressBookSection
          defaultRecipientName={profile?.displayName || account?.displayName || ''}
          defaultRecipientPhone={profile?.phone || account?.phone || ''}
        />
      </div>
    </div>
  )
}

export default CustomerProfilePage
