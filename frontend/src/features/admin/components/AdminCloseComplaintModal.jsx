import { useEffect } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { X, CheckCircle2, XCircle } from 'lucide-react'

import { adminCloseComplaintSchema } from '../complaintSchemas'
import { Button } from '../../../components/ui/Button'
import { FormField } from '../../../components/ui/FormField'

export const AdminCloseComplaintModal = ({
  isOpen,
  mode,
  complaint,
  onClose,
  onConfirm,
}) => {
  const isResolve = mode === 'RESOLVE'

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(adminCloseComplaintSchema),
    defaultValues: { resolution: '' },
  })

  const resolutionValue = useWatch({ control, name: 'resolution' }) || ''

  useEffect(() => {
    if (isOpen) {
      reset({ resolution: '' })
    }
  }, [isOpen, mode, reset])

  if (!isOpen || !complaint) return null

  const onSubmit = async (values) => {
    await onConfirm({
      mode,
      resolution: values.resolution.trim(),
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-close-complaint-title"
    >
      <div className="bg-white border border-neutral-200 rounded-lg shadow-lg w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <h3
            id="admin-close-complaint-title"
            className="text-[17px] font-semibold text-ink"
          >
            {isResolve ? 'Kết luận giải quyết khiếu nại' : 'Từ chối khiếu nại'}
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

        <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-4">
          <div className="p-3.5 rounded-md bg-neutral-50 border border-neutral-200 text-sm">
            <p className="font-semibold text-ink">{complaint.subject}</p>
            <p className="text-xs text-neutral-500 mt-1">
              Khách hàng: {complaint.customer?.displayName || '—'}
              {complaint.booking?.bookingCode
                ? ` · Đơn ${complaint.booking.bookingCode}`
                : ''}
            </p>
          </div>

          <div
            className={`p-3.5 rounded-md border text-xs flex items-start gap-2.5 leading-relaxed ${
              isResolve
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {isResolve ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            )}
            <span>
              {isResolve
                ? 'Đóng khiếu nại ở trạng thái đã giải quyết sẽ khóa trao đổi chat hỗ trợ và gửi kết luận hiển thị cho khách hàng. Lưu ý: thao tác này không tự tạo giao dịch hoàn tiền.'
                : 'Từ chối khiếu nại sẽ đóng yêu cầu và khóa trao đổi chat hỗ trợ. Vui lòng nêu rõ căn cứ từ chối.'}
            </span>
          </div>

          <FormField
            label="Nội dung kết luận xử lý"
            htmlFor="admin-complaint-resolution"
            required
            error={errors.resolution?.message}
          >
            <textarea
              id="admin-complaint-resolution"
              rows={4}
              {...register('resolution')}
              placeholder={
                isResolve
                  ? 'Nhập hướng giải quyết đã thống nhất với khách hàng...'
                  : 'Nhập lý do từ chối cụ thể gửi tới khách hàng...'
              }
              className="w-full rounded-md border border-neutral-200 px-3.5 py-2.5 text-sm text-ink placeholder:text-neutral-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none"
            />
            <div className="mt-1 flex justify-end text-[11px] text-neutral-400 tabular-nums">
              {resolutionValue.length}/1000
            </div>
          </FormField>

          <div className="pt-2 flex items-center justify-end gap-3">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Đóng
            </Button>
            <Button
              type="submit"
              variant={isResolve ? 'primary' : 'danger'}
              size="md"
              isLoading={isSubmitting}
            >
              {isResolve ? 'Xác nhận giải quyết' : 'Xác nhận từ chối'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default AdminCloseComplaintModal
