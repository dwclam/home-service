import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  ArrowLeft,
  RefreshCw,
  AlertCircle,
  UserCheck,
  CheckCircle2,
  XCircle,
  Send,
  Lock,
  Loader2,
  ClipboardList,
  User,
  ShieldAlert,
  ZoomIn,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getAdminComplaintDetail,
  assignAdminComplaint,
  resolveAdminComplaint,
  rejectAdminComplaint,
  getAdminComplaintMessages,
  sendAdminComplaintMessage,
} from '../../features/admin/operationsApi'
import { sendSupportMessageSchema } from '../../features/support/schemas'
import {
  BOOKING_STATUS_CONFIG,
  SETTLEMENT_STATUS_CONFIG,
  COMPLAINT_STATUS,
  COMPLAINT_STATUS_CONFIG,
  COMPLAINT_CATEGORY_LABELS,
} from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { ImageLightbox } from '../../components/ui/ImageLightbox'
import { AdminCloseComplaintModal } from '../../features/admin/components/AdminCloseComplaintModal'
import { formatDateTimeVi } from '../../lib/date'

const AUDIT_ACTION_LABELS = {
  ASSIGN_COMPLAINT: 'Tiếp nhận / phân công khiếu nại',
  REASSIGN_COMPLAINT: 'Chuyển giao phụ trách khiếu nại',
  RESOLVE_COMPLAINT: 'Kết luận giải quyết khiếu nại',
  REJECT_COMPLAINT: 'Từ chối khiếu nại',
}

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

