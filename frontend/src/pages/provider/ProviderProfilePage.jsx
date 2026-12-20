import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, Eye, EyeOff, Loader2, RotateCcw, Save, Trash2, Upload } from 'lucide-react'
import toast from 'react-hot-toast'

import { Button } from '../../components/ui/Button'
import { FormField } from '../../components/ui/FormField'
import { Input } from '../../components/ui/Input'
import { getMyProviderProfile, updateMyProviderProfile, uploadProviderImage } from '../../features/provider/api'
import { ProviderPageHeading } from '../../features/provider/components/ProviderPageHeading'
import { ProfileLogo, ProfilePreview, ProfilePreviewDialog } from '../../features/provider/profile/ProfilePreview'
import { providerProfileSchema } from '../../features/provider/schemas'
import '../../features/provider/profile/profile.css'

function profileFields(data) {
  return {
    businessName: data?.businessName || '',
    city: data?.city || '',
    address: data?.address || '',
    bio: data?.bio || '',
    logoUrl: data?.logoUrl || '',
  }
}

function Visibility({ visible }) {
  return (
    <span className={`prf-state ${visible ? 'text-emerald-700' : 'text-neutral-500'}`}>
      {visible ? <Eye size={16} /> : <EyeOff size={16} />}
      {visible ? 'Đang hiển thị' : 'Tạm ẩn'}
    </span>
  )
}

export const ProviderProfilePage = () => {
  const [now, setNow] = useState(() => new Date())
  const [previewOpen, setPreviewOpen] = useState(false)
  const [visible, setVisible] = useState(true)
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
    defaultValues: profileFields(),
  })
  const draft = useWatch({ control })

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    let isMounted = true
    const loadProfileData = async () => {
      try {
        const { data } = await getMyProviderProfile()
        if (!isMounted) return
        setVisible(data?.visible ?? true)
        setLoadError('')
        reset(profileFields(data))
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
      const { data } = await updateMyProviderProfile(values)
      setVisible(data?.visible ?? true)
      reset(profileFields(data))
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

  const openPreview = () => setPreviewOpen(true)
  const busy = isUploadingLogo || isSubmitting
  const ready = !isLoading && !loadError

  return (
    <main className="np-main prf-page">
      <ProviderPageHeading title="Hồ sơ cơ sở" now={now}>
        {ready && (
          <>
            <Visibility visible={visible} />
            <button className="np-button prf-open" aria-haspopup="dialog" onClick={openPreview}>
              <Eye size={16} /> Xem trước
            </button>
          </>
        )}
      </ProviderPageHeading>

      {isLoading ? (
        <div className="np-box np-empty" role="status">
          <Loader2 className="animate-spin text-primary-600" /> Đang tải hồ sơ…
        </div>
      ) : loadError ? (
        <div className="np-box np-empty" role="alert">
          <AlertCircle className="text-red-500" />
          <h2 className="font-semibold text-ink">Không thể tải hồ sơ</h2>
          <p>{loadError}</p>
          <button className="np-link" onClick={handleRetry}>Thử lại</button>
        </div>
      ) : (
        <div className="prf-work">
          <form className="np-box prf-editor" onSubmit={handleSubmit(onSubmit)} noValidate>
            <section className="prf-photo">
              <ProfileLogo logoUrl={draft.logoUrl} businessName={draft.businessName} />
              <div>
                <h2 className="font-semibold text-ink">Ảnh đại diện</h2>
                <input type="hidden" {...register('logoUrl')} />
                <input id="logoFileInput" ref={logoFileInputRef} type="file" hidden
                  aria-label="Ảnh đại diện" accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleSelectLogoFile} />
                <div className="prf-tools">
                  <Button variant="secondary" size="sm" leftIcon={<Upload size={16} />}
                    isLoading={isUploadingLogo} disabled={busy} onClick={() => logoFileInputRef.current?.click()}>
                    {draft.logoUrl ? 'Đổi ảnh' : 'Tải ảnh lên'}
                  </Button>
                  {draft.logoUrl && (
                    <button type="button" className="prf-remove" disabled={busy} onClick={handleRemoveLogo}>
                      <Trash2 size={16} /> Gỡ ảnh
                    </button>
                  )}
                </div>
                <p className="mt-1.5 text-[12px] text-[var(--muted)]">JPG, PNG, WebP hoặc GIF · Tối đa 5&nbsp;MB</p>
                {errors.logoUrl && <p role="alert" className="mt-1 text-xs text-red-600">{errors.logoUrl.message}</p>}
              </div>
            </section>

            <div className="prf-fields">
              <FormField label="Tên cơ sở" htmlFor="businessName" required error={errors.businessName?.message}>
                <Input placeholder="Tên cơ sở của bạn" {...register('businessName')} />
              </FormField>
              <FormField label="Thành phố" htmlFor="city" required error={errors.city?.message}>
                <Input placeholder="Hà Nội" {...register('city')} />
              </FormField>
              <FormField label="Địa chỉ" htmlFor="address" className="col-span-full" error={errors.address?.message}>
                <Input placeholder="Số nhà, đường, phường hoặc xã" {...register('address')} />
              </FormField>
              <FormField label="Giới thiệu" htmlFor="bio" className="col-span-full" error={errors.bio?.message}
                labelAction={<span className="text-[12px] text-[var(--muted)]">{draft.bio.length.toLocaleString('vi-VN')} / 2.000</span>}>
                <textarea rows={5} placeholder="Giới thiệu dịch vụ, kinh nghiệm và khu vực phục vụ" {...register('bio')} />
              </FormField>
            </div>

            <footer className="prf-actions">
              <Visibility visible={visible} />
              {isDirty && <span className="prf-dirty">Chưa lưu thay đổi</span>}
              <Button variant="secondary" leftIcon={<RotateCcw size={16} />} disabled={!isDirty || busy}
                onClick={() => reset()}>
                Hoàn tác
              </Button>
              <Button type="submit" leftIcon={<Save size={16} />} isLoading={isSubmitting} disabled={isUploadingLogo}>
                Lưu hồ sơ
              </Button>
            </footer>
          </form>

          <ProfilePreview profile={draft} onOpen={openPreview} />
          {previewOpen && <ProfilePreviewDialog profile={draft} onClose={() => setPreviewOpen(false)} />}
        </div>
      )}
    </main>
  )
}

export default ProviderProfilePage
