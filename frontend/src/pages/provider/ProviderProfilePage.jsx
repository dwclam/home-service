import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  Building2,
  MapPin,
  Image as ImageIcon,
  Upload,
  Trash2,
  Save,
  RotateCcw,
  Loader2,
  AlertCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { providerProfileSchema } from '../../features/provider/schemas'
import {
  getMyProviderProfile,
  updateMyProviderProfile,
  uploadProviderImage,
} from '../../features/provider/api'
import { FormField } from '../../components/ui/FormField'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { StatusBadge } from '../../components/ui/StatusBadge'

export const ProviderProfilePage = () => {
  const [profile, setProfile] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [isUploadingLogo, setIsUploadingLogo] = useState(false)
  const logoFileInputRef = useRef(null)

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({
    resolver: zodResolver(providerProfileSchema),
    defaultValues: {
      businessName: '',
      city: '',
      address: '',
      bio: '',
      logoUrl: '',
    },
  })

  const [watchedBusinessName, watchedCity, watchedAddress, watchedBio, watchedLogoUrl] =
    useWatch({
      control,
      name: ['businessName', 'city', 'address', 'bio', 'logoUrl'],
    })

  useEffect(() => {
    let isMounted = true

    const loadProfileData = async () => {
      try {
        const result = await getMyProviderProfile()
        if (!isMounted) return
        const data = result.data
        setProfile(data)
        setLoadError('')
        reset({
          businessName: data?.businessName || '',
          city: data?.city || '',
          address: data?.address || '',
          bio: data?.bio || '',
          logoUrl: data?.logoUrl || '',
        })
      } catch (err) {
        if (!isMounted) return
        setLoadError(
          err?.response?.data?.message ||
            err?.message ||
            'Không thể tải thông tin hồ sơ nhà cung cấp.'
        )
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    loadProfileData()

    return () => {
      isMounted = false
    }
  }, [reloadTick, reset])

  const handleRetry = () => {
    setIsLoading(true)
    setLoadError('')
    setReloadTick((prev) => prev + 1)
  }

  const handleSelectLogoFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setIsUploadingLogo(true)
    try {
      const uploaded = await uploadProviderImage(file)
      if (uploaded?.url) {
        setValue('logoUrl', uploaded.url, {
          shouldDirty: true,
          shouldValidate: true,
        })
        toast.success('Đã tải ảnh đại diện lên.')
      }
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          'Tải ảnh đại diện thất bại.'
      )
    } finally {
      setIsUploadingLogo(false)
    }
  }

  const handleRemoveLogo = () => {
    setValue('logoUrl', '', {
      shouldDirty: true,
      shouldValidate: true,
    })
  }

  const onSubmit = async (values) => {
    try {
      const result = await updateMyProviderProfile(values)
      setProfile(result.data)
      reset({
        businessName: result.data.businessName || '',
        city: result.data.city || '',
        address: result.data.address || '',
        bio: result.data.bio || '',
        logoUrl: result.data.logoUrl || '',
      })
      toast.success('Đã cập nhật hồ sơ.')
    } catch (err) {
      const fieldErrors = err?.response?.data?.fieldErrors
      if (fieldErrors && typeof fieldErrors === 'object') {
        Object.entries(fieldErrors).forEach(([field, msg]) => {
          setError(field, { type: 'server', message: String(msg) })
        })
        const firstMsg = Object.values(fieldErrors)[0]
        toast.error(firstMsg || 'Dữ liệu nhập vào chưa hợp lệ.')
      } else {
        toast.error(
          err?.response?.data?.message ||
            err?.message ||
            'Cập nhật hồ sơ thất bại.'
        )
      }
    }
  }

  if (isLoading) {
    return (
      <div className="max-w-6xl mx-auto nestify-card p-12 flex flex-col items-center justify-center">
        <Loader2 className="w-8 h-8 text-primary-600 animate-spin mb-3" />
        <p className="text-sm text-neutral-500 font-medium">
          Đang tải hồ sơ...
        </p>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="max-w-6xl mx-auto nestify-card p-10 text-center space-y-3">
        <div className="w-11 h-11 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h2 className="text-[17px] font-bold text-ink">
          Không thể tải hồ sơ
        </h2>
        <Button variant="secondary" size="sm" onClick={handleRetry}>
          Thử lại
        </Button>
      </div>
    )
  }

  const isVisibleProfile = Boolean(profile?.visible ?? profile?.isVisible ?? true)
  const previewName = watchedBusinessName?.trim() || 'Tên cơ sở của bạn'
  const previewInitial = previewName.charAt(0).toUpperCase()

  return (
    <div className="max-w-6xl mx-auto space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 nestify-section-enter">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
            Hồ sơ nhà cung cấp
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            Thông tin hiển thị công khai khi khách hàng xem gói dịch vụ và trang cơ sở của bạn.
          </p>
        </div>
        <StatusBadge
          status={isVisibleProfile ? 'PUBLISHED' : 'ARCHIVED'}
          customLabel={isVisibleProfile ? 'Đang hiển thị' : 'Tạm ẩn'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Cột trái: Thẻ xem trước hồ sơ công khai */}
        <aside className="lg:col-span-4 space-y-4 nestify-section-enter">
          <div className="nestify-card p-6 space-y-5">
            <div className="flex items-center justify-between gap-2 border-b border-[#edf3fc] pb-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary-600">
                Xem trước hiển thị
              </p>
              <span className="text-xs text-neutral-400">Trang công khai</span>
            </div>

            <div className="flex items-center gap-4">
              {watchedLogoUrl ? (
                <img
                  key={watchedLogoUrl}
                  src={watchedLogoUrl}
                  alt={previewName}
                  className="w-16 h-16 rounded-2xl object-cover border border-[#dce7f5] shrink-0 bg-white"
                />
              ) : (
                <div className="nestify-icon-tile w-16 h-16 flex items-center justify-center font-display text-2xl font-bold shrink-0">
                  {previewInitial}
                </div>
              )}

              <div className="min-w-0 space-y-1">
                <h2 className="font-display text-lg font-bold text-ink leading-snug break-words">
                  {previewName}
                </h2>
                <p className="text-xs text-neutral-500 inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-primary-500 shrink-0" />
                  <span className="truncate">
                    {watchedCity?.trim() || 'Chưa cập nhật thành phố'}
                  </span>
                </p>
              </div>
            </div>

            {watchedAddress?.trim() && (
              <div className="text-xs text-neutral-600 bg-[#f8fbff] border border-[#edf3fc] rounded-xl px-3.5 py-2.5 leading-relaxed">
                <span className="font-semibold text-ink">Địa chỉ: </span>
                {watchedAddress}
              </div>
            )}

            <div className="border-t border-[#edf3fc] pt-4 space-y-1.5">
              <p className="text-xs font-semibold text-neutral-500">
                Giới thiệu cơ sở
              </p>
              <p className="text-sm text-neutral-600 leading-relaxed whitespace-pre-line">
                {watchedBio?.trim() ||
                  'Mô tả ngắn gọn thế mạnh, kinh nghiệm và cam kết phục vụ để khách hàng dễ chọn đặt lịch.'}
              </p>
            </div>
          </div>

          <div className="nestify-note p-4 text-xs text-neutral-600 leading-relaxed">
            <strong className="text-ink">Mẹo tăng tỷ lệ đặt lịch:</strong> Sử dụng ảnh đại diện rõ nét, điền khu vực phục vụ chính xác và nêu rõ các hạng mục bạn chuyên thực hiện.
          </div>
        </aside>

        {/* Cột phải: Form chỉnh sửa hồ sơ */}
        <section
          className="lg:col-span-8 nestify-card nestify-section-enter p-6 sm:p-7"
          style={{ animationDelay: '50ms' }}
        >
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <FormField
                label="Tên cơ sở"
                htmlFor="businessName"
                required
                error={errors.businessName?.message}
              >
                <Input
                  id="businessName"
                  placeholder="Điện Lạnh Bách Khoa 247"
                  leftIcon={<Building2 className="w-4 h-4" />}
                  {...register('businessName')}
                />
              </FormField>

              <FormField
                label="Thành phố"
                htmlFor="city"
                required
                error={errors.city?.message}
              >
                <Input
                  id="city"
                  placeholder="Hà Nội"
                  leftIcon={<MapPin className="w-4 h-4" />}
                  {...register('city')}
                />
              </FormField>
            </div>

            <FormField
              label="Địa chỉ"
              htmlFor="address"
              error={errors.address?.message}
            >
              <Input
                id="address"
                placeholder="Số nhà, đường, phường/xã, quận/huyện"
                {...register('address')}
              />
            </FormField>

            <FormField
              label="Ảnh đại diện"
              htmlFor="logoFileInput"
              error={errors.logoUrl?.message}
            >
              <input type="hidden" {...register('logoUrl')} />
              <input
                id="logoFileInput"
                ref={logoFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={handleSelectLogoFile}
              />

              <div className="flex items-center gap-4 p-3.5 rounded-xl border border-[#e1ebf7] bg-[#fafcff]">
                {watchedLogoUrl ? (
                  <img
                    key={watchedLogoUrl}
                    src={watchedLogoUrl}
                    alt="Ảnh đại diện"
                    className="w-14 h-14 rounded-xl object-cover border border-[#dce7f5] shrink-0 bg-white"
                  />
                ) : (
                  <div className="nestify-icon-tile w-14 h-14 flex items-center justify-center shrink-0">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                )}

                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      isLoading={isUploadingLogo}
                      disabled={isUploadingLogo || isSubmitting}
                      onClick={() => logoFileInputRef.current?.click()}
                      leftIcon={<Upload className="w-3.5 h-3.5" />}
                    >
                      {watchedLogoUrl ? 'Đổi ảnh' : 'Tải ảnh lên'}
                    </Button>

                    {watchedLogoUrl && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isUploadingLogo || isSubmitting}
                        onClick={handleRemoveLogo}
                        leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                      >
                        Gỡ ảnh
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-neutral-500">
                    Hỗ trợ JPG, PNG, WebP. Ảnh sẽ hiển thị trên hồ sơ và khung chat.
                  </p>
                </div>
              </div>
            </FormField>

            <FormField
              label="Giới thiệu"
              htmlFor="bio"
              error={errors.bio?.message}
            >
              <textarea
                id="bio"
                rows={4}
                placeholder="Giới thiệu về kinh nghiệm và dịch vụ cung cấp..."
                className={`w-full rounded-xl border px-3.5 py-2.5 text-sm font-sans text-ink bg-white outline-none transition-colors duration-150 placeholder:text-neutral-400 ${
                  errors.bio
                    ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
                    : 'border-[#dce7f5] focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20'
                }`}
                {...register('bio')}
              />
            </FormField>

            <div className="pt-4 border-t border-[#edf3fc] flex items-center justify-end gap-3">
              <Button
                type="button"
                variant="secondary"
                disabled={!isDirty || isSubmitting || isUploadingLogo}
                onClick={() =>
                  reset({
                    businessName: profile?.businessName || '',
                    city: profile?.city || '',
                    address: profile?.address || '',
                    bio: profile?.bio || '',
                    logoUrl: profile?.logoUrl || '',
                  })
                }
                leftIcon={<RotateCcw className="w-4 h-4" />}
              >
                Hoàn tác
              </Button>

              <Button
                type="submit"
                variant="primary"
                isLoading={isSubmitting}
                disabled={isUploadingLogo}
                leftIcon={<Save className="w-4 h-4" />}
              >
                Lưu hồ sơ
              </Button>
            </div>
          </form>
        </section>
      </div>
    </div>
  )
}

export default ProviderProfilePage
