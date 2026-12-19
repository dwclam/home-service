import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useForm, useFieldArray, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  X,
  Upload,
  Trash2,
  ArrowUp,
  ArrowDown,
  Image as ImageIcon,
  Save,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { providerServiceSchema } from '../schemas'
import { uploadProviderImage } from '../../provider/api'
import { SERVICE_STATUS } from '../../../constants/status'
import { FormField } from '../../../components/ui/FormField'
import { Input } from '../../../components/ui/Input'
import { Select } from '../../../components/ui/Select'
import { Button } from '../../../components/ui/Button'

const MAX_IMAGES = 10

export const ServiceFormModal = ({
  isOpen,
  onClose,
  onSubmitService,
  initialData = null,
  categories = [],
}) => {
  const isEditing = Boolean(initialData?.id)
  const addFileInputRef = useRef(null)
  const replaceFileInputRef = useRef(null)

  const [isUploadingNew, setIsUploadingNew] = useState(false)
  const [replacingIndex, setReplacingIndex] = useState(null)
  const pendingReplaceIndexRef = useRef(null)

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(providerServiceSchema),
    defaultValues: {
      title: '',
      categoryId: '',
      basePriceVnd: '',
      durationMinutes: '',
      description: '',
      status: '',
      images: [],
    },
  })

  const { fields, append, remove, swap } = useFieldArray({
    control,
    name: 'images',
  })

  const watchedImages = useWatch({
    control,
    name: 'images',
  })

  useEffect(() => {
    if (!isOpen) return
    pendingReplaceIndexRef.current = null

    if (initialData) {
      reset({
        title: initialData.title || '',
        categoryId: initialData.categoryId ?? '',
        basePriceVnd: initialData.basePriceVnd ?? '',
        durationMinutes: initialData.durationMinutes ?? '',
        description: initialData.description || '',
        status: initialData.status || '',
        images: (initialData.images || []).map((img, index) => ({
          id: img.id,
          imageUrl: img.imageUrl || '',
          altText: img.altText || '',
          sortOrder: img.sortOrder ?? index,
        })),
      })
    } else {
      reset({
        title: '',
        categoryId: '',
        basePriceVnd: '',
        durationMinutes: '',
        description: '',
        status: '',
        images: [],
      })
    }
  }, [isOpen, initialData, categories, reset])

  const isBusyUploading = isUploadingNew || replacingIndex !== null

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSubmitting && !isBusyUploading) {
        onClose?.()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isSubmitting, isBusyUploading, onClose])

  if (!isOpen) return null

  const handleSelectNewFiles = async (event) => {
    const selectedFiles = Array.from(event.target.files || [])
    event.target.value = ''

    if (selectedFiles.length === 0) return

    const remainingSlots = MAX_IMAGES - fields.length
    if (remainingSlots <= 0) {
      toast.error(`Mỗi gói dịch vụ tối đa ${MAX_IMAGES} ảnh.`)
      return
    }

    const filesToUpload = selectedFiles.slice(0, remainingSlots)
    if (selectedFiles.length > remainingSlots) {
      toast.error(`Chỉ có thể thêm tối đa ${remainingSlots} ảnh nữa.`)
    }

    setIsUploadingNew(true)
    try {
      let currentOrder = fields.length
      for (const file of filesToUpload) {
        const uploaded = await uploadProviderImage(file)
        if (uploaded?.url) {
          append({
            imageUrl: uploaded.url,
            altText: '',
            sortOrder: currentOrder,
          })
          currentOrder += 1
        }
      }
      toast.success(
        filesToUpload.length > 1
          ? `Đã tải lên ${filesToUpload.length} ảnh.`
          : 'Đã tải ảnh lên.'
      )
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          'Tải ảnh lên thất bại.'
      )
    } finally {
      setIsUploadingNew(false)
    }
  }

  const triggerReplaceImage = (index) => {
    if (isBusyUploading) return
    pendingReplaceIndexRef.current = index
    replaceFileInputRef.current?.click()
  }

  const handleReplaceFileChange = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''

    const targetIndex = pendingReplaceIndexRef.current
    pendingReplaceIndexRef.current = null

    if (!file || targetIndex === null || targetIndex === undefined) return

    setReplacingIndex(targetIndex)
    try {
      const uploaded = await uploadProviderImage(file)
      if (uploaded?.url) {
        setValue(`images.${targetIndex}.imageUrl`, uploaded.url, {
          shouldDirty: true,
          shouldValidate: true,
        })
        setValue(`images.${targetIndex}.id`, undefined)
        toast.success('Đã cập nhật ảnh.')
      }
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          'Đổi ảnh thất bại.'
      )
    } finally {
      setReplacingIndex(null)
    }
  }

  const handleFormSubmit = async (values) => {
    const normalizedImages = (values.images || []).map((img, idx) => ({
      ...img,
      sortOrder: idx,
    }))
    await onSubmitService({
      ...values,
      images: normalizedImages,
    })
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[1px] font-sans overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="service-modal-title"
      onClick={(event) => {
        if (
          event.target === event.currentTarget &&
          !isSubmitting &&
          !isBusyUploading
        ) {
          onClose?.()
        }
      }}
    >
      <div className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden transition-all duration-200">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between shrink-0">
          <h3
            id="service-modal-title"
            className="text-[17px] font-semibold text-ink"
          >
            {isEditing ? 'Chỉnh sửa gói dịch vụ' : 'Tạo gói dịch vụ'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 cursor-pointer"
            aria-label="Đóng hộp thoại"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit(handleFormSubmit)}
          className="flex-1 overflow-y-auto p-6 space-y-5"
          noValidate
        >
          <FormField
            label="Tên gói dịch vụ"
            htmlFor="service-title"
            required
            error={errors.title?.message}
          >
            <Input
              id="service-title"
              placeholder="Vệ sinh và bảo dưỡng điều hòa treo tường"
              {...register('title')}
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <FormField
              label="Danh mục"
              htmlFor="service-category"
              required
              error={errors.categoryId?.message}
            >
              <Select
                id="service-category"
                error={Boolean(errors.categoryId)}
                {...register('categoryId')}
              >
                <option value="" disabled hidden />
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField
              label="Trạng thái"
              htmlFor="service-status"
              required
              error={errors.status?.message}
            >
              <Select
                id="service-status"
                error={Boolean(errors.status)}
                {...register('status')}
              >
                <option value="" disabled hidden />
                <option
                  value={SERVICE_STATUS.DRAFT}
                  disabled={
                    isEditing &&
                    initialData?.status &&
                    initialData.status !== SERVICE_STATUS.DRAFT
                  }
                >
                  Bản nháp
                </option>
                <option value={SERVICE_STATUS.PUBLISHED}>
                  Công khai
                </option>
                <option value={SERVICE_STATUS.ARCHIVED}>
                  Lưu trữ
                </option>
              </Select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <FormField
              label="Giá niêm yết"
              htmlFor="service-price"
              required
              error={errors.basePriceVnd?.message}
            >
              <Input
                id="service-price"
                type="number"
                step="1000"
                min="10000"
                placeholder="Nhập giá dịch vụ bằng VND"
                {...register('basePriceVnd')}
              />
            </FormField>

            <FormField
              label="Thời lượng dự kiến"
              htmlFor="service-duration"
              required
              error={errors.durationMinutes?.message}
            >
              <Input
                id="service-duration"
                type="number"
                step="15"
                min="15"
                placeholder="Nhập số phút thực hiện"
                {...register('durationMinutes')}
              />
            </FormField>
          </div>

          <FormField
            label="Mô tả công việc"
            htmlFor="service-description"
            required
            error={errors.description?.message}
          >
            <textarea
              id="service-description"
              rows={4}
              placeholder="Các bước thực hiện, vật tư bao gồm và điều kiện bảo hành..."
              className={`w-full rounded-md border px-3 py-2.5 text-[15px] font-sans text-ink bg-white outline-none transition-colors duration-150 placeholder:text-neutral-400 ${
                errors.description
                  ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
                  : 'border-neutral-200 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20'
              }`}
              {...register('description')}
            />
          </FormField>

          <div className="pt-2 border-t border-neutral-200">
            <input
              ref={addFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              className="hidden"
              onChange={handleSelectNewFiles}
            />
            <input
              ref={replaceFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={handleReplaceFileChange}
            />

            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-semibold text-ink">
                Hình ảnh dịch vụ
              </h4>

              {fields.length < MAX_IMAGES && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  isLoading={isUploadingNew}
                  disabled={isBusyUploading || isSubmitting}
                  onClick={() => addFileInputRef.current?.click()}
                  leftIcon={<Upload className="w-3.5 h-3.5" />}
                >
                  Tải ảnh lên
                </Button>
              )}
            </div>

            {fields.length === 0 ? (
              <button
                type="button"
                disabled={isBusyUploading || isSubmitting}
                onClick={() => addFileInputRef.current?.click()}
                className="w-full rounded-md border border-dashed border-neutral-300 bg-neutral-50 hover:bg-neutral-100/70 transition-colors py-6 px-4 flex flex-col items-center justify-center text-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ImageIcon className="w-6 h-6 text-neutral-400 mb-1.5" />
                <span className="text-sm font-medium text-ink">
                  Chọn ảnh từ thiết bị
                </span>
              </button>
            ) : (
              <div className="space-y-3">
                {fields.map((field, index) => {
                  const previewUrl =
                    watchedImages?.[index]?.imageUrl || field.imageUrl || ''

                  return (
                    <div
                      key={field.id}
                      className="p-3 rounded-md bg-neutral-50 border border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center gap-3"
                    >
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2 py-0.5 rounded bg-white border border-neutral-200 text-xs font-semibold text-ink">
                          #{index + 1}
                        </span>
                        <button
                          type="button"
                          disabled={index === 0 || isBusyUploading}
                          onClick={() => swap(index, index - 1)}
                          className="p-1 text-neutral-400 hover:text-neutral-600 disabled:opacity-40 cursor-pointer"
                          title="Đưa lên trước"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === fields.length - 1 || isBusyUploading}
                          onClick={() => swap(index, index + 1)}
                          className="p-1 text-neutral-400 hover:text-neutral-600 disabled:opacity-40 cursor-pointer"
                          title="Đưa xuống sau"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {previewUrl ? (
                          <img
                            key={previewUrl}
                            src={previewUrl}
                            alt={
                              watchedImages?.[index]?.altText ||
                              `Ảnh dịch vụ ${index + 1}`
                            }
                            className="w-14 h-14 rounded-md object-cover border border-neutral-200 bg-white shrink-0"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-md border border-neutral-200 bg-white flex items-center justify-center text-neutral-400 shrink-0">
                            <ImageIcon className="w-5 h-5" />
                          </div>
                        )}

                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          isLoading={replacingIndex === index}
                          disabled={isBusyUploading || isSubmitting}
                          onClick={() => triggerReplaceImage(index)}
                        >
                          Đổi ảnh
                        </Button>
                      </div>

                      <div className="flex-1 w-full">
                        <input
                          type="hidden"
                          {...register(`images.${index}.imageUrl`)}
                        />
                        <Input
                          placeholder="Mô tả ảnh"
                          {...register(`images.${index}.altText`)}
                        />
                        {errors.images?.[index]?.imageUrl && (
                          <p className="text-xs text-red-500 mt-1">
                            {errors.images[index].imageUrl.message}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={isBusyUploading}
                        onClick={() => remove(index)}
                        className="p-1 text-neutral-400 hover:text-neutral-600 transition-colors cursor-pointer shrink-0 bg-transparent border-0 rounded-none disabled:opacity-40"
                        aria-label="Xóa ảnh"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-neutral-200 flex items-center justify-end gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={isSubmitting || isBusyUploading}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSubmitting}
              disabled={isBusyUploading}
              leftIcon={<Save className="w-4 h-4" />}
            >
              {isEditing ? 'Lưu thay đổi' : 'Tạo gói dịch vụ'}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  )
}

export default ServiceFormModal
