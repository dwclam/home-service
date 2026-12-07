import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Lock,
  Loader2,
  ClipboardList,
} from 'lucide-react'

import { useAuthStore } from '../../features/auth/authStore'
import {
  getMyComplaintDetail,
  getMyComplaintMessages,
  sendMyComplaintMessage,
} from '../../features/support/api'
import { subscribeChatEvents } from '../../lib/chatSocket'
import {
  BOOKING_STATUS_CONFIG,
  COMPLAINT_STATUS_CONFIG,
  COMPLAINT_CATEGORY_LABELS,
} from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { ChatThreadPanel, useChatThread } from '../../components/chat'

const SUPPORT_CHAT_ROLE_LABELS = {
  ADMIN: 'Hỗ trợ Nestify',
  PROVIDER: 'Nhà cung cấp',
  CUSTOMER: 'Bạn',
}

const formatDateTimeVi = (isoStr) => {
  if (!isoStr) return '—'
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(isoStr))
}

export const CustomerComplaintDetailPage = () => {
  const { complaintId } = useParams()
  const navigate = useNavigate()
  const account = useAuthStore((state) => state.account)

  const [complaint, setComplaint] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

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
    sendMessage: ({ body }) =>
      sendMyComplaintMessage(complaintId, {
        body,
        bookingId: complaint?.booking?.id,
      }),
    onCanSendChange: (canSend) => {
      if (!canSend) {
        reloadComplaintDetail()
      }
    },
  })

  // Nhận tin nhắn hỗ trợ realtime qua WebSocket /ws dùng chung (UC39)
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

  if (isLoading) {
    return (
      <div className="bg-neutral-50 min-h-[calc(100vh-64px)] py-8 sm:py-10 font-sans">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="bg-white border border-neutral-200 rounded-md p-12 flex flex-col items-center justify-center gap-3">
            <Loader2
              className="w-6 h-6 text-primary-500 animate-spin"
              aria-hidden="true"
            />
            <p className="text-sm text-neutral-500">
              Đang tải yêu cầu hỗ trợ...
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (errorMessage || !complaint) {
    return (
      <div className="bg-neutral-50 min-h-[calc(100vh-64px)] py-10 font-sans">
        <div className="mx-auto max-w-2xl px-4 bg-white border border-neutral-200 rounded-md p-8 text-center space-y-4">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto" aria-hidden="true" />
          <p className="text-sm text-neutral-700">
            {errorMessage || 'Không tìm thấy yêu cầu hỗ trợ.'}
          </p>
          <div className="flex items-center justify-center gap-3">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => navigate('/customer/complaints')}
            >
              Quay lại danh sách
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={loadAll}>
              Thử lại
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-neutral-50 min-h-[calc(100vh-64px)] py-8 sm:py-10 font-sans">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/customer/complaints"
            className="inline-flex items-center gap-1.5 text-sm text-neutral-600 hover:text-primary-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Danh sách yêu cầu hỗ trợ</span>
          </Link>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className="w-4 h-4" aria-hidden="true" />}
            onClick={loadAll}
          >
            Làm mới
          </Button>
        </div>

        {/* Chi tiết yêu cầu */}
        <section className="bg-white border border-neutral-200 rounded-md p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 pb-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-medium text-neutral-500">
                  {COMPLAINT_CATEGORY_LABELS[complaint.category] ||
                    complaint.category}
                </span>
                <StatusBadge
                  status={complaint.status}
                  configMap={COMPLAINT_STATUS_CONFIG}
                />
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-ink">
                {complaint.subject}
              </h1>
            </div>

            <div className="text-xs text-neutral-500 sm:text-right space-y-1 tabular-nums">
              <p>Tạo lúc: {formatDateTimeVi(complaint.createdAt)}</p>
              {complaint.assignedAdminName && (
                <p className="text-ink font-medium">
                  Phụ trách: {complaint.assignedAdminName}
                </p>
              )}
            </div>
          </div>

          <p className="text-sm text-neutral-700 leading-relaxed whitespace-pre-line">
            {complaint.description}
          </p>

          {complaint.booking && (
            <div className="p-3.5 rounded-md bg-neutral-50 border border-neutral-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-primary-600 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-ink">
                    Đơn hàng {complaint.booking.bookingCode}
                  </p>
                  <p className="text-neutral-600">
                    {complaint.booking.serviceTitleSnapshot}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge
                  status={complaint.booking.status}
                  configMap={BOOKING_STATUS_CONFIG}
                />
                <Link
                  to={`/customer/bookings/${complaint.booking.id}`}
                  className="text-primary-600 font-medium hover:underline"
                >
                  Xem đơn
                </Link>
              </div>
            </div>
          )}

          {complaint.resolution && (
            <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 space-y-1 text-sm">
              <p className="font-semibold text-emerald-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                <span>Kết quả xử lý</span>
              </p>
              <p className="text-emerald-700 text-xs leading-relaxed">
                {complaint.resolution}
              </p>
              {complaint.resolvedAt && (
                <p className="text-[11px] text-emerald-600 tabular-nums">
                  Cập nhật lúc: {formatDateTimeVi(complaint.resolvedAt)}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Trao đổi hỗ trợ bằng Shared Chat */}
        <ChatThreadPanel
          title="Trao đổi với bộ phận hỗ trợ"
          headerRight={
            !chatThread.canSendMessage && !chatThread.isLoadingInitial ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-neutral-500">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Đã đóng trao đổi</span>
              </span>
            ) : null
          }
          messages={chatThread.messages}
          currentAccountId={account?.id}
          currentAccountType={account?.accountType || 'CUSTOMER'}
          roleLabelMap={SUPPORT_CHAT_ROLE_LABELS}
          canSendMessage={chatThread.canSendMessage}
          hasMoreOlder={chatThread.hasMoreOlder}
          isLoadingInitial={chatThread.isLoadingInitial}
          isLoadingOlder={chatThread.isLoadingOlder}
          isSending={chatThread.isSending}
          error={chatThread.error}
          onLoadOlder={chatThread.loadOlder}
          onReload={chatThread.reload}
          onSend={chatThread.send}
          composerPlaceholder="Nhập nội dung tin nhắn gửi bộ phận hỗ trợ..."
          lockedMessage="Yêu cầu hỗ trợ này đã kết thúc nên không thể gửi thêm tin nhắn."
          emptyText="Chưa có tin nhắn nào. Bạn có thể gửi tin nhắn bổ sung thông tin bên dưới."
        />
      </div>
    </div>
  )
}

export default CustomerComplaintDetailPage
