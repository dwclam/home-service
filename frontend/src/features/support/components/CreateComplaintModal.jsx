import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  CreditCard,
  HelpCircle,
  ImagePlus,
  Loader2,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react'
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

const CATEGORY_CARDS = [
  {
    value: COMPLAINT_CATEGORY.SERVICE,
    label: COMPLAINT_CATEGORY_LABELS[COMPLAINT_CATEGORY.SERVICE],
    hint: 'Thợ trễ, chất lượng dịch vụ',
    icon: Wrench,
    suggestions: [
      'Thợ đến muộn / không đúng giờ hẹn',
      'Chất lượng dịch vụ chưa đạt yêu cầu',
      'Cần hỗ trợ can thiệp đơn đang thực hiện',
    ],
  },
  {
    value: COMPLAINT_CATEGORY.PAYMENT,
    label: COMPLAINT_CATEGORY_LABELS[COMPLAINT_CATEGORY.PAYMENT],
    hint: 'Hoàn cọc, lỗi giao dịch VNPay',
    icon: CreditCard,
    suggestions: [
      'Chưa nhận được tiền hoàn cọc',
      'VNPay đã trừ tiền nhưng đơn chưa cập nhật',
      'Thắc mắc về khoản thanh toán 70%',
    ],
  },
  {
    value: COMPLAINT_CATEGORY.OTHER,
    label: COMPLAINT_CATEGORY_LABELS[COMPLAINT_CATEGORY.OTHER],
    hint: 'Tài khoản, góp ý hệ thống',
    icon: HelpCircle,
    suggestions: [
      'Cần hỗ trợ về tài khoản cá nhân',
      'Góp ý cải thiện dịch vụ Nestify',
    ],
  },
]

