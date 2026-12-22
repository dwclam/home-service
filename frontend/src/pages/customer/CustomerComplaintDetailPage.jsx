import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { AlertCircle, CalendarCheck, CheckCircle2, ChevronRight, Loader2, XCircle } from 'lucide-react'
import { SupportLayout } from '../../features/support/components/SupportLayout'
import { useAuthStore } from '../../features/auth/authStore'
import {
  getMyComplaintDetail,
  getMyComplaintMessages,
  sendMyComplaintMessage,
} from '../../features/support/api'
import { subscribeChatEvents } from '../../lib/chatSocket'
import {
  BOOKING_STATUS_CONFIG,
  COMPLAINT_STATUS,
  COMPLAINT_STATUS_CONFIG,
  COMPLAINT_CATEGORY_LABELS,
} from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { ChatComposer, ChatMessageList, useChatThread } from '../../components/chat'
import { ImageLightbox } from '../../components/ui/ImageLightbox'
import { formatDateTimeVi } from '../../lib/date'

const SUPPORT_CHAT_ROLE_LABELS = {
  ADMIN: 'Hỗ trợ Nestify',
  PROVIDER: 'Nhà cung cấp',
  CUSTOMER: 'Bạn',
}

function ComplaintDetail({ complaintId, account }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  const back = () => navigate('/customer/complaints', { state, replace: true })

  const [complaint, setComplaint] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [previewEvidenceIndex, setPreviewEvidenceIndex] = useState(-1)

  const reloadComplaintDetail = async () => {
    if (!complaintId) return
    try {
      const detailRes = await getMyComplaintDetail(complaintId)
      setComplaint(detailRes)
    } catch {
      // Bỏ qua nếu không thể tải lại chi tiết
    }
  }

  const chatThread = useChatThread({
    threadKey: complaintId ? `complaint:${complaintId}` : null,
    enabled: Boolean(complaintId),
    fetchMessages: (params) => getMyComplaintMessages(complaintId, params),
    sendMessage: ({ body, attachmentUrl }) =>
      sendMyComplaintMessage(complaintId, {
        body,
        attachmentUrl,
        bookingId: complaint?.booking?.id,
      }),
    onCanSendChange: (canSend) => {
      if (!canSend) {
        reloadComplaintDetail()
      }
    },
  })

  // Nhận tin nhắn hỗ trợ & cập nhật trạng thái khiếu nại realtime qua WebSocket /ws dùng chung (UC39)
  useEffect(() => {
    if (!complaintId) return undefined
    return subscribeChatEvents({
      onMessage: (event) => {
        if (
          event?.conversationType === 'SUPPORT' &&
          String(event?.complaintId) === String(complaintId) &&
          event?.message
        ) {
          chatThread.appendExternalMessage(event.message)
        }
      },
      onNotification: (event) => {
        const notif = event?.notification
        if (
          notif?.entityType === 'COMPLAINT' &&
          String(notif?.entityId) === String(complaintId)
        ) {
          getMyComplaintDetail(complaintId)
            .then((fresh) => {
              if (fresh) setComplaint(fresh)
            })
            .catch(() => {})
          chatThread.pollNow()
        }
      },
      onReconnect: () => {
        chatThread.pollNow()
      },
    })
  }, [complaintId, chatThread])

  const loadAll = () => {
    setIsLoading(true)
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
    chatThread.reload()
  }

  useEffect(() => {
    let isMounted = true

    const fetchDetail = async () => {
      try {
        const detailRes = await getMyComplaintDetail(complaintId)
        if (!isMounted) return
        setComplaint(detailRes)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted) return
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải thông tin yêu cầu hỗ trợ.'
        )
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    fetchDetail()
    return () => {
      isMounted = false
    }
  }, [complaintId, reloadTick])

  if (isLoading || errorMessage || !complaint) {
    return (
      <SupportLayout title="Chi tiết yêu cầu" onBack={back}>
        <div className="ph-sheet ph-empty" role={isLoading ? 'status' : 'alert'}>
          {isLoading ? <><Loader2 className="animate-spin" />Đang tải yêu cầu…</> : (
            <>
              <AlertCircle />{errorMessage || 'Không tìm thấy yêu cầu hỗ trợ.'}
              <button className="ph-link" onClick={loadAll}>Thử lại</button>
            </>
          )}
        </div>
      </SupportLayout>
    )
  }

  const { booking, resolution, status, description, attachmentUrls = [] } = complaint
  const rejected = status === COMPLAINT_STATUS.REJECTED
  const closed = rejected || status === COMPLAINT_STATUS.RESOLVED
  const { messages, isLoadingInitial, error, canSendMessage } = chatThread
  // The first chat messages normally contain the original description and photos.
  const showDescription = description && messages[0]?.body?.trim() !== description.trim()
  const photos = (attachmentUrls || []).filter(url => !messages.some(message => message.attachmentUrl === url))

  return (
    <SupportLayout title="Chi tiết yêu cầu" onBack={back}>
      <section className="ph-sheet support-detail" aria-label="Chi tiết yêu cầu">
        <header>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-ink sm:text-2xl">{complaint.subject}</h2>
            <StatusBadge status={status} configMap={COMPLAINT_STATUS_CONFIG} className="ph-state" />
          </div>
          <div className="support-meta ph-meta">
            <span>{COMPLAINT_CATEGORY_LABELS[complaint.category] || complaint.category}</span>
            <span>Tạo lúc {formatDateTimeVi(complaint.createdAt)}</span>
            {complaint.assignedAdminName && <span>Phụ trách {complaint.assignedAdminName}</span>}
          </div>
        </header>
        {booking && (
          <Link to={'/customer/bookings/' + booking.id} className="support-booking">
            <CalendarCheck size={18} />
            <div className="flex flex-1 flex-wrap gap-x-3">
              <strong className="font-semibold">{booking.serviceTitleSnapshot}</strong>
              <span>{booking.bookingCode}</span>
            </div>
            <StatusBadge status={booking.status} configMap={BOOKING_STATUS_CONFIG} className="ph-state" />
            <ChevronRight size={17} className="text-primary-600" />
          </Link>
        )}

        {!isLoadingInitial && (showDescription || photos.length > 0) && (
          <div className="support-original">
            {showDescription && <p className="whitespace-pre-wrap">{description}</p>}
            {photos.map((url, index) => (
              <button key={url} type="button" onClick={() => setPreviewEvidenceIndex(index)}>
                <img src={url} className="h-16 w-20 rounded-lg object-cover" alt={'Xem ảnh bằng chứng ' + (index + 1)} />
              </button>
            ))}
            <ImageLightbox isOpen={previewEvidenceIndex >= 0}
              images={photos.map(url => ({ url, sender: 'Ảnh bằng chứng', caption: complaint.subject, timestamp: formatDateTimeVi(complaint.createdAt) }))}
              initialIndex={previewEvidenceIndex} onClose={() => setPreviewEvidenceIndex(-1)} />
          </div>
        )}
        {error && !messages.length && !isLoadingInitial ? (
          <div role="alert" className="ph-empty">
            <AlertCircle />{error}
            <button className="ph-link" onClick={chatThread.reload}>Thử tải lại</button>
          </div>
        ) : (
          <ChatMessageList
            className="support-chat"
            messages={messages}
            currentAccountId={account?.id}
            currentAccountType={account?.accountType || 'CUSTOMER'}
            roleLabelMap={SUPPORT_CHAT_ROLE_LABELS}
            hasMoreOlder={chatThread.hasMoreOlder}
            isLoadingInitial={isLoadingInitial}
            isLoadingOlder={chatThread.isLoadingOlder}
            onLoadOlder={chatThread.loadOlder}
            emptyText="Chưa có tin nhắn."
          />
        )}
        {closed || resolution ? (
          <div className="support-result">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className={'inline-flex items-center gap-2 font-semibold ' + (rejected ? 'text-red-600' : 'text-emerald-700')}>
                {rejected ? <XCircle size={17} /> : <CheckCircle2 size={17} />}
                {rejected ? 'Lý do từ chối' : 'Kết quả xử lý'}
              </strong>
              {complaint.resolvedAt && <span className="ph-meta">{formatDateTimeVi(complaint.resolvedAt)}</span>}
            </div>
            <p className="mt-2 whitespace-pre-wrap">{resolution || 'Yêu cầu đã đóng.'}</p>
          </div>
        ) : !isLoadingInitial && (!error || messages.length > 0) && (
          <ChatComposer
            canSendMessage={canSendMessage}
            isSending={chatThread.isSending}
            onSend={chatThread.send}
            placeholder="Nhập tin nhắn…"
            lockedMessage="Yêu cầu đã đóng, bạn không thể gửi thêm tin nhắn."
          />
        )}
      </section>
    </SupportLayout>
  )
}

export function CustomerComplaintDetailPage() {
  const { complaintId } = useParams()
  const account = useAuthStore(state => state.account)
  return <ComplaintDetail key={`${account?.id}:${complaintId}`} complaintId={complaintId} account={account} />
}

export default CustomerComplaintDetailPage
