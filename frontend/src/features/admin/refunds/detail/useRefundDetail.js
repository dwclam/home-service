import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { confirmAdminRefundSucceeded, getAdminRefundDetail, markAdminRefundFailed } from '../../refundApi'

export function useRefundDetail(refundId) {
  const [refund, setRefund] = useState(null)
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const [modal, setModal] = useState(null)
  const [submitError, setSubmitError] = useState('')
  const request = useRef(null)

  // Chỉ giữ số tài khoản đầy đủ trong màn hình chi tiết đang mở.
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    request.current = signal
    getAdminRefundDetail(refundId, { signal }).then(data => {
      if (signal.aborted) return
      setRefund(data)
      setError('')
    }).catch(err => {
      if (!signal.aborted) {
        setError(err.response?.data?.message || 'Không thể tải chi tiết lệnh hoàn tiền.')
      }
    }).finally(() => {
      if (!signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [refundId, revision])

  function reload() {
    setLoading(true)
    setRevision(value => value + 1)
  }

  function close() {
    setSubmitError('')
    setModal(null)
  }

  const open = refund?.status === 'PENDING' || refund?.status === 'UNKNOWN'
  const blocked = loading || Boolean(error)

  async function submit(payload) {
    if (!refund?.id || !open || blocked || !modal) return
    const signal = request.current
    const confirm = modal === 'confirm'
    const save = confirm ? confirmAdminRefundSucceeded : markAdminRefundFailed
    setSubmitError('')
    try {
      const { data, message } = await save(refund.id, payload)
      if (signal.aborted) return
      close()
      if (data) setRefund(data)
      else reload()
      toast.success(message)
    } catch (err) {
      if (signal.aborted) return
      const api = err.response?.data
      if (err.response?.status === 409 && api?.code === 'REFUND_STATUS_CONFLICT') {
        close()
        toast.error(api.message || 'Trạng thái lệnh đã thay đổi. Đang tải lại kết quả.')
        reload()
        return
      }
      setSubmitError(api?.message || (confirm
        ? 'Không thể xác nhận chuyển khoản hoàn tiền lúc này.'
        : 'Không thể đánh dấu lệnh hoàn tiền thất bại.'))
    }
  }

  return { refund, loading, blocked, error, reload, open, modal, setModal, close, submit, submitError }
}
