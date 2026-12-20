import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  CheckCircle2,
  Clock,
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
import { formatDateVi } from '../../lib/date'

const formatJoinedDate = (isoString) => formatDateVi(isoString)

const ProfileCardSkeleton = () => (
  <div
    className="bg-white border border-[#dfe8f6] rounded-[12px] shadow-[0_1px_3px_rgba(11,20,55,0.04)] overflow-hidden"
    aria-busy="true"
    aria-label="Đang tải hồ sơ cá nhân"
  >
    <div className="bg-[#f8fbff] px-6 py-5 border-b border-[#eaf0f9] space-y-4 animate-pulse">
      <div className="flex items-center gap-3.5">
        <div className="w-12 h-12 rounded-[10px] bg-[#e6eef9] shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-32 rounded bg-[#e6eef9]" />
          <div className="h-3 w-44 rounded bg-[#edf3fc]" />
        </div>
      </div>
      <div className="pt-3.5 border-t border-[#e6eef9] flex items-center justify-between gap-2">
        <div className="h-3 w-28 rounded bg-[#e6eef9]" />
        <div className="h-3 w-24 rounded bg-[#edf3fc]" />
      </div>
    </div>
    <div className="p-6 space-y-4 animate-pulse">
      <div className="h-4 w-32 rounded bg-[#edf3fc]" />
      <div className="space-y-2">
        <div className="h-3 w-28 rounded bg-[#edf3fc]" />
        <div className="h-10 w-full rounded-[6px] bg-[#f4f7fb]" />
      </div>
      <div className="space-y-2">
        <div className="h-3 w-24 rounded bg-[#edf3fc]" />
        <div className="h-10 w-full rounded-[6px] bg-[#f4f7fb]" />
      </div>
      <div className="pt-4 border-t border-[#edf3fc] flex items-center justify-between">
        <div className="h-3 w-14 rounded bg-[#edf3fc]" />
        <div className="h-9 w-28 rounded-[6px] bg-[#e6eef9]" />
      </div>
    </div>
  </div>
)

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
    <div className="flex-1 py-8 sm:py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-6xl mx-auto space-y-6">
        <header>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-[-0.025em] text-ink">
            Hồ sơ cá nhân
          </h1>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-6 lg:gap-7 items-start">
          {/* Cột trái — Thông tin định danh & Liên hệ */}
          <aside className="lg:sticky lg:top-24 min-w-0">
            {isLoading ? (
              <ProfileCardSkeleton />
            ) : loadError || !profile ? (
              <div className="bg-white border border-[#dfe8f6] rounded-[12px] shadow-[0_1px_3px_rgba(11,20,55,0.04)] p-8 text-center space-y-4">
                <AlertCircle
                  className="w-7 h-7 text-red-500 mx-auto"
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
              <div className="bg-white border border-[#dfe8f6] rounded-[12px] shadow-[0_1px_3px_rgba(11,20,55,0.04)] overflow-hidden">
                <div className="bg-[#f8fbff] px-6 py-5 border-b border-[#eaf0f9]">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className="w-12 h-12 rounded-[10px] bg-[#1163ed] text-white font-display font-bold text-lg flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      {initialLetter}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-[17px] font-bold text-ink truncate leading-snug">
                        {profile.displayName}
                      </h2>
                      <p className="text-[13px] text-neutral-500 truncate mt-0.5">
                        {profile.email}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3.5 border-t border-[#e6eef9] flex flex-wrap items-center justify-between gap-2 text-xs">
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
                    <span className="text-neutral-500 tabular-nums">
                      Tham gia {formatJoinedDate(profile.createdAt)}
                    </span>
                  </div>
                </div>

                <form
                  onSubmit={handleSubmit(onSubmit)}
                  className="p-6 space-y-4"
                  noValidate
                >
                  <h2 className="font-display text-[15px] font-bold text-ink">
                    Thông tin liên hệ
                  </h2>

                  <div className="space-y-4">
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

                  <div className="pt-4 border-t border-[#edf3fc] flex items-center justify-between gap-3">
                    {isDirty ? (
                      <span className="text-xs font-medium text-amber-700">
                        Chưa lưu thay đổi
                      </span>
                    ) : (
                      <span className="text-xs text-neutral-400">Đã lưu</span>
                    )}

                    <div className="flex items-center gap-2 shrink-0">
                      {isDirty && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isSubmitting}
                          onClick={handleUndo}
                        >
                          Hoàn tác
                        </Button>
                      )}
                      <Button
                        type="submit"
                        variant={isDirty ? 'primary' : 'secondary'}
                        size="sm"
                        isLoading={isSubmitting}
                        disabled={!isDirty || isSubmitting}
                      >
                        Lưu thay đổi
                      </Button>
                    </div>
                  </div>
                </form>
              </div>
            )}
          </aside>

          {/* Cột phải — Sổ địa chỉ */}
          <div className="min-w-0">
            <AddressBookSection
              defaultRecipientName={profile?.displayName || account?.displayName || ''}
              defaultRecipientPhone={profile?.phone || account?.phone || ''}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

export default CustomerProfilePage
