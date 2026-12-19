import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import {
  assignAdminComplaint, getAdminComplaintDetail, getAdminComplaintMessages,
  rejectAdminComplaint, resolveAdminComplaint, sendAdminComplaintMessage,
} from '../operationsApi'

const limit = 30
// Tránh che hàng nút xử lý và phân trang ở cạnh dưới màn hình.
const notice = { position: 'top-center', id: 'complaint-action' }

function mergeMessages(current, incoming) {
  const byId = new Map(current.map(message => [message.id, message]))
  for (const message of incoming) byId.set(message.id, message)
  return [...byId.values()].sort((a, b) => a.id - b.id)
}

// Mỗi khung trao đổi được gắn key theo mã khiếu nại để tách các yêu cầu đang tải.
export function useComplaintThread(id, onUpdated, onMessage) {
  const [item, setItem] = useState(null)
  const [messages, setMessages] = useState([])
  const [beforeId, setBeforeId] = useState(null)
  const [canSend, setCanSend] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [busy, setBusy] = useState(false)
  const mounted = useRef(false)
  const afterId = useRef(null)
  const lastMessageAt = messages.at(-1)?.createdAt

  useEffect(() => {
    if (lastMessageAt) onMessage(id, lastMessageAt)
  }, [id, lastMessageAt, onMessage])

  useEffect(() => {
    let active = true
    mounted.current = true
    Promise.all([getAdminComplaintDetail(id), getAdminComplaintMessages(id, { limit })])
      .then(([detail, page]) => {
        if (!active) return
        setItem(detail)
        setMessages(page.items || [])
        setCanSend(Boolean(page.canSendMessage))
        setBeforeId(page.hasMore ? page.nextBeforeId : null)
        afterId.current = page.lastMessageId
      })
      .catch(err => {
        if (active) setError(err?.response?.data?.message || 'Không thể tải chi tiết khiếu nại.')
      })
    return () => {
      active = false
      mounted.current = false
    }
  }, [id, attempt])

  useEffect(() => {
    if (item?.status !== 'OPEN' && item?.status !== 'IN_REVIEW') return
    let active = true
    let pending = false
    const timer = setInterval(async () => {
      if (pending) return
      pending = true
      try {
        const page = await getAdminComplaintMessages(id, { afterId: afterId.current || undefined, limit })
        if (!active) return
        if (page.items?.length) {
          setMessages(prev => mergeMessages(prev, page.items))
          afterId.current = page.lastMessageId
        }
        setCanSend(Boolean(page.canSendMessage))
      } catch {
        // Giữ cuộc trao đổi khi mất kết nối tạm thời và thử lại ở lần kế tiếp.
      } finally {
        pending = false
      }
    }, 8000)
    return () => { active = false; clearInterval(timer) }
  }, [id, item?.status])

  async function loadOlder() {
    if (!beforeId || loadingOlder) return
    setLoadingOlder(true)
    try {
      const page = await getAdminComplaintMessages(id, { beforeId, limit })
      setMessages(prev => mergeMessages(prev, page.items || []))
      setBeforeId(page.hasMore ? page.nextBeforeId : null)
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Không thể tải tin nhắn cũ hơn.', notice)
    } finally {
      setLoadingOlder(false)
    }
  }

  async function assign() {
    if (busy || item.status !== 'OPEN') return
    setBusy(true)
    try {
      const res = await assignAdminComplaint(item.id, {})
      if (!mounted.current) return
      setItem(res.data)
      setCanSend(Boolean(res.data.canCurrentAdminReply))
      onUpdated(res.data)
      toast.success(res.message, notice)
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Không thể tiếp nhận khiếu nại.', notice)
    } finally {
      setBusy(false)
    }
  }

  const canClose = item?.status === 'IN_REVIEW' && Boolean(item.canCurrentAdminReply)

  async function finish({ mode, resolution }) {
    if (!canClose || busy) return
    const close = mode === 'RESOLVE' ? resolveAdminComplaint : rejectAdminComplaint
    const res = await close(item.id, { resolution })
    if (!mounted.current) return
    setItem(res.data)
    setCanSend(false)
    onUpdated(res.data)
    toast.success(res.message, notice)
  }

  async function send(body) {
    if (!canSend || busy) return false
    setBusy(true)
    try {
      const message = await sendAdminComplaintMessage(id, { body, bookingId: item.booking?.id })
      // Chỉ polling tiến con trỏ để không bỏ qua tin khách gửi cùng lúc.
      setMessages(prev => mergeMessages(prev, [message]))
      return true
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Không thể gửi tin nhắn phản hồi.', notice)
      return false
    } finally {
      setBusy(false)
    }
  }

  function retry() {
    setError('')
    setAttempt(prev => prev + 1)
  }

  return {
    item, messages, beforeId, loadingOlder, loadOlder, canSend, canClose, error, retry,
    assign, send, busy, finish,
  }
}