const CreateComplaintModalBody = ({
  defaultBookingId = '',
  defaultCategory = COMPLAINT_CATEGORY.SERVICE,
  defaultSubject = '',
  onClose,
  onSubmitComplaint,
}) => {
  const fileInputRef = useRef(null)
  const [recentBookings, setRecentBookings] = useState([])
  const [attachmentUrls, setAttachmentUrls] = useState([])
  const [isUploadingImage, setIsUploadingImage] = useState(false)

  const safeDefaultCategory = Object.values(COMPLAINT_CATEGORY).includes(
    defaultCategory
  )
    ? defaultCategory
    : COMPLAINT_CATEGORY.SERVICE

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createComplaintSchema),
    defaultValues: {
      category: safeDefaultCategory,
      bookingId: defaultBookingId ? String(defaultBookingId) : '',
      subject: defaultSubject || '',
      description: '',
    },
  })

  const selectedCategory = useWatch({ control, name: 'category' }) || safeDefaultCategory
  const selectedBookingId = useWatch({ control, name: 'bookingId' }) || ''
  const subjectValue = useWatch({ control, name: 'subject' }) || ''
  const descriptionValue = useWatch({ control, name: 'description' }) || ''

  const activeCategoryMeta =
    CATEGORY_CARDS.find((c) => c.value === selectedCategory) || CATEGORY_CARDS[0]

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
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isSubmitting && !isUploadingImage) {
        onClose?.()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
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

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-ink/50 backdrop-blur-sm font-sans overscroll-contain"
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
      <div className="nestify-modal-pop bg-white border border-[#dce7f5] rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden overscroll-contain">
        {/* Header */}
        <div className="px-5 py-4 sm:px-6 border-b border-[#edf3fc] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3
              id="create-complaint-modal-title"
              className="font-display text-base sm:text-lg font-bold text-ink"
            >
              Gửi yêu cầu hỗ trợ &amp; khiếu nại
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Đội ngũ Nestify phản hồi trong 2–4 giờ làm việc
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting || isUploadingImage}
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:bg-neutral-100 hover:text-ink cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
            aria-label="Đóng hộp thoại"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit(onSubmit)}
          className="p-5 sm:p-6 space-y-4 overflow-y-auto"
        >
          {/* Chọn danh mục bằng 3 thẻ trực quan */}
          <input type="hidden" {...register('category')} />
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-neutral-700">
              Chọn nhóm vấn đề <span className="text-red-500">*</span>
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {CATEGORY_CARDS.map((cat) => {
                const Icon = cat.icon
                const isSelected = selectedCategory === cat.value
                return (
                  <button
                    key={cat.value}
                    type="button"
                    onClick={() =>
                      setValue('category', cat.value, { shouldValidate: true })
                    }
                    className={`flex sm:flex-col items-center sm:items-start gap-2.5 sm:gap-1.5 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-primary-500 bg-primary-50/75 ring-1 ring-primary-500/20'
                        : 'border-[#dce7f5] bg-white hover:border-primary-300 hover:bg-[#f8fbff]'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        isSelected
                          ? 'bg-primary-600 text-white'
                          : 'bg-[#f1f6ff] text-primary-600'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-bold leading-snug ${
                          isSelected ? 'text-primary-800' : 'text-ink'
                        }`}
                      >
                        {cat.label}
                      </p>
                      <p className="text-[11px] text-neutral-500 truncate sm:whitespace-normal leading-tight mt-0.5">
                        {cat.hint}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
            {errors.category?.message && (
              <p className="text-xs text-red-600">{errors.category.message}</p>
            )}
          </div>

          <FormField
            label="Đơn đặt lịch liên quan (khuyến nghị gắn đơn để xử lý nhanh)"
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

          {selectedBookingId && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/75 px-3.5 py-2.5 text-xs text-emerald-900">
              <ShieldCheck
                className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600"
                aria-hidden="true"
              />
              <p className="leading-relaxed">
                Khi gắn đơn đặt lịch, khoản đối soát của đơn này sẽ được{' '}
                <strong>tự động tạm giữ</strong> để bảo vệ quyền lợi của bạn cho
                tới khi yêu cầu được giải quyết.
              </p>
            </div>
          )}

          {/* Tiêu đề + Chip gợi ý 1 chạm */}
          <div className="space-y-2">
            <FormField
              label="Tiêu đề yêu cầu"
              htmlFor="complaint-subject"
              required
              error={errors.subject?.message}
            >
              <Input
                id="complaint-subject"
                {...register('subject')}
                placeholder="Chọn nhanh gợi ý bên dưới hoặc nhập tiêu đề ngắn gọn..."
              />
            </FormField>

            <div className="flex flex-wrap items-center gap-1.5">
              {activeCategoryMeta.suggestions.map((suggestion) => {
                const isPicked = subjectValue.trim() === suggestion
                return (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() =>
                      setValue('subject', suggestion, {
                        shouldValidate: true,
                        shouldDirty: true,
                      })
                    }
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      isPicked
                        ? 'border-primary-500 bg-primary-50 text-primary-700'
                        : 'border-[#dce7f5] bg-[#f8fbff] text-neutral-600 hover:border-primary-300 hover:text-primary-700'
                    }`}
                  >
                    <Sparkles className="h-3 w-3 shrink-0 text-primary-500" />
                    <span>{suggestion}</span>
                  </button>
                )
              })}
            </div>
          </div>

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
              placeholder="Mô tả rõ sự việc, thời điểm phát sinh và mong muốn hỗ trợ của bạn..."
              className="w-full rounded-lg border border-neutral-200 px-3.5 py-2.5 text-sm text-ink placeholder:text-neutral-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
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
                    className="h-20 w-24 rounded-xl object-cover border border-[#dce7f5] shadow-xs"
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
                  className="inline-flex h-20 w-24 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#c8dbf5] bg-[#f8fbff] text-xs font-medium text-primary-700 transition-colors hover:border-primary-400 hover:bg-[#eef5ff] disabled:opacity-50 cursor-pointer"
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

          <div className="pt-3 border-t border-[#edf3fc] flex items-center justify-end gap-2.5">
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
    </div>,
    document.body
  )
}

export const CreateComplaintModal = ({
  isOpen,
  defaultBookingId = '',
  defaultCategory = COMPLAINT_CATEGORY.SERVICE,
  defaultSubject = '',
  onClose,
  onSubmitComplaint,
}) => {
  if (!isOpen) return null
  return (
    <CreateComplaintModalBody
      defaultBookingId={defaultBookingId}
      defaultCategory={defaultCategory}
      defaultSubject={defaultSubject}
      onClose={onClose}
      onSubmitComplaint={onSubmitComplaint}
    />
  )
}

export default CreateComplaintModal
