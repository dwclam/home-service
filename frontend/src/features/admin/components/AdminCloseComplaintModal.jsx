import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Info } from 'lucide-react'
import { adminCloseComplaintSchema } from '../complaintSchemas'
import { ComplaintDialog } from '../complaints/ComplaintDialog'

export function AdminCloseComplaintModal({ mode, complaint, onClose, onConfirm }) {
  const isResolve = mode === 'RESOLVE'
  const { register, control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(adminCloseComplaintSchema),
    defaultValues: { resolution: '' },
  })
  const resolution = useWatch({ control, name: 'resolution' })

  async function submit(values) {
    try {
      await onConfirm({ mode, resolution: values.resolution.trim() })
    } catch (error) {
      setError('root', { message: error?.response?.data?.message || 'Không thể cập nhật kết luận xử lý.' })
    }
  }

  return (
    <ComplaintDialog title={isResolve ? 'Giải quyết khiếu nại' : 'Từ chối khiếu nại'} onClose={onClose} busy={isSubmitting}>
      <form onSubmit={handleSubmit(submit)}>
        <p className="cp-case">
          {complaint.subject}
          <small>{complaint.customer?.displayName || '—'}{complaint.booking && ' · ' + complaint.booking.bookingCode}</small>
        </p>
        <label htmlFor="admin-complaint-resolution">{isResolve ? 'Kết luận gửi khách hàng' : 'Lý do từ chối'}</label>
        <textarea id="admin-complaint-resolution" autoFocus rows={4} maxLength={1000} {...register('resolution')}
          aria-required="true" aria-invalid={!!errors.resolution} readOnly={isSubmitting}
          placeholder={isResolve ? 'Nhập kết quả xử lý đã thống nhất…' : 'Nêu rõ căn cứ từ chối…'} />
        <div className="cp-counter">
          <span role="alert">{errors.resolution?.message || errors.root?.message}</span>{resolution.length}/1000
        </div>
        <p className="cp-hint">
          <Info size={16} />
          <span>Khách hàng sẽ thấy nội dung này và cuộc trao đổi sẽ đóng. Thao tác này không tự động hoàn tiền.</span>
        </p>
        <footer>
          <button type="button" className="ov-btn" onClick={onClose} disabled={isSubmitting}>Hủy</button>
          <button type="submit" className={'ov-btn ov-primary' + (isResolve ? '' : ' danger')} disabled={isSubmitting}>
            {isSubmitting ? 'Đang xử lý…' : isResolve ? 'Xác nhận giải quyết' : 'Xác nhận từ chối'}
          </button>
        </footer>
      </form>
    </ComplaintDialog>
  )
}

export default AdminCloseComplaintModal
