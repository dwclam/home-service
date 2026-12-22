import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { CalendarCheck, ImagePlus, Loader2, Send, ShieldCheck, X } from 'lucide-react'
import { CategoryIcon, CategoryOptions, SupportLayout, SupportSelect } from './SupportLayout'
import { formatDateVi } from '../../../lib/date'
import toast from 'react-hot-toast'

import { createComplaintSchema } from '../schemas'
import { getBookingDetail, getMyCustomerBookings } from '../../booking/api'
import {
  IMAGE_FILE_ACCEPT,
  uploadImageFile,
} from '../../uploads/uploadApi'
import { COMPLAINT_CATEGORY } from '../../../constants/status'

const MAX_EVIDENCE_IMAGES = 3
const suggestions = {
  SERVICE: ['Thợ đến muộn / không đúng giờ hẹn', 'Chất lượng dịch vụ chưa đạt yêu cầu', 'Cần hỗ trợ can thiệp đơn đang thực hiện'],
  PAYMENT: ['Chưa nhận được tiền hoàn cọc', 'VNPay đã trừ tiền nhưng đơn chưa cập nhật', 'Thắc mắc về khoản thanh toán 70%'],
  OTHER: ['Cần hỗ trợ về tài khoản cá nhân', 'Góp ý cải thiện dịch vụ Nestify'],
}

