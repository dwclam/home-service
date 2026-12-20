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
const imageFeedback = { id: 'provider-service-image', position: 'top-center' }

export const ServiceFormModal = ({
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
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(providerServiceSchema),
    defaultValues: {
      title: initialData?.title || '',
      categoryId: initialData?.categoryId ?? '',
      basePriceVnd: initialData?.basePriceVnd ?? '',
      durationMinutes: initialData?.durationMinutes ?? '',
      description: initialData?.description || '',
      status: initialData?.status || '',
      images: (initialData?.images || []).map((img, index) => ({
        id: img.id,
        imageUrl: img.imageUrl || '',
        altText: img.altText || '',
        sortOrder: img.sortOrder ?? index,
      })),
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
  const categoryId = useWatch({ control, name: 'categoryId' })
  const missingOriginalCategory = initialData?.categoryId != null &&
    !categories.some(cat => String(cat.id) === String(initialData.categoryId))

  const isBusyUploading = isUploadingNew || replacingIndex !== null

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSubmitting && !isBusyUploading) {
        onClose?.()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isSubmitting, isBusyUploading, onClose])

  const handleSelectNewFiles = async (event) => {
    const selectedFiles = Array.from(event.target.files || [])
    event.target.value = ''

    if (selectedFiles.length === 0) return

    const remainingSlots = MAX_IMAGES - fields.length
    if (remainingSlots <= 0) {
      toast.error(`Mỗi gói dịch vụ tối đa ${MAX_IMAGES} ảnh.`, imageFeedback)
      return
    }

    const filesToUpload = selectedFiles.slice(0, remainingSlots)
    if (selectedFiles.length > remainingSlots) {
      toast.error(`Chỉ có thể thêm tối đa ${remainingSlots} ảnh nữa.`, { position: 'top-center' })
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
          : 'Đã tải ảnh lên.',
        imageFeedback
      )
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          'Tải ảnh lên thất bại.',
        imageFeedback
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
        toast.success('Đã cập nhật ảnh.', imageFeedback)
      }
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          'Đổi ảnh thất bại.',
        imageFeedback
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
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-ink/40 backdrop-blur-[1px] font-sans overscroll-contain"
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
      <div className="bg-white border border-[#dbe6f4] rounded-2xl shadow-lg w-full max-w-2xl max-h-full flex flex-col overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#e5edf7] flex items-center justify-between shrink-0">
          <h3
            id="service-modal-title"
            className="font-display text-xl font-bold tracking-tight text-ink"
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
          id="provider-service-form"
          onSubmit={handleSubmit(handleFormSubmit)}
          className="overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-3.5"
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
              placeholder="Vệ sinh điều hòa treo tường"
              {...register('title')}
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <FormField
              label="Danh mục"
              htmlFor="service-category"
              required
              error={errors.categoryId?.message}
            >
              <Select
                id="service-category"
                value={categoryId}
                error={Boolean(errors.categoryId)}
                {...register('categoryId')}
              >
                <option value="" disabled hidden>Chọn danh mục</option>
                {missingOriginalCategory && (
                  <option value={initialData.categoryId} disabled hidden>
                    {initialData.categoryName || 'Danh mục hiện tại'}
                  </option>
                )}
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
                <option value="" disabled hidden>Chọn trạng thái</option>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <FormField
              label="Giá niêm yết (đ)"
              htmlFor="service-price"
              required
              error={errors.basePriceVnd?.message}
            >
              <Input
                id="service-price"
                type="number"
                step="1000"
                min="10000"
                placeholder="250000"
                {...register('basePriceVnd')}
              />
            </FormField>

            <FormField
              label="Thời lượng dự kiến (phút)"
              htmlFor="service-duration"
              required
              error={errors.durationMinutes?.message}
            >
              <Input
                id="service-duration"
                type="number"
                step="15"
                min="15"
                placeholder="60"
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
              rows={3}
              placeholder="Các bước thực hiện, vật tư bao gồm và điều kiện bảo hành..."
              className={`w-full rounded-md border px-3 py-2.5 text-[15px] font-sans text-ink bg-white outline-none transition-colors duration-150 placeholder:text-neutral-400 ${
                errors.description
                  ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
                  : 'border-neutral-200 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20'
              }`}
              {...register('description')}
            />
          </FormField>

          <div className="pt-3.5 border-t border-[#e5edf7]">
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

            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-medium text-ink">
                Hình ảnh <span className="text-xs text-neutral-500">{fields.length}/{MAX_IMAGES}</span>
              </h4>

              {fields.length > 0 && fields.length < MAX_IMAGES && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="whitespace-nowrap"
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
                className="w-full mt-2 rounded-lg border border-dashed border-[#c5d9f2] bg-[#f8fbff] hover:bg-[#eff6ff] transition-colors py-3.5 px-3 flex gap-2 items-center justify-center text-primary-700 text-sm font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Upload size={16} />
                {isUploadingNew ? 'Đang tải ảnh lên…' : 'Tải ảnh lên'}
              </button>
            ) : (
              <div className="mt-3 space-y-3">
                {fields.map((field, index) => {
                  const previewUrl =
                    watchedImages?.[index]?.imageUrl || field.imageUrl || ''

                  return (
                    <div
                      key={field.id}
                      className="p-2 sm:p-3 rounded-lg bg-neutral-50 border border-neutral-200 grid grid-cols-[minmax(0,1fr)_auto_auto] sm:flex items-center gap-2 sm:gap-3"
                    >
                      <div className="col-start-2 col-span-2 row-start-1 flex items-center gap-1 sm:gap-1.5 shrink-0">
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

                      <div className="col-start-1 row-start-1 flex items-center gap-1.5 sm:gap-3 shrink-0">
                        {previewUrl ? (
                          <img
                            key={previewUrl}
                            src={previewUrl}
                            alt={
                              watchedImages?.[index]?.altText ||
                              `Ảnh dịch vụ ${index + 1}`
                            }
                            className="size-10 sm:size-14 rounded-md object-cover border border-neutral-200 bg-white shrink-0"
                          />
                        ) : (
                          <div className="size-10 sm:size-14 rounded-md border border-neutral-200 bg-white flex items-center justify-center text-neutral-400 shrink-0">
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

                      <div className="col-span-2 flex-1 min-w-0">
                        <input
                          type="hidden"
                          {...register(`images.${index}.imageUrl`)}
                        />
                        <Input
                          placeholder="Mô tả ảnh"
                          aria-label={`Mô tả ảnh ${index + 1}`}
                          error={Boolean(errors.images?.[index]?.altText)}
                          {...register(`images.${index}.altText`)}
                        />
                        {errors.images?.[index]?.altText && (
                          <p role="alert" className="text-xs text-red-500 mt-1">
                            {errors.images[index].altText.message}
                          </p>
                        )}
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
        </form>
        <div className="shrink-0 px-4 sm:px-6 py-3.5 border-t border-[#e5edf7] flex items-center justify-end gap-3">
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
            form="provider-service-form"
            variant="primary"
            isLoading={isSubmitting}
            disabled={isBusyUploading}
            leftIcon={<Save className="w-4 h-4" />}
          >
            {isEditing ? 'Lưu thay đổi' : 'Tạo gói dịch vụ'}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default ServiceFormModal
