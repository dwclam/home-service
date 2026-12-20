import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  extractRetryAfterSeconds, getAdminPaymentDetail, reprocessAdminGatewayEvent,
  resolveAdminUnknownPaymentFailed, syncAdminPayment,
} from '../../paymentReconciliationApi'
import { createAdminRefund } from '../../refundApi'
import { canReprocess } from '../paymentList'
import { getRefundDetails } from './paymentDetail'

function notifySync({ data, message }) {
  if (data?.status === 'UNKNOWN') {
    toast('Giao dịch vẫn chưa rõ kết quả từ cổng thanh toán.')
  } else if (data?.status === 'SUCCEEDED' && ['RETURN_REQUIRED', 'UNRESOLVED'].includes(data.allocationStatus)) {
    toast('Đã cập nhật từ cổng. Khoản thu cần tiếp tục rà soát hoặc hoàn trả.')
  } else {
    toast.success(message)
  }
}

export function usePaymentDetail(paymentId) {
  const navigate = useNavigate()
  const refundState = { fromPaymentId: paymentId, paymentList: useLocation().state?.paymentList }
  const [payment, setPayment] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const [action, setAction] = useState(null)
  const [modal, setModal] = useState(null)
  const [cooldown, setCooldown] = useState(0)
  const requestSignal = useRef(null)
  const refund = payment && getRefundDetails(payment)
  const busy = loading || action !== null
  const blocked = busy || Boolean(error)

  useEffect(() => {
    if (!cooldown) return
    const timer = setTimeout(() => setCooldown(value => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  // Chi tiết chứa số tài khoản đầy đủ, chỉ giữ trong màn hình đang mở.
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    requestSignal.current = signal
    getAdminPaymentDetail(paymentId, { signal }).then(data => {
      if (signal.aborted) return
      setPayment(data)
      setError('')
    }).catch(err => {
      if (signal.aborted) return
      setError(err.response?.data?.message || 'Không thể tải chi tiết giao dịch thanh toán.')
    }).finally(() => {
      if (!signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [paymentId, revision])

  function reload() {
    setLoading(true)
    setRevision(value => value + 1)
  }

  // Không áp dụng kết quả POST nếu admin đã rời giao dịch trong lúc chờ.
  async function run(key, request, onSuccess, fallback) {
    if (!payment?.id || blocked) return
    const signal = requestSignal.current
    setAction(key)
    try {
      const result = await request()
      if (!signal.aborted) onSuccess(result)
    } catch (err) {
      if (signal.aborted) return
      const api = err.response?.data
      const status = err.response?.status
      if (key === 'sync' && (status === 429 || api?.code === 'PAYMENT_SYNC_TOO_SOON')) {
        const seconds = extractRetryAfterSeconds(err)
        setCooldown(seconds)
        toast.error(api?.message || `Bạn vừa đồng bộ giao dịch này. Vui lòng thử lại sau ${seconds} giây.`)
        return
      }
      toast.error(api?.message || fallback)
      const resolutionConflict = key === 'resolve' && api?.code === 'PAYMENT_RESOLUTION_NOT_ALLOWED'
      if ((key !== 'sync' && status === 409) || resolutionConflict) {
        setModal(null)
        reload()
      }
    } finally {
      if (!signal.aborted) setAction(null)
    }
  }

  function sync() {
    if (payment.status === 'SUCCEEDED' || cooldown > 0) return
    return run('sync', () => syncAdminPayment(payment.id), result => {
      if (result.data) setPayment(result.data)
      notifySync(result)
    }, 'Không thể đồng bộ trạng thái giao dịch lúc này.')
  }

  function resolve({ reason }) {
    if (payment.status !== 'UNKNOWN') return
    return run('resolve', () => resolveAdminUnknownPaymentFailed(payment.id, { reason }), ({ data, message }) => {
      if (data) setPayment(data)
      setModal(null)
      toast.success(message)
    }, 'Không thể đóng giao dịch chưa thu lúc này.')
  }

  function reprocess(event) {
    if (!canReprocess(event)) return
    return run(event.id, () => reprocessAdminGatewayEvent(event.id), ({ data, message }) => {
      if (data?.processingStatus === 'NEEDS_REVIEW') {
        toast.error(data.processingError || 'Sự kiện vẫn cần kiểm tra tiếp sau khi xử lý lại.')
      } else {
        toast.success(message)
      }
      reload()
    }, 'Không thể xử lý lại sự kiện cổng thanh toán.')
  }

  function createRefund({ note }) {
    if (!refund.canCreate) return
    return run('refund', () => createAdminRefund(payment.id, { note }), ({ data, message }) => {
      setModal(null)
      toast.success(message)
      if (data?.id) navigate('/admin/refunds/' + data.id, { state: refundState })
      else reload()
    }, 'Không thể tạo lệnh hoàn tiền lúc này.')
  }

  return {
    payment, refund, loading, error, reload, busy, blocked, action, modal, setModal, cooldown,
    sync, resolve, reprocess, createRefund, refundState,
  }
}