export function CreateComplaintForm({ defaultBookingId, defaultCategory, onClose, onSubmitComplaint }) {
  const fileInputRef = useRef(null)
  const [bookingsError, setBookingsError] = useState(false)
  const [recentBookings, setRecentBookings] = useState([])
  const [attachmentUrls, setAttachmentUrls] = useState([])
  const [isUploadingImage, setIsUploadingImage] = useState(false)

  const safeDefaultCategory = Object.hasOwn(suggestions, defaultCategory) ? defaultCategory : COMPLAINT_CATEGORY.SERVICE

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
      subject: '',
      description: '',
    },
  })

  const [selectedCategory, selectedBookingId, subjectValue, descriptionValue] = useWatch({
    control, name: ['category', 'bookingId', 'subject', 'description'],
  })
  const missingBooking = selectedBookingId && !recentBookings.some(item => String(item.id) === selectedBookingId)

  useEffect(() => {
    let active = true
    async function loadBookings() {
      const { items } = await getMyCustomerBookings({ page: 0, size: 30 })
      if (!active) return
      setRecentBookings(items)
      if (defaultBookingId && !items.some(item => String(item.id) === defaultBookingId)) {
        const booking = await getBookingDetail(defaultBookingId)
        if (active) setRecentBookings([booking, ...items])
      }
    }
    loadBookings().catch(() => { if (active) setBookingsError(true) })
    return () => { active = false }
  }, [defaultBookingId])

  const busy = isSubmitting || isUploadingImage
  useEffect(() => {
    function escape(event) {
      if (event.key === 'Escape' && !busy && !event.defaultPrevented && !event.target.closest('select')) onClose()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [busy, onClose])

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
    if (isUploadingImage || missingBooking) return
    await onSubmitComplaint({
      ...values,
      attachmentUrls,
    })
  }

  return (
    <SupportLayout title="Gửi yêu cầu hỗ trợ" onBack={onClose} backDisabled={busy}>
      <form className="ph-sheet support-create" onSubmit={handleSubmit(onSubmit)} aria-label="Gửi yêu cầu hỗ trợ">
        <div className="grid min-w-0 gap-4 md:grid-cols-2">
          <div className="support-field">
            <label htmlFor="complaint-category">Vấn đề cần hỗ trợ</label>
            <SupportSelect id="complaint-category" icon={<CategoryIcon category={selectedCategory} />}
              {...register('category', {
                onChange: () => {
                  if (suggestions[selectedCategory].includes(subjectValue)) setValue('subject', '')
                },
              })} disabled={isSubmitting}>
              <CategoryOptions />
            </SupportSelect>
            {errors.category && <p role="alert">{errors.category.message}</p>}
          </div>
          <div className="support-field">
            <label htmlFor="complaint-booking-id">Đơn đặt lịch liên quan <span>Tùy chọn</span></label>
            <SupportSelect id="complaint-booking-id" icon={<CalendarCheck size={17} />}
              {...register('bookingId')} value={selectedBookingId} disabled={isSubmitting}>
              <option value="">Không gắn đơn đặt lịch</option>
              {missingBooking && <option disabled value={selectedBookingId}>
                {bookingsError ? 'Không tải được đơn đã chọn' : 'Đang tải đơn đã chọn…'}
              </option>}
              {recentBookings.map(booking => (
                <option key={booking.id} value={booking.id}>
                  {booking.bookingCode} · {formatDateVi(booking.startsAt)} · {booking.serviceTitle}
                </option>
              ))}
            </SupportSelect>
            {bookingsError && <p role="alert">Không tải được thông tin đơn. Hãy tải lại trang hoặc chọn đơn khác.</p>}
            {errors.bookingId && <p role="alert">{errors.bookingId.message}</p>}
          </div>
        </div>

        {selectedBookingId && !missingBooking && (
          <p className="support-note" role="status">
            <ShieldCheck size={18} className="shrink-0 text-primary-600" />
            Khi yêu cầu còn mở, Nestify sẽ tạm dừng chốt đối soát và lập lệnh chi trả mới cho đối tác của đơn này.
          </p>
        )}

        <div className="support-field">
          <label htmlFor="complaint-subject">Tiêu đề <span>{subjectValue.length}/200</span></label>
          <input id="complaint-subject" placeholder="Tóm tắt vấn đề" maxLength={200}
            aria-invalid={Boolean(errors.subject)} {...register('subject')} />
          {errors.subject && <p role="alert">{errors.subject.message}</p>}
          <div className="support-suggestions">
            <span>Gợi ý</span>
            {suggestions[selectedCategory].map(text => (
              <button type="button" key={text} className="ph-link" onClick={() => setValue('subject', text, { shouldValidate: true })}>
                {text}
              </button>
            ))}
          </div>
        </div>

        <div className="support-field">
          <label htmlFor="complaint-description">Mô tả chi tiết <span>{descriptionValue.length}/2000</span></label>
          <textarea id="complaint-description" rows={3} maxLength={2000}
            aria-invalid={Boolean(errors.description)} {...register('description')}
            placeholder="Chuyện gì đã xảy ra và bạn muốn Nestify hỗ trợ thế nào?" />
          {errors.description && <p role="alert">{errors.description.message}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input type="file" hidden ref={fileInputRef} accept={IMAGE_FILE_ACCEPT} multiple onChange={handleSelectFiles} />
          <button type="button" className="ph-btn border-dashed" disabled={busy || attachmentUrls.length >= MAX_EVIDENCE_IMAGES}
            onClick={() => fileInputRef.current?.click()}>
            {isUploadingImage ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />} Thêm ảnh
          </button>
          <span className="ph-meta">Tối đa {MAX_EVIDENCE_IMAGES} ảnh, mỗi ảnh tối đa 5 MB</span>
          {attachmentUrls.map((url, index) => (
            <div className="relative" key={url}>
              <img className="h-14 w-16 rounded-lg border object-cover" src={url} alt={'Ảnh đính kèm ' + (index + 1)} />
              <button type="button" className="absolute -right-1 -top-1 rounded-full border bg-white p-1"
                aria-label={'Bỏ ảnh ' + (index + 1)} disabled={busy} onClick={() => handleRemoveAttachment(url)}>
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
          <button type="button" className="ph-btn" disabled={busy} onClick={onClose}>Hủy</button>
          <button className="ph-btn ph-primary" type="submit" disabled={busy || Boolean(missingBooking)}>
            {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Gửi yêu cầu
          </button>
        </div>
      </form>
    </SupportLayout>
  )
}
