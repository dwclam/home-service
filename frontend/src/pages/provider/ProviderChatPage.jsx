import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CircleAlert, Loader2, MessageSquare } from 'lucide-react'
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
import { ChatComposer, ChatMessageList } from '../../components/chat'
import { ProviderPageHeading } from '../../features/provider/components/ProviderPageHeading'
import { ConversationHeader, ConversationList } from '../../features/provider/messages/Inbox'
import '../../features/provider/messages/messages.css'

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

  const [now, setNow] = useState(() => new Date())
  const [conversations, setConversations] = useState([])
  const [keyword, setKeyword] = useState('')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [listReloadTick, setListReloadTick] = useState(0)
  const [isLoadingList, setIsLoadingList] = useState(true)
  const [listError, setListError] = useState('')

  // Chỉ tự chọn cuộc đầu tiên khi vừa vào hộp thư. null là đã chủ động quay lại danh sách.
  const [selectedId, setSelectedId] = useState(() => {
    if (conversationIdParam) return Number(conversationIdParam)
    return bookingIdParam ? null : undefined
  })
  const [activeDetail, setActiveDetail] = useState(null)
  const [messages, setMessages] = useState([])
  const [canSendMessage, setCanSendMessage] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [nextBeforeId, setNextBeforeId] = useState(null)
  const [lastMessageId, setLastMessageId] = useState(null)
  const [isLoadingMessages, setIsLoadingMessages] = useState(true)
  const [threadError, setThreadError] = useState('')
  const [threadRetry, setThreadRetry] = useState(0)
  const [isLoadingOlder, setIsLoadingOlder] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const conversationsRef = useRef(conversations)
  const selectedIdRef = useRef(selectedId)

  useEffect(() => {
    selectedIdRef.current = selectedId
  }, [selectedId])

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])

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
        setSelectedId(prev => prev === undefined ? items[0]?.id : prev)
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
        setThreadError('')
        setActiveDetail(detailRes)
        setMessages(loadedItems)
        setCanSendMessage(Boolean(msgRes?.canSendMessage ?? detailRes?.canSendMessage))
        setHasMore(Boolean(msgRes?.hasMore))
        setNextBeforeId(msgRes?.nextBeforeId || null)
        setLastMessageId(msgRes?.lastMessageId || null)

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
          setThreadError(error?.response?.data?.message || 'Không thể tải nội dung cuộc trò chuyện.')
        }
      } finally {
        if (isMounted) setIsLoadingMessages(false)
      }
    }

    fetchThread()
    return () => {
      isMounted = false
    }
  }, [selectedId, threadRetry, upsertConversationPreview])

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
        if (selectedIdRef.current !== selectedId) return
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
    setSelectedId(convId)
    setSearchParams(convId ? { conversationId: String(convId) } : {}, { replace: true })
  }

  const handleLoadOlder = async () => {
    if (!selectedId || !hasMore || !nextBeforeId || isLoadingOlder) return
    setIsLoadingOlder(true)
    try {
      const res = await getProviderConversationMessages(selectedId, {
        beforeId: nextBeforeId,
        limit: 30,
      })
      if (selectedIdRef.current !== selectedId) return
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
      // Vẫn cập nhật bản xem trước nếu NCC đã chuyển sang khách khác trong lúc gửi.
      if (selectedIdRef.current === selectedId) {
        setMessages((prev) =>
          prev.some((m) => String(m.id) === String(sent.id)) ? prev : [...prev, sent]
        )
        if (sent?.id) setLastMessageId(sent.id)
      }
      upsertConversationPreview(
        selectedId,
        sent || { body: rawBody, attachmentUrl },
        { clearUnread: true }
      )
      return { ok: true, message: sent }
    } catch (error) {
      const msg =
        error?.response?.data?.message || 'Không thể gửi tin nhắn lúc này.'
      if (selectedIdRef.current !== selectedId) toast.error(msg)
      return { ok: false, error: msg }
    } finally {
      setIsSending(false)
    }
  }

  const ready = !isLoadingMessages && !threadError && activeDetail?.id === selectedId
  const customer = ready ? activeDetail.counterpart
    : conversations.find(item => item.id === selectedId)?.counterpart

  return (
    <main className="np-main pm-page">
      <ProviderPageHeading title="Tin nhắn" now={now} />
      <div className="np-box pm-inbox" data-show-list={!selectedId}>
        <ConversationList
          items={conversations}
          now={now}
          selectedId={selectedId}
          onSelect={handleSelectConversation}
          keyword={keyword}
          onSearch={setKeyword}
          unreadOnly={unreadOnly}
          onFilter={value => {
            if (value === unreadOnly) return
            setIsLoadingList(true)
            setUnreadOnly(value)
          }}
          loading={isLoadingList}
          error={listError}
          retry={() => {
            setIsLoadingList(true)
            setListReloadTick(prev => prev + 1)
          }}
        />

        <section className="pm-thread" aria-label="Nội dung cuộc trò chuyện">
          {!selectedId ? (
            <div className="np-empty">
              <MessageSquare />
              <strong>Chọn một cuộc trò chuyện</strong>
              <p>Xem tin nhắn và trả lời khách hàng tại đây.</p>
            </div>
          ) : (
            <>
              <ConversationHeader customer={customer} locked={ready && !canSendMessage}
                onBack={() => handleSelectConversation(null)} />
              {isLoadingMessages ? (
                <div className="np-empty" role="status">
                  <Loader2 className="animate-spin" />Đang tải tin nhắn…
                </div>
              ) : threadError ? (
                <div className="np-empty" role="alert">
                  <CircleAlert />{threadError}
                  <button className="np-link" onClick={() => {
                    setIsLoadingMessages(true)
                    setThreadRetry(prev => prev + 1)
                  }}>Thử lại</button>
                </div>
              ) : ready && (
                <>
                  <ChatMessageList
                    key={selectedId}
                    className="pm-history"
                    messages={messages}
                    currentAccountType="PROVIDER"
                    hasMoreOlder={hasMore}
                    isLoadingOlder={isLoadingOlder}
                    onLoadOlder={handleLoadOlder}
                    emptyText={canSendMessage ? 'Chưa có tin nhắn nào. Hãy gửi lời chào tới khách hàng.' : 'Chưa có tin nhắn nào.'}
                  />
                  <ChatComposer
                    className="pm-composer"
                    canSendMessage={canSendMessage}
                    isSending={isSending}
                    onSend={handleSendMessage}
                    placeholder="Nhập tin nhắn..."
                    lockedMessage={activeDetail.cannotSendReason || 'Hiện không thể gửi thêm tin nhắn trong cuộc trò chuyện này.'}
                  />
                </>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  )
}

export default ProviderChatPage
