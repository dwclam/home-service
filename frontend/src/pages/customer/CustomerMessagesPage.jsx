import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  ChevronRight,
  ClipboardList,
  Loader2,
  MapPin,
  MessageCircle,
  Search,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { useAuthStore } from '../../features/auth/authStore'
import {
  getCustomerConversationDetail,
  getCustomerConversationMessages,
  getCustomerConversations,
  markCustomerConversationRead,
  sendCustomerConversationMessage,
} from '../../features/chat/customerChatApi'
import { subscribeChatEvents } from '../../lib/chatSocket'
import { notifyUnreadChatSync } from '../../features/chat/useUnreadChatCount'
import { ChatThreadPanel, useChatThread } from '../../components/chat'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'

const PROVIDER_CHAT_ROLE_LABELS = {
  PROVIDER: 'Nhà cung cấp',
  CUSTOMER: 'Bạn',
}

const formatListTime = (isoString) => {
  if (!isoString) return ''
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''

  const now = new Date()
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()

  if (isSameDay) {
    return date.toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
  }
  return date.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
  })
}

const truncatePreview = (text, maxLength = 120) => {
  if (!text) return ''
  const clean = text.trim()
  return clean.length <= maxLength ? clean : `${clean.slice(0, maxLength - 3)}...`
}

const getProviderDisplayName = (counterpart) =>
  counterpart?.businessName || counterpart?.displayName || 'Nhà cung cấp'

