import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  AlertCircle,
  Check,
  CheckCircle2,
  Lock,
  Loader2,
  ClipboardList,
  XCircle,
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
  COMPLAINT_STATUS,
  COMPLAINT_STATUS_CONFIG,
  COMPLAINT_CATEGORY_LABELS,
} from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { ChatThreadPanel, useChatThread } from '../../components/chat'
import { ImageLightbox } from '../../components/ui/ImageLightbox'
import { SpotlightCard } from '../../components/motion/MotionPrimitives'
import { formatDateTimeVi } from '../../lib/date'

const SUPPORT_CHAT_ROLE_LABELS = {
  ADMIN: 'Hỗ trợ Nestify',
  PROVIDER: 'Nhà cung cấp',
  CUSTOMER: 'Bạn',
}

export const CustomerComplaintDetailPage = () => {
  const { complaintId } = useParams()
  const navigate = useNavigate()
  const account = useAuthStore((state) => state.account)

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

  if (isLoading) {
    return (
      <div className="flex-1 py-10 font-sans">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="nestify-card p-12 flex flex-col items-center justify-center gap-3">
            <Loader2
              className="w-6 h-6 text-primary-600 animate-spin"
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
      <div className="flex-1 py-14 font-sans">
        <div className="nestify-card nestify-section-enter mx-auto max-w-2xl p-8 text-center space-y-4">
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
    <div className="flex-1 py-10 font-sans">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="nestify-section-enter">
          <Link
            to="/customer/complaints"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-600 hover:text-primary-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Danh sách yêu cầu hỗ trợ</span>
          </Link>
        </div>

        {/* Chi tiết yêu cầu */}
        <SpotlightCard
          as="section"
          interactive={false}
          topAccent
          className="is-active nestify-section-enter p-6 sm:p-7 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#edf3fc] pb-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-semibold text-primary-600">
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

          {/* Thanh tiến trình xử lý 3 bước (Grab / Shopee style) */}
          {(() => {
            const isRejected = complaint.status === COMPLAINT_STATUS.REJECTED
            const isResolved = complaint.status === COMPLAINT_STATUS.RESOLVED
            const activeIdx =
              complaint.status === COMPLAINT_STATUS.OPEN
                ? 0
                : complaint.status === COMPLAINT_STATUS.IN_REVIEW
                  ? 1
                  : 2
            const steps = [
              { key: 'OPEN', label: 'Đã tiếp nhận' },
              { key: 'IN_REVIEW', label: 'Đang xem xét' },
              {
                key: 'FINAL',
                label: isRejected ? 'Đã từ chối' : 'Đã giải quyết',
              },
            ]
            return (
              <div
                aria-label="Tiến độ xử lý yêu cầu hỗ trợ"
                className="relative py-1"
              >
                <div
                  aria-hidden="true"
                  className="hidden sm:block absolute top-[17px] left-[16%] right-[16%] h-[2px] bg-[#e2ecf9]"
                >
                  <div
                    className={`h-full transition-all duration-300 ${
                      isRejected ? 'bg-red-500' : 'bg-primary-600'
                    }`}
                    style={{ width: `${(activeIdx / 2) * 100}%` }}
                  />
                </div>
                <ol className="relative z-10 grid grid-cols-3 gap-2">
                  {steps.map((step, idx) => {
                    const isFinalRejected = idx === 2 && isRejected
                    const isDone =
                      idx < activeIdx || (idx === 2 && isResolved)
                    const isCurrent =
                      idx === activeIdx && !isResolved && !isRejected
                    return (
                      <li
                        key={step.key}
                        className="flex flex-col items-center text-center gap-1.5"
                      >
                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-bold tabular-nums ${
                            isFinalRejected
                              ? 'border-red-500 bg-red-500 text-white'
                              : isDone
                                ? 'border-primary-600 bg-primary-600 text-white'
                                : isCurrent
                                  ? 'border-primary-600 bg-white text-primary-700 ring-2 ring-primary-500/20'
                                  : 'border-[#dce7f5] bg-white text-neutral-400'
                          }`}
                        >
                          {isFinalRejected ? (
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : isDone ? (
                            <Check className="h-3.5 w-3.5 stroke-[2.6]" aria-hidden="true" />
                          ) : (
                            idx + 1
                          )}
                        </span>
                        <span
                          className={`text-[11px] leading-tight ${
                            isFinalRejected
                              ? 'font-semibold text-red-600'
                              : isDone || isCurrent
                                ? 'font-semibold text-ink'
                                : 'font-medium text-neutral-400'
                          }`}
                        >
                          {step.label}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              </div>
            )
          })()}

          {(() => {
            const firstMessageBody = chatThread.messages?.[0]?.body?.trim()
            const descriptionTrimmed = complaint.description?.trim()
            if (
              !descriptionTrimmed ||
              (firstMessageBody && firstMessageBody === descriptionTrimmed)
            ) {
              return null
            }
            return (
              <p className="text-sm text-neutral-700 leading-relaxed whitespace-pre-line">
                {complaint.description}
              </p>
            )
          })()}

          {Array.isArray(complaint.attachmentUrls) &&
            complaint.attachmentUrls.length > 0 && (
              <div className="space-y-2 border-t border-[#edf3fc] pt-4">
                <p className="text-xs font-semibold text-neutral-600">
                  Ảnh bằng chứng đính kèm ({complaint.attachmentUrls.length})
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {complaint.attachmentUrls.map((url, idx) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() => setPreviewEvidenceIndex(idx)}
                      className="group relative h-20 w-24 overflow-hidden rounded-xl border border-[#dce7f5] bg-[#f4f8ff] shadow-xs cursor-zoom-in"
                      aria-label={`Xem ảnh bằng chứng ${idx + 1}`}
                    >
                      <img
                        src={url}
                        alt={`Ảnh bằng chứng ${idx + 1}`}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

          {complaint.booking && (
            <div className="border-t border-[#edf3fc] pt-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="nestify-icon-tile flex h-8 w-8 items-center justify-center shrink-0">
                  <ClipboardList className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-ink tabular-nums">
                    Đơn hàng {complaint.booking.bookingCode}
                  </p>
                  <p className="text-neutral-600 truncate">
                    {complaint.booking.serviceTitleSnapshot}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <StatusBadge
                  status={complaint.booking.status}
                  configMap={BOOKING_STATUS_CONFIG}
                />
                <Link
                  to={`/customer/bookings/${complaint.booking.id}`}
                  className="text-primary-600 font-semibold hover:underline whitespace-nowrap"
                >
                  Xem đơn
                </Link>
              </div>
            </div>
          )}

          {complaint.resolution && (
            <div className="nestify-note p-4 space-y-1 text-sm">
              <p className="font-semibold text-ink flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                <span>Kết quả xử lý</span>
              </p>
              <p className="text-neutral-700 text-xs leading-relaxed">
                {complaint.resolution}
              </p>
              {complaint.resolvedAt && (
                <p className="text-xs text-neutral-500 tabular-nums">
                  Cập nhật lúc: {formatDateTimeVi(complaint.resolvedAt)}
                </p>
              )}
            </div>
          )}
        </SpotlightCard>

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

      <ImageLightbox
        isOpen={previewEvidenceIndex >= 0}
        images={(complaint.attachmentUrls || []).map((url, idx) => ({
          url,
          sender: 'Ảnh bằng chứng khiếu nại',
          caption: `${complaint.subject} (${idx + 1}/${complaint.attachmentUrls.length})`,
          timestamp: formatDateTimeVi(complaint.createdAt),
        }))}
        initialIndex={previewEvidenceIndex}
        onClose={() => setPreviewEvidenceIndex(-1)}
      />
    </div>
  )
}

export default CustomerComplaintDetailPage