export const AdminComplaintDetailPage = () => {
  const { complaintId } = useParams()

  const [complaint, setComplaint] = useState(null)
  const [messages, setMessages] = useState([])
  const [canSendMessage, setCanSendMessage] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [nextBeforeId, setNextBeforeId] = useState(null)
  const [lastMessageId, setLastMessageId] = useState(null)

  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingOlder, setIsLoadingOlder] = useState(false)
  const [isAssigning, setIsAssigning] = useState(false)
  const [closeModalMode, setCloseModalMode] = useState(null)
  const [lightboxState, setLightboxState] = useState({ images: [], index: -1 })
  const [errorMessage, setErrorMessage] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [scrollTrigger, setScrollTrigger] = useState(0)
  const bottomRef = useRef(null)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(sendSupportMessageSchema),
    defaultValues: { body: '' },
  })

  const triggerReload = () => {
    setIsLoading(true)
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    let isMounted = true
    const fetchAll = async () => {
      try {
        const [detailRes, msgRes] = await Promise.all([
          getAdminComplaintDetail(complaintId),
          getAdminComplaintMessages(complaintId, { limit: 30 }),
        ])
        if (!isMounted) return
        setComplaint(detailRes)
        setMessages(msgRes?.items || [])
        setCanSendMessage(Boolean(msgRes?.canSendMessage))
        setHasMore(Boolean(msgRes?.hasMore))
        setNextBeforeId(msgRes?.nextBeforeId || null)
        setLastMessageId(msgRes?.lastMessageId || null)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted) return
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải chi tiết khiếu nại.'
        )
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    fetchAll()
    return () => {
      isMounted = false
    }
  }, [complaintId, reloadTick])

  useEffect(() => {
    if (scrollTrigger > 0) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [scrollTrigger])

  // Polling tin nhắn mới mỗi 8 giây khi khiếu nại đang mở hoặc đang xử lý
  useEffect(() => {
    const isActiveStatus =
      complaint?.status === COMPLAINT_STATUS.OPEN ||
      complaint?.status === COMPLAINT_STATUS.IN_REVIEW
    if (!isActiveStatus || !complaintId) return

    const timer = setInterval(async () => {
      try {
        const res = await getAdminComplaintMessages(complaintId, {
          afterId: lastMessageId || undefined,
          limit: 30,
        })
        if (Array.isArray(res?.items) && res.items.length > 0) {
          setMessages((prev) => {
            const existingIds = new Set(prev.map((m) => m.id))
            const fresh = res.items.filter((m) => !existingIds.has(m.id))
            return fresh.length > 0 ? [...prev, ...fresh] : prev
          })
          if (res.lastMessageId) {
            setLastMessageId(res.lastMessageId)
          }
        }
        setCanSendMessage(Boolean(res?.canSendMessage))
      } catch {
        // Bỏ qua lỗi mạng thoáng qua khi polling
      }
    }, 8000)

    return () => clearInterval(timer)
  }, [complaint?.status, complaintId, lastMessageId])

  const handleAssignSelf = async () => {
    setIsAssigning(true)
    try {
      const res = await assignAdminComplaint(complaint.id, {})
      setComplaint(res.data)
      setCanSendMessage(Boolean(res.data?.canCurrentAdminReply))
      toast.success(res.message)
    } catch (error) {
      toast.error(
        error?.response?.data?.message || 'Không thể tiếp nhận khiếu nại.'
      )
    } finally {
      setIsAssigning(false)
    }
  }

  const handleCloseComplaint = async ({ mode, resolution }) => {
    try {
      const res =
        mode === 'RESOLVE'
          ? await resolveAdminComplaint(complaint.id, { resolution })
          : await rejectAdminComplaint(complaint.id, { resolution })
      setComplaint(res.data)
      setCanSendMessage(false)
      setCloseModalMode(null)
      toast.success(res.message)
    } catch (error) {
      toast.error(
        error?.response?.data?.message || 'Không thể cập nhật kết luận xử lý.'
      )
    }
  }

  const handleLoadOlderMessages = async () => {
    if (!hasMore || !nextBeforeId || isLoadingOlder) return
    setIsLoadingOlder(true)
    try {
      const res = await getAdminComplaintMessages(complaintId, {
        beforeId: nextBeforeId,
        limit: 30,
      })
      const older = res?.items || []
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id))
        const uniqueOlder = older.filter((m) => !existingIds.has(m.id))
        return [...uniqueOlder, ...prev]
      })
      setHasMore(Boolean(res?.hasMore))
      setNextBeforeId(res?.nextBeforeId || null)
    } catch (error) {
      toast.error(
        error?.response?.data?.message || 'Không thể tải tin nhắn cũ hơn.'
      )
    } finally {
      setIsLoadingOlder(false)
    }
  }

  const onSendMessage = async (values) => {
    try {
      const sent = await sendAdminComplaintMessage(complaintId, {
        body: values.body,
        bookingId: complaint?.booking?.id,
      })
      setMessages((prev) =>
        prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
      )
      if (sent?.id) {
        setLastMessageId(sent.id)
      }
      reset({ body: '' })
      setScrollTrigger((prev) => prev + 1)
    } catch (error) {
      toast.error(
        error?.response?.data?.message || 'Không thể gửi tin nhắn phản hồi.'
      )
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4 font-sans">
        <div className="h-10 w-64 bg-neutral-200 rounded-md animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="h-56 nestify-card animate-pulse lg:col-span-2" />
          <div className="h-56 nestify-card animate-pulse" />
        </div>
      </div>
    )
  }

  if (errorMessage || !complaint) {
    return (
      <div className="nestify-card p-8 text-center space-y-4 font-sans">
        <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
        <p className="text-sm text-neutral-700">
          {errorMessage || 'Không tìm thấy thông tin khiếu nại.'}
        </p>
        <div className="flex items-center justify-center gap-3">
          <Link to="/admin/complaints">
            <Button variant="secondary" size="sm">
              Quay lại danh sách
            </Button>
          </Link>
          <Button variant="primary" size="sm" onClick={triggerReload}>
            Thử lại
          </Button>
        </div>
      </div>
    )
  }

  const canClaimOpen = complaint.status === COMPLAINT_STATUS.OPEN
  const canCloseNow =
    complaint.status === COMPLAINT_STATUS.IN_REVIEW &&
    Boolean(complaint.canCurrentAdminReply)

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-2">
          <Link
            to="/admin/complaints"
            className="inline-flex items-center gap-1.5 text-sm text-neutral-600 hover:text-primary-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Danh sách khiếu nại</span>
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-bold text-ink">
              {complaint.subject}
            </h1>
            <StatusBadge
              status={complaint.status}
              configMap={COMPLAINT_STATUS_CONFIG}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className="w-4 h-4" />}
            onClick={triggerReload}
          >
            Làm mới
          </Button>

          {canClaimOpen && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<UserCheck className="w-4 h-4" />}
              isLoading={isAssigning}
              onClick={handleAssignSelf}
            >
              Tiếp nhận xử lý
            </Button>
          )}

          {canCloseNow && (
            <>
              <Button
                type="button"
                variant="danger"
                size="sm"
                leftIcon={<XCircle className="w-4 h-4" />}
                onClick={() => setCloseModalMode('REJECT')}
              >
                Từ chối
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<CheckCircle2 className="w-4 h-4" />}
                onClick={() => setCloseModalMode('RESOLVE')}
              >
                Giải quyết
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Cột trái: Nội dung khiếu nại & Chat hỗ trợ */}
        <div className="lg:col-span-8 space-y-6">
          <section className="nestify-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 border-b border-neutral-100 pb-3">
              <span>
                Danh mục:{' '}
                <strong className="text-ink">
                  {COMPLAINT_CATEGORY_LABELS[complaint.category] ||
                    complaint.category}
                </strong>
              </span>
              <span className="tabular-nums">
                Tạo lúc: {formatDateTimeVi(complaint.createdAt)}
              </span>
            </div>

            <p className="text-sm text-neutral-700 leading-relaxed whitespace-pre-line">
              {complaint.description}
            </p>

            {Array.isArray(complaint.attachmentUrls) &&
              complaint.attachmentUrls.length > 0 && (
                <div className="space-y-2 border-t border-neutral-100 pt-3">
                  <p className="text-xs font-semibold text-neutral-600">
                    Ảnh bằng chứng khách hàng đính kèm ({complaint.attachmentUrls.length})
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    {complaint.attachmentUrls.map((url, idx) => (
                      <button
                        key={url}
                        type="button"
                        onClick={() =>
                          setLightboxState({
                            images: complaint.attachmentUrls.map((u, i) => ({
                              url: u,
                              sender: complaint.customer?.displayName || 'Khách hàng',
                              caption: `Ảnh bằng chứng #${i + 1} · ${complaint.subject}`,
                              timestamp: formatDateTimeVi(complaint.createdAt),
                            })),
                            index: idx,
                          })
                        }
                        className="h-20 w-24 overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 shadow-xs cursor-zoom-in"
                        aria-label={`Xem ảnh bằng chứng ${idx + 1}`}
                      >
                        <img
                          src={url}
                          alt={`Ảnh bằng chứng ${idx + 1}`}
                          loading="lazy"
                          className="h-full w-full object-cover hover:scale-105 transition-transform duration-200"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}

            {complaint.resolution && (
              <div className="p-4 rounded-md bg-neutral-50 border border-neutral-200 space-y-1 text-xs">
                <p className="font-semibold text-ink">Kết luận xử lý</p>
                <p className="text-neutral-700 leading-relaxed">
                  {complaint.resolution}
                </p>
                {complaint.resolvedAt && (
                  <p className="text-neutral-400 tabular-nums">
                    Chốt lúc: {formatDateTimeVi(complaint.resolvedAt)}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Khung trao đổi hỗ trợ */}
          <section className="nestify-card overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink">
                Trao đổi với khách hàng
              </h2>
              {!canSendMessage && (
                <span className="inline-flex items-center gap-1.5 text-xs text-neutral-500">
                  <Lock className="w-3.5 h-3.5" />
                  <span>
                    {complaint.status === COMPLAINT_STATUS.OPEN
                      ? 'Cần tiếp nhận xử lý để phản hồi'
                      : complaint.status === COMPLAINT_STATUS.IN_REVIEW
                        ? 'Chỉ quản trị viên phụ trách được gửi tin'
                        : 'Đã đóng trao đổi'}
                  </span>
                </span>
              )}
            </div>

            <div className="p-6 space-y-4 max-h-[440px] overflow-y-auto bg-neutral-50/60">
              {hasMore && (
                <div className="text-center">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleLoadOlderMessages}
                    disabled={isLoadingOlder}
                    leftIcon={
                      isLoadingOlder ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : undefined
                    }
                  >
                    Tải tin nhắn cũ hơn
                  </Button>
                </div>
              )}

              {messages.length === 0 ? (
                <p className="text-center text-xs text-neutral-500 py-8">
                  Chưa có tin nhắn trao đổi nào trong yêu cầu này.
                </p>
              ) : (
                messages.map((msg) => {
                  const isAdmin = msg.senderType === 'ADMIN'
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        isAdmin ? 'items-end' : 'items-start'
                      }`}
                    >
                      <span className="text-[11px] text-neutral-500 mb-1 px-1">
                        {msg.senderDisplayName ||
                          (isAdmin ? 'Quản trị viên' : 'Khách hàng')}
                        {' · '}
                        <span className="tabular-nums">
                          {formatDateTimeVi(msg.createdAt)}
                        </span>
                      </span>
                      {(() => {
                        const hasImage = Boolean(msg.attachmentUrl)
                        const hasText = Boolean(msg.body && msg.body.trim())
                        const openMsgLightbox = () => {
                          const threadImages = messages
                            .filter((m) => Boolean(m?.attachmentUrl))
                            .map((m) => ({
                              id: m.id,
                              url: m.attachmentUrl,
                              sender:
                                m.senderDisplayName ||
                                (m.senderType === 'ADMIN'
                                  ? 'Quản trị viên'
                                  : 'Khách hàng'),
                              caption: m.body || '',
                              timestamp: formatDateTimeVi(m.createdAt),
                            }))
                          const idx = threadImages.findIndex((i) => i.id === msg.id)
                          setLightboxState({
                            images: threadImages,
                            index: idx >= 0 ? idx : 0,
                          })
                        }

                        if (hasImage && !hasText) {
                          return (
                            <button
                              type="button"
                              onClick={openMsgLightbox}
                              className="group relative block max-w-[280px] overflow-hidden rounded-2xl border border-black/8 bg-neutral-100 shadow-xs cursor-zoom-in"
                              aria-label="Phóng to ảnh đính kèm"
                            >
                              <img
                                src={msg.attachmentUrl}
                                alt="Ảnh đính kèm"
                                loading="lazy"
                                className="block max-h-[260px] w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                              />
                              <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/20">
                                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white opacity-0 scale-90 backdrop-blur-xs transition-all group-hover:opacity-100 group-hover:scale-100">
                                  <ZoomIn className="w-4 h-4" />
                                </span>
                              </span>
                            </button>
                          )
                        }

                        if (hasImage) {
                          return (
                            <div
                              className={`max-w-[300px] overflow-hidden rounded-2xl shadow-xs ${
                                isAdmin
                                  ? 'bg-primary-600 text-white'
                                  : 'bg-white border border-neutral-200 text-ink'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={openMsgLightbox}
                                className="group relative block w-full overflow-hidden cursor-zoom-in"
                                aria-label="Phóng to ảnh đính kèm"
                              >
                                <img
                                  src={msg.attachmentUrl}
                                  alt="Ảnh đính kèm"
                                  loading="lazy"
                                  className="block max-h-[250px] w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                                />
                                <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/20">
                                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white opacity-0 scale-90 backdrop-blur-xs transition-all group-hover:opacity-100 group-hover:scale-100">
                                    <ZoomIn className="w-4 h-4" />
                                  </span>
                                </span>
                              </button>
                              <div className="px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap">
                                {msg.body}
                              </div>
                            </div>
                          )
                        }

                        return (
                          <div
                            className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                              isAdmin
                                ? 'bg-primary-600 text-white'
                                : 'bg-white border border-neutral-200 text-ink'
                            }`}
                          >
                            {msg.body}
                          </div>
                        )
                      })()}
                    </div>
                  )
                })
              )}
              <div ref={bottomRef} />
            </div>

            {canSendMessage ? (
              <form
                onSubmit={handleSubmit(onSendMessage)}
                className="p-4 border-t border-neutral-200 bg-white space-y-2"
              >
                <div className="flex items-end gap-2.5">
                  <div className="flex-1">
                    <textarea
                      rows={2}
                      {...register('body')}
                      disabled={isSubmitting}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter') return
                        if (
                          event.shiftKey ||
                          event.nativeEvent?.isComposing ||
                          event.keyCode === 229
                        ) {
                          return
                        }
                        event.preventDefault()
                        if (!isSubmitting) {
                          handleSubmit(onSendMessage)()
                        }
                      }}
                      placeholder="Nhập phản hồi gửi tới khách hàng..."
                      className="w-full rounded-md border border-neutral-200 px-3.5 py-2 text-sm text-ink placeholder:text-neutral-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none resize-none disabled:bg-neutral-50 disabled:text-neutral-400"
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    isLoading={isSubmitting}
                    leftIcon={<Send className="w-4 h-4" />}
                  >
                    Gửi
                  </Button>
                </div>
                {errors.body?.message && (
                  <p className="text-xs text-red-600">{errors.body.message}</p>
                )}
              </form>
            ) : (
              <div className="px-6 py-4 border-t border-neutral-200 bg-neutral-50 text-xs text-neutral-500 text-center">
                {canClaimOpen
                  ? 'Bấm "Tiếp nhận xử lý" ở góc trên để bắt đầu trao đổi với khách hàng.'
                  : 'Không thể gửi thêm tin nhắn ở trạng thái hiện tại.'}
              </div>
            )}
          </section>
        </div>

        {/* Cột phải: Khách hàng, Đơn liên quan & Nhật ký kiểm toán */}
        <div className="lg:col-span-4 space-y-4">
          <section className="nestify-card p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
              <User className="w-4 h-4 text-primary-600" />
              <span>Khách hàng & Phụ trách</span>
            </h2>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-ink">
                {complaint.customer?.displayName || '—'}
              </p>
              <p className="text-neutral-600">{complaint.customer?.email || '—'}</p>
              <p className="text-neutral-600 tabular-nums">
                {complaint.customer?.phone || '—'}
              </p>
            </div>
            <div className="pt-3 border-t border-neutral-100 flex items-center justify-between gap-2">
              <span className="text-neutral-500">Quản trị phụ trách</span>
              <span className="font-semibold text-ink">
                {complaint.assignedAdmin?.displayName || 'Chưa phân công'}
              </span>
            </div>
          </section>

          {complaint.booking && (
            <section className="nestify-card p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-primary-600" />
                  <span>Đơn hàng liên quan</span>
                </h2>
                <Link
                  to={`/admin/bookings/${complaint.booking.id}`}
                  className="text-primary-600 font-medium hover:underline"
                >
                  Mở đơn
                </Link>
              </div>
              <p className="font-semibold text-ink tabular-nums">
                {complaint.booking.bookingCode}
              </p>
              <p className="text-neutral-600">
                {complaint.booking.serviceTitleSnapshot}
              </p>
              <dl className="space-y-1.5 pt-2 border-t border-neutral-100">
                <div className="flex justify-between items-center">
                  <dt className="text-neutral-500">Trạng thái đơn</dt>
                  <dd>
                    <StatusBadge
                      status={complaint.booking.status}
                      configMap={BOOKING_STATUS_CONFIG}
                    />
                  </dd>
                </div>
                {complaint.booking.settlementStatus && (
                  <div className="flex justify-between items-center">
                    <dt className="text-neutral-500">Đối soát</dt>
                    <dd>
                      <StatusBadge
                        status={complaint.booking.settlementStatus}
                        configMap={SETTLEMENT_STATUS_CONFIG}
                      />
                    </dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-neutral-500">Tổng giá trị</dt>
                  <dd className="font-semibold text-ink tabular-nums">
                    {formatVnd(complaint.booking.totalAmountVnd)}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {Array.isArray(complaint.adminAuditLogs) &&
            complaint.adminAuditLogs.length > 0 && (
              <section className="nestify-card overflow-hidden">
                <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-primary-600" />
                  <h2 className="text-sm font-semibold text-ink">
                    Nhật ký xử lý
                  </h2>
                </div>
                <div className="divide-y divide-neutral-100">
                  {complaint.adminAuditLogs.map((log) => (
                    <div key={log.id} className="px-5 py-3 text-xs space-y-1">
                      <p className="font-semibold text-ink">
                        {AUDIT_ACTION_LABELS[log.action] || 'Thao tác xử lý'}
                      </p>
                      {log.reason && (
                        <p className="text-neutral-600">{log.reason}</p>
                      )}
                      <p className="text-neutral-400 tabular-nums">
                        {log.adminDisplayName || 'Quản trị viên'} ·{' '}
                        {formatDateTimeVi(log.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}
        </div>
      </div>

      <AdminCloseComplaintModal
        isOpen={Boolean(closeModalMode)}
        mode={closeModalMode}
        complaint={complaint}
        onClose={() => setCloseModalMode(null)}
        onConfirm={handleCloseComplaint}
      />

      <ImageLightbox
        isOpen={lightboxState.index >= 0}
        images={lightboxState.images}
        initialIndex={lightboxState.index}
        onClose={() => setLightboxState({ images: [], index: -1 })}
      />
    </div>
  )
}

export default AdminComplaintDetailPage
