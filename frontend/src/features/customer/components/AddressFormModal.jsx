import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { MapPin, Phone, Tag, User, X } from 'lucide-react'
import toast from 'react-hot-toast'

import {
  createCustomerAddress,
  updateCustomerAddress,
} from '../addressApi'
import { addressFormSchema } from '../addressSchemas'
import { Button } from '../../../components/ui/Button'
import { FormField } from '../../../components/ui/FormField'
import { Input } from '../../../components/ui/Input'

const ADDRESS_FIELD_NAMES = new Set([
  'label',
  'recipientName',
  'recipientPhone',
  'city',
  'ward',
  'addressLine',
  'instructions',
])

export const AddressFormModal = ({
  isOpen,
  initialAddress = null,
  hasExistingAddresses = false,
  defaultRecipientName = '',
  defaultRecipientPhone = '',
  onClose,
  onSaved,
}) => {
  const isEditing = Boolean(initialAddress)

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(addressFormSchema),
    mode: 'onTouched',
    defaultValues: {
      label: '',
      recipientName: '',
      recipientPhone: '',
      city: '',
      ward: '',
      addressLine: '',
      instructions: '',
      isDefault: false,
    },
  })

  useEffect(() => {
    if (!isOpen) return

    if (initialAddress) {
      reset({
        label: initialAddress.label || '',
        recipientName: initialAddress.recipientName || '',
        recipientPhone: initialAddress.recipientPhone || '',
        city: initialAddress.city || '',
        ward: initialAddress.ward || '',
        addressLine: initialAddress.addressLine || '',
        instructions: initialAddress.instructions || '',
        isDefault: Boolean(initialAddress.isDefault),
      })
    } else {
      reset({
        label: '',
        recipientName: defaultRecipientName || '',
        recipientPhone: defaultRecipientPhone || '',
        city: '',
        ward: '',
        addressLine: '',
        instructions: '',
        isDefault: !hasExistingAddresses,
      })
    }
  }, [
    isOpen,
    initialAddress,
    hasExistingAddresses,
    defaultRecipientName,
    defaultRecipientPhone,
    reset,
  ])

  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose?.()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isSubmitting, onClose])

  if (!isOpen) return null

  const onSubmit = async (values) => {
    try {
      const savedAddress = isEditing
        ? await updateCustomerAddress(initialAddress.id, values)
        : await createCustomerAddress(values)

      toast.success(
        isEditing ? 'Đã cập nhật địa chỉ.' : 'Đã thêm địa chỉ mới.'
      )
      await onSaved?.(savedAddress)
      onClose?.()
    } catch (error) {
      const errorData = error?.response?.data
      const fieldErrors = errorData?.fieldErrors

      if (fieldErrors && typeof fieldErrors === 'object') {
        Object.entries(fieldErrors).forEach(([field, message]) => {
          if (ADDRESS_FIELD_NAMES.has(field)) {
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
          (isEditing
            ? 'Không thể cập nhật địa chỉ. Vui lòng thử lại.'
            : 'Không thể thêm địa chỉ mới. Vui lòng thử lại.')
      )
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs font-sans overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="address-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose?.()
        }
      }}
    >
      <div className="nestify-modal-pop bg-white rounded-[12px] border border-[#dce7f5] shadow-2xl w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden overscroll-contain">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#edf3fc] shrink-0">
          <h2
            id="address-modal-title"
            className="font-display text-lg font-bold text-ink"
          >
            {isEditing ? 'Chỉnh sửa địa chỉ' : 'Thêm địa chỉ mới'}
          </h2>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 hover:text-ink transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col flex-1 min-h-0" noValidate>
          <div className="overflow-y-auto flex-1 p-6 space-y-5 overscroll-contain">
          <div className="space-y-3">
            <FormField
              label="Tên gợi nhớ"
              htmlFor="address-label"
              required
              error={errors.label?.message}
            >
              <Input
                {...register('label')}
                id="address-label"
                placeholder="Ví dụ: Nhà riêng, Văn phòng"
                leftIcon={<Tag className="w-4 h-4" aria-hidden="true" />}
              />
            </FormField>

            {!isEditing && hasExistingAddresses && (
              <label
                htmlFor="address-is-default"
                className="inline-flex items-center gap-2 text-sm text-neutral-700 cursor-pointer select-none"
              >
                <input
                  {...register('isDefault')}
                  id="address-is-default"
                  type="checkbox"
                  className="w-4 h-4 rounded border-neutral-300 text-primary-600 focus:ring-2 focus:ring-primary-500/20"
                />
                <span>Đặt làm địa chỉ mặc định</span>
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField
              label="Họ và tên người nhận"
              htmlFor="address-recipient-name"
              required
              error={errors.recipientName?.message}
            >
              <Input
                {...register('recipientName')}
                id="address-recipient-name"
                autoComplete="name"
                placeholder="Nguyễn Văn An"
                leftIcon={<User className="w-4 h-4" aria-hidden="true" />}
              />
            </FormField>

            <FormField
              label="Số điện thoại người nhận"
              htmlFor="address-recipient-phone"
              required
              error={errors.recipientPhone?.message}
            >
              <Input
                {...register('recipientPhone')}
                id="address-recipient-phone"
                type="tel"
                autoComplete="tel"
                placeholder="0912345678"
                leftIcon={<Phone className="w-4 h-4" aria-hidden="true" />}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField
              label="Tỉnh / Thành phố"
              htmlFor="address-city"
              required
              error={errors.city?.message}
            >
              <Input
                {...register('city')}
                id="address-city"
                autoComplete="address-level1"
                placeholder="Hà Nội"
                leftIcon={<MapPin className="w-4 h-4" aria-hidden="true" />}
              />
            </FormField>

            <FormField
              label="Phường / Xã"
              htmlFor="address-ward"
              error={errors.ward?.message}
            >
              <Input
                {...register('ward')}
                id="address-ward"
                placeholder="Dịch Vọng"
              />
            </FormField>
          </div>

          <FormField
            label="Địa chỉ chi tiết"
            htmlFor="address-line"
            required
            error={errors.addressLine?.message}
          >
            <Input
              {...register('addressLine')}
              id="address-line"
              autoComplete="street-address"
              placeholder="Số nhà, ngõ, tên đường"
            />
          </FormField>

          <FormField
            label="Chỉ dẫn đường đi"
            htmlFor="address-instructions"
            error={errors.instructions?.message}
          >
            <Input
              {...register('instructions')}
              id="address-instructions"
              placeholder="Ví dụ: Gửi xe tầng hầm B1, bấm chuông phòng 1204"
            />
          </FormField>
          </div>

          <div className="shrink-0 px-6 py-4 border-t border-neutral-100 bg-white flex items-center justify-end gap-2.5">
            <Button
              type="button"
              variant="secondary"
              disabled={isSubmitting}
              onClick={onClose}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSubmitting}
            >
              {isEditing ? 'Lưu thay đổi' : 'Thêm địa chỉ'}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  )
}

export default AddressFormModal
