import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Search,
  MessageSquare,
  Phone,
  Lock,
  Loader2,
  AlertCircle,
  ZoomIn,
  ArrowDown,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { useAuthStore } from '../../features/auth/authStore'
import {
  openProviderConversation,
  getProviderConversations,
  getProviderConversationDetail,
  getProviderConversationMessages,
  sendProviderConversationMessage,
  markProviderConversationRead,
} from '../../features/chat/providerChatApi'
import { subscribeChatEvents } from '../../lib/chatSocket'
import { notifyUnreadChatSync } from '../../features/chat/useUnreadChatCount'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { ImageLightbox } from '../../components/ui/ImageLightbox'
import { ChatComposer } from '../../components/chat/ChatComposer'
import { formatDateTimeVi } from '../../lib/date'

const formatTimeVi = (isoStr) => formatDateTimeVi(isoStr, '')

const truncatePreview = (text, maxLength = 120) => {
  if (!text) return ''
  const clean = String(text).trim()
  return clean.length <= maxLength ? clean : `${clean.slice(0, maxLength - 3)}...`
}

export const ProviderChatPage = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const bookingIdParam = searchParams.get('bookingId')
  const conversationIdParam = searchParams.get('conversationId')
  const account = useAuthStore((state) => state.account)

  const [conversations, setConversations] = useState([])
  const [keyword, setKeyword] = useState('')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [listReloadTick, setListReloadTick] = useState(0)
  const [isLoadingList, setIsLoadingList] = useState(true)
  const [listError, setListError] = useState('')

  const [selectedId, setSelectedId] = useState(
    conversationIdParam ? Number(conversationIdParam) : null
  )
  const [activeDetail, setActiveDetail] = useState(null)
  const [messages, setMessages] = useState([])
  const [canSendMessage, setCanSendMessage] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [nextBeforeId, setNextBeforeId] = useState(null)
  const [lastMessageId, setLastMessageId] = useState(null)
  const [isLoadingMessages, setIsLoadingMessages] = useState(false)
  const [isLoadingOlder, setIsLoadingOlder] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [scrollTrigger, setScrollTrigger] = useState(0)
  const [showScrollDown, setShowScrollDown] = useState(false)
  const [hasNewWhileScrolledUp, setHasNewWhileScrolledUp] = useState(false)
  const [lightboxIndex, setLightboxIndex] = useState(-1)
  const bottomRef = useRef(null)
  const scrollContainerRef = useRef(null)
  const isNearBottomRef = useRef(true)
  const conversationsRef = useRef(conversations)

  useEffect(() => {
    conversationsRef.current = conversations
  }, [conversations])

  const upsertConversationPreview = useCallback(
    (convId, message, { incrementUnread = false, clearUnread = false } = {}) => {
      const targetId = String(convId)
      const previewText = truncatePreview(
        message?.body?.trim()
          ? message.body
          : message?.attachmentUrl
            ? '[Hình ảnh]'
            : ''
      )
      const msgTime = message?.createdAt || new Date().toISOString()

      setConversations((prev) => {
        const idx = prev.findIndex((item) => String(item.id) === targetId)
        if (idx === -1) return prev
        const target = prev[idx]
        const nextUnread = clearUnread
          ? 0
          : incrementUnread
            ? Number(target.unreadCount || 0) + 1
            : Number(target.unreadCount || 0)
        const updated = {
          ...target,
          lastMessageId: message?.id ?? target.lastMessageId,
          lastMessagePreview: previewText || target.lastMessagePreview,
          lastMessageAt: msgTime,
          updatedAt: msgTime,
          unreadCount: nextUnread,
        }
        return [updated, ...prev.filter((_, i) => i !== idx)]
      })
    },
    []
  )

  // Nếu có ?bookingId= trên URL, tự động mở/tạo hội thoại với khách của đơn đó
  useEffect(() => {
    if (!bookingIdParam) return
    let isMounted = true

    openProviderConversation({ bookingId: Number(bookingIdParam) })
      .then((detail) => {
        if (!isMounted || !detail?.id) return
        setSelectedId(detail.id)
        setActiveDetail(detail)
        setListReloadTick((prev) => prev + 1)
        setSearchParams({ conversationId: String(detail.id) }, { replace: true })
      })
      .catch((error) => {
        if (isMounted) {
          toast.error(
            error?.response?.data?.message ||
              'Không thể mở cuộc trò chuyện cho đơn hàng này.'
          )
        }
      })

    return () => {
      isMounted = false
    }
  }, [bookingIdParam, setSearchParams])

  // Tải danh sách hội thoại
  useEffect(() => {
    let isMounted = true
    const fetchList = async () => {
      try {
        const res = await getProviderConversations({
          keyword,
          unreadOnly,
          page: 0,
          size: 30,
        })
        if (!isMounted) return
        const items = res.pageData.items || []
        setConversations(items)
        setListError('')
        setSelectedId((prev) => {
          if (prev) return prev
          return items[0]?.id ?? null
        })
      } catch (error) {
        if (!isMounted) return
        setListError(
          error?.response?.data?.message ||
            'Không thể tải danh sách hộp thư.'
        )
      } finally {
        if (isMounted) setIsLoadingList(false)
      }
    }
    fetchList()
    return () => {
      isMounted = false
    }
  }, [keyword, unreadOnly, listReloadTick])

  // Tải chi tiết + tin nhắn của cuộc hội thoại đang chọn
  useEffect(() => {
    if (!selectedId) return
    let isMounted = true

    const fetchThread = async () => {
      try {
        const [detailRes, msgRes] = await Promise.all([
          getProviderConversationDetail(selectedId),
          getProviderConversationMessages(selectedId, { limit: 30 }),
        ])
        if (!isMounted) return
        const loadedItems = msgRes?.items || []
        setActiveDetail(detailRes)
        setMessages(loadedItems)
        setCanSendMessage(Boolean(msgRes?.canSendMessage ?? detailRes?.canSendMessage))
        setHasMore(Boolean(msgRes?.hasMore))
        setNextBeforeId(msgRes?.nextBeforeId || null)
        setLastMessageId(msgRes?.lastMessageId || null)
        setScrollTrigger((prev) => prev + 1)

        if (loadedItems.length > 0) {
          upsertConversationPreview(selectedId, loadedItems[loadedItems.length - 1], {
            clearUnread: detailRes?.unreadCount > 0,
          })
        }

        if (detailRes?.unreadCount > 0) {
          markProviderConversationRead(selectedId)
            .then(() => {
              if (!isMounted) return
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === selectedId ? { ...c, unreadCount: 0 } : c
                )
              )
              notifyUnreadChatSync()
            })
            .catch(() => {})
        }
      } catch (error) {
        if (isMounted) {
          toast.error(
            error?.response?.data?.message ||
              'Không thể tải nội dung cuộc trò chuyện.'
          )
        }
      } finally {
        if (isMounted) setIsLoadingMessages(false)
      }
    }

    fetchThread()
    return () => {
      isMounted = false
    }
  }, [selectedId, upsertConversationPreview])

  const scrollMessagesToBottom = useCallback((behavior = 'smooth') => {
    const el = scrollContainerRef.current
    if (!el) return
    el.scrollTo({
      top: el.scrollHeight,
      behavior,
    })
  }, [])

  const handleMessagesScroll = useCallback(() => {
    const el = scrollContainerRef.current
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    const near = distanceFromBottom < 100
    isNearBottomRef.current = near
    setShowScrollDown(!near)
    if (near) {
      setHasNewWhileScrolledUp(false)
    }
  }, [])

  const handleScrollToNewest = useCallback(() => {
    setHasNewWhileScrolledUp(false)
    isNearBottomRef.current = true
    setShowScrollDown(false)
    scrollMessagesToBottom('smooth')
  }, [scrollMessagesToBottom])

  useEffect(() => {
    if (scrollTrigger > 0) {
      scrollMessagesToBottom('smooth')
    }
  }, [scrollTrigger, scrollMessagesToBottom])

  // Tự động cuộn khi có tin nhắn mới; nếu người dùng đang cuộn lên xem tin cũ thì hiện chấm thông báo
  useEffect(() => {
    if (isLoadingMessages || messages.length === 0) return
    if (isNearBottomRef.current) {
      const raf = requestAnimationFrame(() => {
        scrollMessagesToBottom('smooth')
      })
      return () => cancelAnimationFrame(raf)
    }
    setHasNewWhileScrolledUp(true)
    return undefined
  }, [messages.length, isLoadingMessages, scrollMessagesToBottom])

  // Nhận tin nhắn realtime qua WebSocket STOMP /ws (cập nhật cả khung chat lẫn preview bên trái tức thì)
  useEffect(() => {
    const unsubscribe = subscribeChatEvents({
      onMessage: (event) => {
        if (!event || event.conversationType !== 'PROVIDER' || !event.message) {
          return
        }
        const msg = event.message
        const eventConvId = String(event.conversationId)
        const isCurrentOpen =
          selectedId != null && String(selectedId) === eventConvId
        const isFromSelf =
          account?.id != null &&
          msg.senderId != null &&
          String(msg.senderId) === String(account.id)

        if (isCurrentOpen) {
          setMessages((prev) =>
            prev.some((m) => String(m.id) === String(msg.id)) ? prev : [...prev, msg]
          )
          if (msg.id) {
            setLastMessageId(msg.id)
          }
          setScrollTrigger((prev) => prev + 1)

          if (
            !isFromSelf &&
            typeof document !== 'undefined' &&
            document.visibilityState === 'visible'
          ) {
            markProviderConversationRead(selectedId)
              .then(() => notifyUnreadChatSync())
              .catch(() => {})
          }
        }

        const existsInList = conversationsRef.current.some(
          (item) => String(item.id) === eventConvId
        )
        if (existsInList) {
          const shouldIncrementUnread =
            !isFromSelf &&
            (!isCurrentOpen ||
              (typeof document !== 'undefined' &&
                document.visibilityState !== 'visible'))
          upsertConversationPreview(eventConvId, msg, {
            incrementUnread: shouldIncrementUnread,
            clearUnread: !isFromSelf && isCurrentOpen && !shouldIncrementUnread,
          })
        } else {
          setListReloadTick((prev) => prev + 1)
        }
      },
      onReadReceipt: (event) => {
        if (!event || event.conversationType !== 'PROVIDER') return
        const isSelfReader =
          account?.id != null &&
          event.readerAccountId != null &&
          String(event.readerAccountId) === String(account.id)
        if (isSelfReader) {
          setConversations((prev) =>
            prev.map((item) =>
              String(item.id) === String(event.conversationId)
                ? { ...item, unreadCount: 0 }
                : item
            )
          )
          notifyUnreadChatSync()
        }
      },
      onReconnect: () => {
        setListReloadTick((prev) => prev + 1)
      },
    })

    return () => {
      unsubscribe()
    }
  }, [selectedId, account?.id, upsertConversationPreview])

  // Fallback polling tin nhắn mới mỗi 6 giây cho cuộc hội thoại đang mở
  useEffect(() => {
    if (!selectedId) return
    const timer = setInterval(async () => {
      try {
        const res = await getProviderConversationMessages(selectedId, {
          afterId: lastMessageId || undefined,
          limit: 30,
        })
        if (Array.isArray(res?.items) && res.items.length > 0) {
          const latestMsg = res.items[res.items.length - 1]
          setMessages((prev) => {
            const existingIds = new Set(prev.map((m) => String(m.id)))
            const fresh = res.items.filter((m) => !existingIds.has(String(m.id)))
            return fresh.length > 0 ? [...prev, ...fresh] : prev
          })
          if (res.lastMessageId) {
            setLastMessageId(res.lastMessageId)
          }
          upsertConversationPreview(selectedId, latestMsg, { clearUnread: true })
          setScrollTrigger((prev) => prev + 1)
          markProviderConversationRead(selectedId)
            .then(() => notifyUnreadChatSync())
            .catch(() => {})
        }
      } catch {
        // Bỏ qua lỗi mạng thoáng qua khi polling
      }
    }, 6000)

    return () => clearInterval(timer)
  }, [selectedId, lastMessageId, upsertConversationPreview])

  const handleSelectConversation = (convId) => {
    if (convId === selectedId) return
    setIsLoadingMessages(true)
    setShowScrollDown(false)
    setHasNewWhileScrolledUp(false)
    isNearBottomRef.current = true
    setSelectedId(convId)
    setSearchParams({ conversationId: String(convId) }, { replace: true })
  }

  const handleLoadOlder = async () => {
    if (!selectedId || !hasMore || !nextBeforeId || isLoadingOlder) return
    setIsLoadingOlder(true)
    try {
      const res = await getProviderConversationMessages(selectedId, {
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

  const handleSendMessage = async (rawInput) => {
    if (!selectedId || isSending) return { ok: false }
    const rawBody = typeof rawInput === 'string' ? rawInput : rawInput?.body ?? ''
    const attachmentUrl =
      typeof rawInput === 'object' && rawInput?.attachmentUrl
        ? rawInput.attachmentUrl
        : undefined
    setIsSending(true)
    try {
      const sent = await sendProviderConversationMessage(selectedId, {
        body: rawBody,
        ...(attachmentUrl ? { attachmentUrl } : {}),
      })
      setMessages((prev) =>
        prev.some((m) => String(m.id) === String(sent.id)) ? prev : [...prev, sent]
      )
      if (sent?.id) {
        setLastMessageId(sent.id)
      }
      upsertConversationPreview(
        selectedId,
        sent || { body: rawBody, attachmentUrl },
        { clearUnread: true }
      )
      setScrollTrigger((prev) => prev + 1)
      return { ok: true, message: sent }
    } catch (error) {
      const msg =
        error?.response?.data?.message || 'Không thể gửi tin nhắn lúc này.'
      toast.error(msg)
      return { ok: false, error: msg }
    } finally {
      setIsSending(false)
    }
  }

  const galleryImages = useMemo(
    () =>
      messages
        .filter((m) => Boolean(m?.attachmentUrl))
        .map((m) => ({
          messageId: m.id,
          url: m.attachmentUrl,
          caption: m.body || '',
          sender:
            m.senderType === 'PROVIDER'
              ? 'Bạn'
              : m.senderDisplayName || 'Khách hàng',
          timestamp: formatTimeVi(m.createdAt),
        })),
    [messages]
  )

  const openLightboxForMessage = (messageId) => {
    const idx = galleryImages.findIndex((item) => item.messageId === messageId)
    if (idx >= 0) setLightboxIndex(idx)
  }

  return (
    <div className="max-w-6xl mx-auto space-y-5 font-sans">
      <div className="nestify-section-enter">
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
          Tin nhắn với khách hàng
        </h1>
        <p className="text-sm text-neutral-500 mt-1">
          Trao đổi trực tiếp với khách hàng về lịch hẹn, địa chỉ và yêu cầu dịch vụ.
        </p>
      </div>

      <div className="nestify-card nestify-section-enter overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[580px]">
        {/* Cột trái: Danh sách hội thoại */}
        <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#e1ebf7] flex flex-col bg-white/80">
          <div className="p-4 border-b border-[#edf3fc] space-y-3">
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Tìm tên hoặc SĐT khách hàng..."
              leftIcon={<Search className="w-4 h-4" />}
            />
            <div className="flex items-center gap-1.5">
              {[
                { label: 'Tất cả', value: false },
                { label: 'Chưa đọc', value: true },
              ].map((tab) => {
                const active = unreadOnly === tab.value
                return (
                  <button
                    key={tab.label}
                    type="button"
                    onClick={() => {
                      setIsLoadingList(true)
                      setUnreadOnly(tab.value)
                    }}
                    className={`h-8 px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-primary-600 text-white shadow-[0_6px_14px_-6px_rgba(17,99,237,0.45)]'
                        : 'bg-white border border-[#dce7f5] text-neutral-600 hover:bg-[#f4f8ff] hover:text-primary-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#edf3fc] max-h-[500px]">
            {listError ? (
              <div className="p-8 text-center space-y-2 text-xs text-neutral-600">
                <AlertCircle className="w-6 h-6 text-red-500 mx-auto" />
                <p>{listError}</p>
              </div>
            ) : isLoadingList ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-14 rounded-xl bg-[#f4f8ff] animate-pulse"
                  />
                ))}
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <div className="nestify-icon-tile mx-auto w-11 h-11 flex items-center justify-center">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-ink">
                    {unreadOnly
                      ? 'Không có tin nhắn chưa đọc'
                      : 'Chưa có cuộc trò chuyện nào'}
                  </p>
                  <p className="text-xs text-neutral-500">
                    Khi khách hàng nhắn tin hỏi về dịch vụ hoặc đơn đặt lịch, hội thoại sẽ hiển thị tại đây.
                  </p>
                </div>
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = conv.id === selectedId
                const name = conv.counterpart?.displayName || 'Khách hàng'
                const initial = name.trim().charAt(0).toUpperCase()
                const hasUnread = Number(conv.unreadCount || 0) > 0
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => handleSelectConversation(conv.id)}
                    className={`w-full text-left p-3.5 flex items-start gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#f0f6ff]'
                        : 'hover:bg-[#f8fbff]'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        isSelected || hasUnread
                          ? 'bg-primary-600 text-white'
                          : 'bg-[#edf4ff] text-primary-700'
                      }`}
                    >
                      {initial}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-sm truncate ${
                            hasUnread || isSelected
                              ? 'font-bold text-ink'
                              : 'font-semibold text-ink'
                          }`}
                        >
                          {name}
                        </p>
                        <span className="text-[11px] text-neutral-400 tabular-nums shrink-0">
                          {formatTimeVi(conv.lastMessageAt || conv.updatedAt)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p
                          className={`text-xs truncate ${
                            hasUnread
                              ? 'font-semibold text-ink'
                              : 'text-neutral-500'
                          }`}
                        >
                          {conv.lastMessagePreview || 'Bắt đầu cuộc trò chuyện...'}
                        </p>
                        {hasUnread && (
                          <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold tabular-nums shrink-0">
                            {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </aside>

        {/* Cột phải: Nội dung cuộc trò chuyện */}
        <section className="lg:col-span-8 flex flex-col bg-white">
          {!selectedId ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-3 bg-[#fafcff]">
              <div className="nestify-icon-tile w-14 h-14 flex items-center justify-center">
                <MessageSquare className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-sm">
                <p className="text-base font-bold text-ink">
                  Hộp thư chăm sóc khách hàng
                </p>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  Chọn một cuộc trò chuyện ở danh sách bên trái để xem lịch sử trao đổi và phản hồi ngay cho khách hàng.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-[#edf3fc] flex items-center justify-between gap-3 bg-white">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#edf4ff] text-primary-700 font-bold text-xs flex items-center justify-center shrink-0">
                    {(activeDetail?.counterpart?.displayName || 'K')
                      .trim()
                      .charAt(0)
                      .toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-ink truncate">
                      {activeDetail?.counterpart?.displayName || 'Khách hàng'}
                    </p>
                    {activeDetail?.counterpart?.phone && (
                      <p className="text-xs text-neutral-500 inline-flex items-center gap-1 tabular-nums">
                        <Phone className="w-3 h-3 text-primary-500" />
                        <span>{activeDetail.counterpart.phone}</span>
                      </p>
                    )}
                  </div>
                </div>
                {!canSendMessage && activeDetail && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Đã khóa gửi tin</span>
                  </span>
                )}
              </div>

              <div className="relative flex-1 min-h-0 flex flex-col">
                <div
                  ref={scrollContainerRef}
                  onScroll={handleMessagesScroll}
                  className="flex-1 p-5 space-y-3.5 overflow-y-auto bg-[#fafcff] max-h-[430px]"
                >
                {isLoadingMessages ? (
                  <div className="flex items-center justify-center py-12 text-xs text-neutral-500 gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-primary-600" />
                    <span>Đang tải tin nhắn...</span>
                  </div>
                ) : (
                  <>
                    {hasMore && (
                      <div className="text-center">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={handleLoadOlder}
                          disabled={isLoadingOlder}
                        >
                          Tải tin nhắn cũ hơn
                        </Button>
                      </div>
                    )}

                    {messages.length === 0 ? (
                      <p className="text-center text-xs text-neutral-500 py-10">
                        Chưa có tin nhắn nào. Hãy gửi lời chào tới khách hàng.
                      </p>
                    ) : (
                      messages.map((msg) => {
                        const isProvider = msg.senderType === 'PROVIDER'
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${
                              isProvider ? 'items-end' : 'items-start'
                            }`}
                          >
                            <span className="text-[11px] text-neutral-400 mb-1 px-1 tabular-nums">
                              {isProvider
                                ? 'Bạn'
                                : msg.senderDisplayName || 'Khách hàng'}
                              {' · '}
                              {formatTimeVi(msg.createdAt)}
                            </span>
                            {(() => {
                              const hasImage = Boolean(msg.attachmentUrl)
                              const hasText = Boolean(msg.body && msg.body.trim())
                              if (hasImage && !hasText) {
                                return (
                                  <button
                                    type="button"
                                    onClick={() => openLightboxForMessage(msg.id)}
                                    className="group relative block max-w-[280px] overflow-hidden rounded-2xl border border-black/8 bg-neutral-100 shadow-xs transition-all hover:shadow-md cursor-zoom-in"
                                    aria-label="Phóng to ảnh đính kèm"
                                  >
                                    <img
                                      src={msg.attachmentUrl}
                                      alt="Ảnh đính kèm"
                                      loading="lazy"
                                      onLoad={() => {
                                        if (isNearBottomRef.current) {
                                          scrollMessagesToBottom('auto')
                                        }
                                      }}
                                      className="block max-h-[280px] w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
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
                                      isProvider
                                        ? 'bg-primary-600 text-white'
                                        : 'bg-white border border-[#dce7f5] text-ink'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => openLightboxForMessage(msg.id)}
                                      className="group relative block w-full overflow-hidden cursor-zoom-in"
                                      aria-label="Phóng to ảnh đính kèm"
                                    >
                                      <img
                                        src={msg.attachmentUrl}
                                        alt="Ảnh đính kèm"
                                        loading="lazy"
                                        onLoad={() => {
                                          if (isNearBottomRef.current) {
                                            scrollMessagesToBottom('auto')
                                          }
                                        }}
                                        className="block max-h-[260px] w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                                      />
                                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/20">
                                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white opacity-0 scale-90 backdrop-blur-xs transition-all group-hover:opacity-100 group-hover:scale-100">
                                          <ZoomIn className="w-4 h-4" />
                                        </span>
                                      </span>
                                    </button>
                                    <div className="px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words">
                                      {msg.body}
                                    </div>
                                  </div>
                                )
                              }
                              return (
                                <div
                                  className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                                    isProvider
                                      ? 'bg-primary-600 text-white shadow-[0_6px_14px_-8px_rgba(17,99,237,0.5)]'
                                      : 'bg-white border border-[#dce7f5] text-ink'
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
                  </>
                )}
                </div>

                {showScrollDown && !isLoadingMessages && messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleScrollToNewest}
                    title="Cuộn xuống tin nhắn mới nhất"
                    aria-label="Cuộn xuống tin nhắn mới nhất"
                    className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-10 h-10 rounded-full bg-white border border-[#dce7f5] text-primary-600 shadow-[0_6px_18px_-4px_rgba(15,23,42,0.22)] hover:bg-[#f0f6ff] hover:border-primary-300 hover:scale-105 active:scale-95 transition-all flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30"
                  >
                    <ArrowDown className="w-5 h-5" strokeWidth={2.25} aria-hidden="true" />
                    {hasNewWhileScrolledUp && (
                      <span
                        className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-red-500 ring-2 ring-white"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                )}
              </div>

              <ChatComposer
                canSendMessage={canSendMessage}
                isSending={isSending}
                onSend={handleSendMessage}
                placeholder="Nhập tin nhắn gửi khách hàng..."
                lockedMessage={
                  activeDetail?.cannotSendReason ||
                  'Hiện không thể gửi thêm tin nhắn trong cuộc trò chuyện này.'
                }
              />
            </>
          )}
        </section>
      </div>

      <ImageLightbox
        isOpen={lightboxIndex >= 0}
        images={galleryImages}
        initialIndex={lightboxIndex}
        onClose={() => setLightboxIndex(-1)}
      />
    </div>
  )
}

export default ProviderChatPage
