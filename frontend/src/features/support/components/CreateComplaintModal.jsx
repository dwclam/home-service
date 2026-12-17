import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ImagePlus, Loader2, X } from 'lucide-react'
import toast from 'react-hot-toast'

import { createComplaintSchema } from '../schemas'
import { getMyCustomerBookings } from '../../booking/api'
import {
  IMAGE_FILE_ACCEPT,
  uploadImageFile,
} from '../../uploads/uploadApi'
import {
  COMPLAINT_CATEGORY,
  COMPLAINT_CATEGORY_LABELS,
} from '../../../constants/status'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import { Select } from '../../../components/ui/Select'
import { FormField } from '../../../components/ui/FormField'

const MAX_EVIDENCE_IMAGES = 3

const CreateComplaintModalBody = ({
  defaultBookingId = '',
  onClose,
  onSubmitComplaint,
}) => {
  const fileInputRef = useRef(null)
  const [recentBookings, setRecentBookings] = useState([])
  const [attachmentUrls, setAttachmentUrls] = useState([])
  const [isUploadingImage, setIsUploadingImage] = useState(false)

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createComplaintSchema),
    defaultValues: {
      category: COMPLAINT_CATEGORY.SERVICE,
      bookingId: defaultBookingId ? String(defaultBookingId) : '',
      subject: '',
      description: '',
    },
  })

  const descriptionValue = useWatch({ control, name: 'description' }) || ''

  useEffect(() => {
    let isMounted = true
    getMyCustomerBookings({ page: 0, size: 30 })
      .then((res) => {
        if (isMounted) {
          setRecentBookings(res.items || [])
        }
      })
      .catch(() => {
        // Optional dropdown, ignore if empty
      })

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSubmitting && !isUploadingImage) {
        onClose?.()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isSubmitting, isUploadingImage, onClose])

  // Chọn lại đơn mặc định sau khi danh sách <option> đơn hàng đã mount xong vào DOM
  useEffect(() => {
    if (!defaultBookingId || recentBookings.length === 0) return
    const targetId = String(defaultBookingId)
    if (recentBookings.some((b) => String(b.id) === targetId)) {
      setValue('bookingId', targetId)
    }
  }, [defaultBookingId, recentBookings, setValue])

  const handleSelectFiles = async (event) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (files.length === 0) return

    const remainingSlots = MAX_EVIDENCE_IMAGES - attachmentUrls.length
    if (remainingSlots <= 0) {
      toast.error(`Chỉ được đính kèm tối đa ${MAX_EVIDENCE_IMAGES} ảnh bằng chứng.`)
      return
    }

    const filesToUpload = files.slice(0, remainingSlots)
    setIsUploadingImage(true)
    try {
      const uploadedUrls = []
      for (const file of filesToUpload) {
        const res = await uploadImageFile(file)
        if (res?.url) {
          uploadedUrls.push(res.url)
        }
      }
      if (uploadedUrls.length > 0) {
        setAttachmentUrls((prev) =>
          Array.from(new Set([...prev, ...uploadedUrls])).slice(
            0,
            MAX_EVIDENCE_IMAGES
          )
        )
      }
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          'Không thể tải ảnh bằng chứng lên. Vui lòng thử lại.'
      )
    } finally {
      setIsUploadingImage(false)
    }
  }

  const handleRemoveAttachment = (targetUrl) => {
    setAttachmentUrls((prev) => prev.filter((url) => url !== targetUrl))
  }

  const onSubmit = async (values) => {
    await onSubmitComplaint({
      ...values,
      attachmentUrls,
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-xs font-sans overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-complaint-modal-title"
      onClick={(event) => {
        if (
          event.target === event.currentTarget &&
          !isSubmitting &&
          !isUploadingImage
        ) {
          onClose?.()
        }
      }}
    >
      <div className="nestify-modal-pop bg-white border border-[#dce7f5] rounded-[8px] shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden overscroll-contain">
        <div className="px-6 py-4 border-b border-[#edf3fc] flex items-center justify-between shrink-0">
          <h3
            id="create-complaint-modal-title"
            className="text-[17px] font-semibold text-ink"
          >
            Tạo yêu cầu hỗ trợ
          </h3>
          <button
            type="button"
            disabled={isSubmitting || isUploadingImage}
            onClick={onClose}
            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
            aria-label="Đóng hộp thoại"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit(onSubmit)}
          className="p-6 space-y-4 overflow-y-auto"
        >
          <FormField
            label="Danh mục hỗ trợ"
            htmlFor="complaint-category"
            required
            error={errors.category?.message}
          >
            <Select id="complaint-category" {...register('category')}>
              {Object.entries(COMPLAINT_CATEGORY_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField
            label="Đơn đặt lịch liên quan"
            htmlFor="complaint-booking-id"
            error={errors.bookingId?.message}
          >
            <Select id="complaint-booking-id" {...register('bookingId')}>
              <option value="">Không gắn đơn hàng cụ thể</option>
              {recentBookings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.bookingCode} — {b.serviceTitle}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField
            label="Tiêu đề yêu cầu"
            htmlFor="complaint-subject"
            required
            error={errors.subject?.message}
          >
            <Input
              id="complaint-subject"
              {...register('subject')}
              placeholder="Ví dụ: Cần hỗ trợ hoàn tiền đơn đặt lịch..."
            />
          </FormField>

          <FormField
            label="Nội dung chi tiết"
            htmlFor="complaint-description"
            required
            error={errors.description?.message}
          >
            <textarea
              id="complaint-description"
              rows={4}
              {...register('description')}
              placeholder="Mô tả rõ vấn đề bạn gặp phải để bộ phận hỗ trợ xử lý nhanh hơn..."
              className="w-full rounded-md border border-neutral-200 px-3.5 py-2.5 text-sm text-ink placeholder:text-neutral-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
            />
            <div className="mt-1 flex justify-end text-[11px] text-neutral-400 tabular-nums">
              {descriptionValue.length}/2000
            </div>
          </FormField>

          {/* Đính kèm ảnh bằng chứng hiện trường (tối đa 3 ảnh) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-neutral-700">
                Ảnh bằng chứng hiện trường (tùy chọn)
              </span>
              <span className="text-[11px] text-neutral-400 tabular-nums">
                {attachmentUrls.length}/{MAX_EVIDENCE_IMAGES} ảnh · tối đa 5MB/ảnh
              </span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept={IMAGE_FILE_ACCEPT}
              multiple
              onChange={handleSelectFiles}
              className="hidden"
              tabIndex={-1}
            />

            <div className="flex flex-wrap items-center gap-2.5">
              {attachmentUrls.map((url, idx) => (
                <div key={url} className="relative">
                  <img
                    src={url}
                    alt={`Ảnh bằng chứng ${idx + 1}`}
                    className="h-18 w-20 rounded-lg object-cover border border-[#dce7f5]"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(url)}
                    disabled={isSubmitting}
                    aria-label={`Xóa ảnh bằng chứng ${idx + 1}`}
                    className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-white shadow hover:bg-red-600 transition-colors cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}

              {attachmentUrls.length < MAX_EVIDENCE_IMAGES && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isSubmitting || isUploadingImage}
                  className="inline-flex h-18 w-24 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[#c8dbf5] bg-[#f8fbff] text-xs font-medium text-primary-700 transition-colors hover:border-primary-400 hover:bg-[#eef5ff] disabled:opacity-50 cursor-pointer"
                >
                  {isUploadingImage ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ImagePlus className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span className="text-[11px]">
                    {isUploadingImage ? 'Đang tải...' : 'Thêm ảnh'}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={onClose}
              disabled={isSubmitting || isUploadingImage}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={isSubmitting}
              disabled={isUploadingImage}
            >
              Gửi yêu cầu
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

export const CreateComplaintModal = ({
  isOpen,
  defaultBookingId = '',
  onClose,
  onSubmitComplaint,
}) => {
  if (!isOpen) return null
  return (
    <CreateComplaintModalBody
      defaultBookingId={defaultBookingId}
      onClose={onClose}
      onSubmitComplaint={onSubmitComplaint}
    />
  )
}

export default CreateComplaintModal