export const CustomerMessagesPage = () => {
  const { conversationId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const account = useAuthStore((state) => state.account)

  const activeConversationId = conversationId ? String(conversationId) : null

  // Danh sách hộp thư bên trái
  const [conversations, setConversations] = useState([])
  const [inboxPage, setInboxPage] = useState(0)
  const [inboxTotalPages, setInboxTotalPages] = useState(1)
  const [isLoadingInbox, setIsLoadingInbox] = useState(true)
  const [isLoadingMoreInbox, setIsLoadingMoreInbox] = useState(false)
  const [inboxError, setInboxError] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [debouncedKeyword, setDebouncedKeyword] = useState('')
  const [unreadOnly, setUnreadOnly] = useState(false)

  // Chi tiết cuộc trò chuyện đang mở bên phải
  const [activeDetail, setActiveDetail] = useState(null)
  const [isLoadingDetail, setIsLoadingDetail] = useState(Boolean(activeConversationId))
  const [detailError, setDetailError] = useState('')
  const [detailReloadTick, setDetailReloadTick] = useState(0)

  // Ngữ cảnh đơn hàng đính kèm tùy chọn (khi mở từ BookingDetailPage)
  const initialBookingContext = useMemo(() => {
    const stateCtx = location.state?.bookingContext
    if (stateCtx?.bookingId) {
      return {
        bookingId: Number(stateCtx.bookingId),
        bookingCode: stateCtx.bookingCode || '',
      }
    }
    const params = new URLSearchParams(location.search)
    const qBookingId = params.get('bookingId')
    if (qBookingId && !Number.isNaN(Number(qBookingId))) {
      return {
        bookingId: Number(qBookingId),
        bookingCode: params.get('bookingCode') || '',
      }
    }
    return null
  }, [location.state, location.search])

  const [bookingContext, setBookingContext] = useState(initialBookingContext)
  const [prevInitialCtxKey, setPrevInitialCtxKey] = useState(
    `${activeConversationId || ''}:${initialBookingContext?.bookingId || ''}`
  )
  const currentCtxKey = `${activeConversationId || ''}:${initialBookingContext?.bookingId || ''}`
  if (currentCtxKey !== prevInitialCtxKey) {
    setPrevInitialCtxKey(currentCtxKey)
    setBookingContext(initialBookingContext)
  }

  const readTimerRef = useRef(null)
  const conversationsRef = useRef(conversations)
  useEffect(() => {
    conversationsRef.current = conversations
  }, [conversations])

  // Debounce từ khóa tìm kiếm hộp thư
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(keywordInput.trim())
    }, 300)
    return () => clearTimeout(timer)
  }, [keywordInput])

  const inboxQueryKey = `${debouncedKeyword}|${unreadOnly ? '1' : '0'}`
  const [prevInboxQueryKey, setPrevInboxQueryKey] = useState(inboxQueryKey)
  if (inboxQueryKey !== prevInboxQueryKey) {
    setPrevInboxQueryKey(inboxQueryKey)
    setIsLoadingInbox(true)
    setInboxError('')
  }

  const detailSyncKey = `${activeConversationId || ''}:${detailReloadTick}`
  const [prevDetailSyncKey, setPrevDetailSyncKey] = useState(detailSyncKey)
  if (detailSyncKey !== prevDetailSyncKey) {
    setPrevDetailSyncKey(detailSyncKey)
    if (!activeConversationId) {
      setActiveDetail(null)
      setDetailError('')
      setIsLoadingDetail(false)
    } else {
      setDetailError('')
      setIsLoadingDetail(true)
    }
  }

  // Tải danh sách hộp thư (dùng cho cả nút Tải thêm / Thử lại / đồng bộ ngầm)
  const fetchInbox = useCallback(
    async ({ page = 0, append = false, silent = false } = {}) => {
      if (!silent) {
        if (append) {
          setIsLoadingMoreInbox(true)
        } else {
          setIsLoadingInbox(true)
          setInboxError('')
        }
      }

      try {
        const res = await getCustomerConversations({
          keyword: debouncedKeyword,
          unreadOnly,
          page,
          size: 20,
        })
        setConversations((prev) => {
          if (!append) return res.items
          const existingIds = new Set(prev.map((item) => String(item.id)))
          const fresh = res.items.filter((item) => !existingIds.has(String(item.id)))
          return [...prev, ...fresh]
        })
        setInboxPage(res.page)
        setInboxTotalPages(res.totalPages)
        setInboxError('')
      } catch (error) {
        if (!silent) {
          setInboxError(
            error?.response?.data?.message ||
              'Không thể tải danh sách cuộc trò chuyện.'
          )
        }
      } finally {
        if (!silent) {
          setIsLoadingInbox(false)
          setIsLoadingMoreInbox(false)
        }
      }
    },
    [debouncedKeyword, unreadOnly]
  )

  useEffect(() => {
    let isMounted = true
    getCustomerConversations({
      keyword: debouncedKeyword,
      unreadOnly,
      page: 0,
      size: 20,
    })
      .then((res) => {
        if (!isMounted) return
        setConversations(res.items)
        setInboxPage(res.page)
        setInboxTotalPages(res.totalPages)
        setInboxError('')
      })
      .catch((error) => {
        if (!isMounted) return
        setInboxError(
          error?.response?.data?.message ||
            'Không thể tải danh sách cuộc trò chuyện.'
        )
      })
      .finally(() => {
        if (isMounted) setIsLoadingInbox(false)
      })

    return () => {
      isMounted = false
    }
  }, [debouncedKeyword, unreadOnly])

  // Đánh dấu đã đọc (có debounce ngắn để tránh gọi dồn dập khi tin đến liên tục)
  const scheduleMarkAsRead = useCallback((targetConversationId) => {
    if (!targetConversationId) return
    if (readTimerRef.current) {
      clearTimeout(readTimerRef.current)
    }
    readTimerRef.current = setTimeout(async () => {
      try {
        await markCustomerConversationRead(targetConversationId)
        setConversations((prev) =>
          prev.map((item) =>
            String(item.id) === String(targetConversationId)
              ? { ...item, unreadCount: 0 }
              : item
          )
        )
        setActiveDetail((prev) =>
          prev && String(prev.id) === String(targetConversationId)
            ? { ...prev, unreadCount: 0 }
            : prev
        )
        notifyUnreadChatSync()
      } catch {
        // Bỏ qua lỗi mạng thoáng qua khi đánh dấu đã đọc
      }
    }, 300)
  }, [])

  useEffect(() => {
    return () => {
      if (readTimerRef.current) {
        clearTimeout(readTimerRef.current)
      }
    }
  }, [])

  // Tải chi tiết cuộc trò chuyện đang chọn
  useEffect(() => {
    if (!activeConversationId) return undefined

    let isMounted = true

    getCustomerConversationDetail(activeConversationId)
      .then((detail) => {
        if (!isMounted) return
        setActiveDetail(detail)
        setDetailError('')
        if ((detail?.unreadCount ?? 0) > 0) {
          scheduleMarkAsRead(activeConversationId)
        }
      })
      .catch((error) => {
        if (!isMounted) return
        setActiveDetail(null)
        setDetailError(
          error?.response?.data?.message ||
            'Không thể tải thông tin cuộc trò chuyện.'
        )
      })
      .finally(() => {
        if (isMounted) setIsLoadingDetail(false)
      })

    return () => {
      isMounted = false
    }
  }, [activeConversationId, detailReloadTick, scheduleMarkAsRead])

  // Dùng chung Shared Chat Hook (kết hợp WebSocket push + fallback polling 8s)
  const chatThread = useChatThread({
    threadKey: activeConversationId ? `provider-chat:${activeConversationId}` : null,
    enabled: Boolean(activeConversationId && activeDetail),
    pollIntervalMs: 8000,
    fetchMessages: (params) =>
      getCustomerConversationMessages(activeConversationId, params),
    sendMessage: async ({ body, attachmentUrl }) => {
      const attachedBookingId = bookingContext?.bookingId || undefined
      const sent = await sendCustomerConversationMessage(activeConversationId, {
        body,
        attachmentUrl,
        bookingId: attachedBookingId,
      })

      if (attachedBookingId) {
        setBookingContext(null)
      }

      // Cập nhật hộp thư ngay lập tức (đưa lên đầu + preview mới)
      setConversations((prev) => {
        const idx = prev.findIndex(
          (item) => String(item.id) === String(activeConversationId)
        )
        if (idx === -1) return prev
        const target = prev[idx]
        const updated = {
          ...target,
          lastMessageId: sent?.id ?? target.lastMessageId,
          lastMessagePreview: truncatePreview(
            sent?.body?.trim()
              ? sent.body
              : body?.trim()
                ? body
                : sent?.attachmentUrl || attachmentUrl
                  ? '[Hình ảnh]'
                  : ''
          ),
          lastMessageSenderId: sent?.senderId ?? account?.id,
          lastMessageSenderType: sent?.senderType ?? 'CUSTOMER',
          lastMessageAt: sent?.createdAt || new Date().toISOString(),
          updatedAt: sent?.createdAt || new Date().toISOString(),
        }
        return [updated, ...prev.filter((_, i) => i !== idx)]
      })

      return sent
    },
    onCanSendChange: (nextCanSend) => {
      if (!nextCanSend && activeConversationId) {
        setDetailReloadTick((prev) => prev + 1)
      }
    },
  })

  // Đăng ký nhận sự kiện realtime từ WebSocket /ws dùng chung
  useEffect(() => {
    const unsubscribe = subscribeChatEvents({
      onMessage: (event) => {
        if (!event || event.conversationType !== 'PROVIDER' || !event.message) {
          return
        }

        const msg = event.message
        const eventConvId = String(event.conversationId)
        const isCurrentOpen =
          activeConversationId != null && eventConvId === activeConversationId
        const isFromSelf =
          account?.id != null &&
          msg.senderId != null &&
          String(msg.senderId) === String(account.id)

        if (isCurrentOpen) {
          chatThread.appendExternalMessage(msg)
          if (
            !isFromSelf &&
            typeof document !== 'undefined' &&
            document.visibilityState === 'visible'
          ) {
            scheduleMarkAsRead(eventConvId)
          }
        }

        // Đồng bộ danh sách hộp thư bên trái
        const existsInList = conversationsRef.current.some(
          (item) => String(item.id) === eventConvId
        )

        if (existsInList) {
          setConversations((prev) => {
            const idx = prev.findIndex((item) => String(item.id) === eventConvId)
            if (idx === -1) return prev
            const target = prev[idx]
            const shouldIncrementUnread =
              !isFromSelf &&
              (!isCurrentOpen ||
                (typeof document !== 'undefined' &&
                  document.visibilityState !== 'visible'))
            const updated = {
              ...target,
              lastMessageId: msg.id ?? target.lastMessageId,
              lastMessagePreview: truncatePreview(
                msg.body?.trim()
                  ? msg.body
                  : msg.attachmentUrl
                    ? '[Hình ảnh]'
                    : ''
              ),
              lastMessageSenderId: msg.senderId ?? target.lastMessageSenderId,
              lastMessageSenderType:
                msg.senderType ?? target.lastMessageSenderType,
              lastMessageAt: msg.createdAt || new Date().toISOString(),
              updatedAt: msg.createdAt || new Date().toISOString(),
              unreadCount: shouldIncrementUnread
                ? (target.unreadCount || 0) + 1
                : target.unreadCount || 0,
            }
            return [updated, ...prev.filter((_, i) => i !== idx)]
          })
        } else {
          // Hội thoại mới do NCC chủ động nhắn lần đầu -> nạp lại trang đầu
          fetchInbox({ page: 0, append: false, silent: true })
        }
      },

      onReadReceipt: (event) => {
        if (!event || event.conversationType !== 'PROVIDER') return
        const eventConvId = String(event.conversationId)
        const isSelfReader =
          account?.id != null &&
          event.readerAccountId != null &&
          String(event.readerAccountId) === String(account.id)

        if (isSelfReader) {
          // Đồng bộ xóa badge chưa đọc trên các tab khác của cùng khách hàng
          setConversations((prev) =>
            prev.map((item) =>
              String(item.id) === eventConvId
                ? { ...item, unreadCount: 0 }
                : item
            )
          )
        } else if (
          activeConversationId != null &&
          eventConvId === activeConversationId
        ) {
          // NCC vừa đọc tin nhắn của khách -> bật "Đã xem" ngay lập tức
          chatThread.applyReadReceipt({
            readAt: event.readAt || new Date().toISOString(),
            ownAccountId: account?.id,
          })
        }
      },

      onReconnect: () => {
        fetchInbox({ page: 0, append: false, silent: true })
        if (activeConversationId) {
          chatThread.pollNow()
        }
      },
    })

    return unsubscribe
  }, [
    activeConversationId,
    account?.id,
    chatThread,
    fetchInbox,
    scheduleMarkAsRead,
  ])

  // Nếu người dùng quay lại tab khi đang mở hội thoại có tin chưa đọc -> đánh dấu đã đọc
  useEffect(() => {
    if (!activeConversationId) return undefined
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return
      const currentItem = conversationsRef.current.find(
        (item) => String(item.id) === activeConversationId
      )
      if ((currentItem?.unreadCount ?? 0) > 0) {
        scheduleMarkAsRead(activeConversationId)
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () =>
      document.removeEventListener('visibilitychange', handleVisibility)
  }, [activeConversationId, scheduleMarkAsRead])

  const handleSelectConversation = (item) => {
    navigate(`/customer/messages/${item.id}`)
    if ((item.unreadCount ?? 0) > 0) {
      scheduleMarkAsRead(item.id)
    }
  }

  const effectiveCanSend = Boolean(
    activeDetail?.canSendMessage && chatThread.canSendMessage
  )
  const lockedMessage =
    activeDetail?.cannotSendReason ||
    'Cuộc trò chuyện hiện tạm khóa gửi tin nhắn.'

  const counterpart = activeDetail?.counterpart
  const counterpartName = getProviderDisplayName(counterpart)

  return (
    <div className="flex-1 min-h-0 py-3 sm:py-4 px-3 sm:px-6 lg:px-8 font-sans flex flex-col overflow-hidden">
      <div className="max-w-6xl w-full mx-auto flex-1 min-h-0 flex flex-col">
        <div
          className="nestify-card nestify-section-enter overflow-hidden flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12"
          style={{ animationDelay: '50ms' }}
        >
          {/* Cột trái: Danh sách hội thoại với Nhà cung cấp */}
          <aside
            aria-label="Danh sách cuộc trò chuyện"
            className={`lg:col-span-4 min-h-0 overflow-hidden border-b lg:border-b-0 lg:border-r border-[#e1ebf7] flex flex-col ${
              activeConversationId ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="p-3.5 sm:p-4 border-b border-[#edf3fc] space-y-2.5 shrink-0">
              <div className="flex items-baseline justify-between gap-2">
                <h1 className="font-display text-lg font-bold tracking-[-0.02em] text-ink">
                  Tin nhắn
                </h1>
                <span className="text-[11px] text-neutral-500">
                  Trao đổi với đối tác
                </span>
              </div>

              <div className="relative">
                <Input
                  type="text"
                  value={keywordInput}
                  onChange={(e) => setKeywordInput(e.target.value)}
                  placeholder="Tìm theo tên nhà cung cấp..."
                  aria-label="Tìm cuộc trò chuyện theo tên nhà cung cấp"
                  leftIcon={<Search className="w-4 h-4 text-primary-500/75" aria-hidden="true" />}
                  rightIcon={
                    keywordInput ? (
                      <button
                        type="button"
                        onClick={() => setKeywordInput('')}
                        aria-label="Xóa từ khóa tìm kiếm"
                        className="text-neutral-400 hover:text-ink cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20 rounded"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    ) : null
                  }
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setUnreadOnly(false)}
                  className={`h-8 px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20 ${
                    !unreadOnly
                      ? 'bg-[#f4f8ff] text-primary-700 ring-1 ring-[#d9e7fb]'
                      : 'text-neutral-600 hover:bg-[#f8fbff]'
                  }`}
                >
                  Tất cả
                </button>
                <button
                  type="button"
                  onClick={() => setUnreadOnly(true)}
                  className={`h-8 px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20 ${
                    unreadOnly
                      ? 'bg-[#f4f8ff] text-primary-700 ring-1 ring-[#d9e7fb]'
                      : 'text-neutral-600 hover:bg-[#f8fbff]'
                  }`}
                >
                  Chưa đọc
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#edf3fc]">
              {isLoadingInbox ? (
                <div className="py-16 flex flex-col items-center justify-center gap-2 text-sm text-neutral-500">
                  <Loader2
                    className="w-5 h-5 animate-spin text-primary-500"
                    aria-hidden="true"
                  />
                  <span>Đang tải hộp thư...</span>
                </div>
              ) : inboxError ? (
                <div className="p-6 text-center space-y-3">
                  <AlertCircle
                    className="w-6 h-6 text-red-500 mx-auto"
                    aria-hidden="true"
                  />
                  <p className="text-sm text-neutral-600">{inboxError}</p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => fetchInbox({ page: 0, append: false })}
                  >
                    Thử lại
                  </Button>
                </div>
              ) : conversations.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <MessageCircle
                    className="w-8 h-8 text-neutral-300 mx-auto"
                    aria-hidden="true"
                  />
                  <p className="text-sm text-neutral-600">
                    {unreadOnly
                      ? 'Không có tin nhắn chưa đọc.'
                      : debouncedKeyword
                        ? 'Không tìm thấy cuộc trò chuyện phù hợp.'
                        : 'Bạn chưa có cuộc trò chuyện nào với nhà cung cấp.'}
                  </p>
                  {!unreadOnly && !debouncedKeyword && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => navigate('/services')}
                    >
                      Khám phá dịch vụ
                    </Button>
                  )}
                </div>
              ) : (
                <>
                  {conversations.map((item) => {
                    const isSelected = String(item.id) === activeConversationId
                    const name = getProviderDisplayName(item.counterpart)
                    const initial = name.trim().charAt(0).toUpperCase()
                    const hasUnread = (item.unreadCount ?? 0) > 0
                    const isSelfLast =
                      item.lastMessageSenderType === 'CUSTOMER' ||
                      (account?.id != null &&
                        String(item.lastMessageSenderId) === String(account.id))

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectConversation(item)}
                        className={`w-full text-left px-4 py-3.5 flex items-start gap-3 transition-colors cursor-pointer outline-none focus-visible:bg-neutral-50 ${
                          isSelected
                            ? 'bg-primary-50/70 border-l-2 border-primary-600'
                            : 'hover:bg-neutral-50 border-l-2 border-transparent'
                        }`}
                      >
                        {item.counterpart?.logoUrl ? (
                          <img
                            src={item.counterpart.logoUrl}
                            alt=""
                            className="w-10 h-10 rounded-[6px] object-cover shrink-0 border border-[#dce7f5] bg-[#f4f8ff]"
                          />
                        ) : (
                          <div
                            className="w-10 h-10 rounded-[6px] bg-primary-600 text-white font-semibold text-sm flex items-center justify-center shrink-0"
                            aria-hidden="true"
                          >
                            {initial}
                          </div>
                        )}

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-sm truncate ${
                                hasUnread
                                  ? 'font-bold text-ink'
                                  : 'font-semibold text-ink'
                              }`}
                            >
                              {name}
                            </span>
                            <span className="text-[11px] text-neutral-400 shrink-0 tabular-nums">
                              {formatListTime(item.lastMessageAt)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <p
                              className={`text-xs truncate ${
                                hasUnread
                                  ? 'font-medium text-ink'
                                  : 'text-neutral-500'
                              }`}
                            >
                              {item.lastMessagePreview
                                ? `${isSelfLast ? 'Bạn: ' : ''}${item.lastMessagePreview}`
                                : 'Chưa có tin nhắn'}
                            </p>

                            {hasUnread && (
                              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-[4px] bg-primary-600 text-white text-[11px] font-semibold tabular-nums shrink-0">
                                {item.unreadCount > 99 ? '99+' : item.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    )
                  })}

                  {inboxPage + 1 < inboxTotalPages && (
                    <div className="p-3 text-center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        isLoading={isLoadingMoreInbox}
                        onClick={() =>
                          fetchInbox({ page: inboxPage + 1, append: true })
                        }
                      >
                        Tải thêm cuộc trò chuyện
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </aside>

          {/* Cột phải: Nội dung khung chat đang mở */}
          <div
            className={`lg:col-span-8 min-h-0 overflow-hidden flex flex-col min-w-0 ${
              activeConversationId ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {!activeConversationId ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-3">
                <MessageCircle
                  className="w-10 h-10 text-neutral-300"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-neutral-600">
                  Chọn một cuộc trò chuyện để bắt đầu trao đổi với nhà cung cấp.
                </p>
              </div>
            ) : isLoadingDetail ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-2 text-sm text-neutral-500 p-8">
                <Loader2
                  className="w-6 h-6 animate-spin text-primary-500"
                  aria-hidden="true"
                />
                <span>Đang mở cuộc trò chuyện...</span>
              </div>
            ) : detailError || !activeDetail ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-4">
                <AlertCircle
                  className="w-8 h-8 text-red-500"
                  aria-hidden="true"
                />
                <p className="text-sm text-neutral-600 max-w-sm">
                  {detailError || 'Không tìm thấy cuộc trò chuyện.'}
                </p>
                <div className="flex items-center gap-2.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate('/customer/messages')}
                  >
                    Quay lại hộp thư
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => setDetailReloadTick((prev) => prev + 1)}
                  >
                    Thử lại
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0">
                {/* Header phòng chat */}
                <div className="px-4 sm:px-6 py-3 border-b border-neutral-200 flex items-center justify-between gap-3 bg-white shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => navigate('/customer/messages')}
                      aria-label="Quay lại danh sách hộp thư"
                      className="lg:hidden p-1.5 -ml-1 rounded-md text-neutral-600 hover:bg-neutral-100 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
                    >
                      <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                    </button>

                    {counterpart?.logoUrl ? (
                      <img
                        src={counterpart.logoUrl}
                        alt=""
                        className="w-9 h-9 rounded-[6px] object-cover shrink-0 border border-[#dce7f5]"
                      />
                    ) : (
                      <div
                        className="w-9 h-9 rounded-[6px] bg-primary-600 text-white font-semibold text-sm flex items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        {counterpartName.trim().charAt(0).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-base font-semibold text-ink truncate">
                        {counterpartName}
                      </h2>
                      {counterpart?.city && (
                        <p className="text-xs text-neutral-500 flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{counterpart.city}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {counterpart?.accountId && counterpart?.isVisible !== false && (
                    <Link
                      to={`/providers/${counterpart.accountId}`}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-primary-600 hover:text-primary-700 hover:underline shrink-0"
                    >
                      <span>Hồ sơ NCC</span>
                      <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </div>

                {/* Ngữ cảnh đơn hàng đính kèm (nếu mở từ Chi tiết đơn) */}
                {bookingContext?.bookingId && (
                  <div className="px-4 sm:px-6 py-2 bg-neutral-50 border-b border-neutral-200 flex items-center justify-between gap-3 text-xs shrink-0">
                    <div className="flex items-center gap-2 text-neutral-700 min-w-0">
                      <ClipboardList
                        className="w-4 h-4 text-primary-600 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        Tin nhắn tiếp theo sẽ đính kèm đơn{' '}
                        <strong className="font-mono text-ink tabular-nums">
                          {bookingContext.bookingCode || `#${bookingContext.bookingId}`}
                        </strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBookingContext(null)}
                      aria-label="Bỏ đính kèm đơn đặt lịch"
                      className="text-neutral-400 hover:text-ink cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20 rounded p-0.5 shrink-0"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {/* Khung tin nhắn & bộ soạn thảo dùng chung */}
                <ChatThreadPanel
                  messages={chatThread.messages}
                  currentAccountId={account?.id ?? null}
                  currentAccountType="CUSTOMER"
                  roleLabelMap={PROVIDER_CHAT_ROLE_LABELS}
                  canSendMessage={effectiveCanSend}
                  hasMoreOlder={chatThread.hasMoreOlder}
                  isLoadingInitial={chatThread.isLoadingInitial}
                  isLoadingOlder={chatThread.isLoadingOlder}
                  isSending={chatThread.isSending}
                  error={chatThread.error}
                  onLoadOlder={chatThread.loadOlder}
                  onReload={chatThread.reload}
                  onSend={async (text) => {
                    const result = await chatThread.send(text)
                    if (!result?.ok && result?.error) {
                      toast.error(result.error)
                    }
                    return result
                  }}
                  composerPlaceholder="Nhập tin nhắn trao đổi với nhà cung cấp..."
                  lockedMessage={lockedMessage}
                  emptyText="Bắt đầu cuộc trò chuyện bằng cách gửi câu hỏi cho nhà cung cấp."
                  showReadReceipt
                  renderBookingRef={(msg, isOwn) => (
                    <Link
                      to={`/customer/bookings/${msg.bookingId}`}
                      className={`inline-flex items-center gap-1 font-mono font-medium hover:underline tabular-nums ${
                        isOwn ? 'text-white' : 'text-primary-600'
                      }`}
                    >
                      <ClipboardList className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Đơn {msg.bookingCode}</span>
                    </Link>
                  )}
                  listClassName="!h-full"
                  className="border-0 rounded-none flex-1 min-h-0"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default CustomerMessagesPage
