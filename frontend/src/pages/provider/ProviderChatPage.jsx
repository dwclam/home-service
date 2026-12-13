import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  Search,
  Send,
  RefreshCw,
  MessageSquare,
  Phone,
  Lock,
  Loader2,
  AlertCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  openProviderConversation,
  getProviderConversations,
  getProviderConversationDetail,
  getProviderConversationMessages,
  sendProviderConversationMessage,
  markProviderConversationRead,
} from '../../features/chat/providerChatApi'
import { sendSupportMessageSchema } from '../../features/support/schemas'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { formatDateTimeVi } from '../../lib/date'

const formatTimeVi = (isoStr) => formatDateTimeVi(isoStr, '')

export const ProviderChatPage = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const bookingIdParam = searchParams.get('bookingId')
  const conversationIdParam = searchParams.get('conversationId')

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
        setActiveDetail(detailRes)
        setMessages(msgRes?.items || [])
        setCanSendMessage(Boolean(msgRes?.canSendMessage ?? detailRes?.canSendMessage))
        setHasMore(Boolean(msgRes?.hasMore))
        setNextBeforeId(msgRes?.nextBeforeId || null)
        setLastMessageId(msgRes?.lastMessageId || null)
        setScrollTrigger((prev) => prev + 1)

        if (detailRes?.unreadCount > 0) {
          markProviderConversationRead(selectedId)
            .then(() => {
              if (!isMounted) return
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === selectedId ? { ...c, unreadCount: 0 } : c
                )
              )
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
  }, [selectedId])

  useEffect(() => {
    if (scrollTrigger > 0) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [scrollTrigger])

  // Polling tin nhắn mới mỗi 6 giây cho cuộc hội thoại đang mở
  useEffect(() => {
    if (!selectedId) return
    const timer = setInterval(async () => {
      try {
        const res = await getProviderConversationMessages(selectedId, {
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
          markProviderConversationRead(selectedId).catch(() => {})
          setListReloadTick((prev) => prev + 1)
        }
      } catch {
        // Bỏ qua lỗi mạng thoáng qua khi polling
      }
    }, 6000)

    return () => clearInterval(timer)
  }, [selectedId, lastMessageId])

  const handleSelectConversation = (convId) => {
    if (convId === selectedId) return
    setIsLoadingMessages(true)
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

  const onSendMessage = async (values) => {
    if (!selectedId) return
    try {
      const sent = await sendProviderConversationMessage(selectedId, {
        body: values.body,
      })
      setMessages((prev) =>
        prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
      )
      if (sent?.id) {
        setLastMessageId(sent.id)
      }
      reset({ body: '' })
      setScrollTrigger((prev) => prev + 1)
      setListReloadTick((prev) => prev + 1)
    } catch (error) {
      toast.error(
        error?.response?.data?.message || 'Không thể gửi tin nhắn lúc này.'
      )
    }
  }

  return (
    <div className="space-y-5 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <h1 className="font-display text-2xl font-bold text-ink">
          Tin nhắn với khách hàng
        </h1>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          leftIcon={<RefreshCw className="w-4 h-4" />}
          onClick={() => {
            setIsLoadingList(true)
            setListReloadTick((prev) => prev + 1)
          }}
        >
          Làm mới
        </Button>
      </div>

      <div className="bg-white border border-neutral-200 rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[580px]">
        {/* Cột trái: Danh sách hội thoại */}
        <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-neutral-200 flex flex-col">
          <div className="p-3.5 border-b border-neutral-200 space-y-2.5">
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Tìm tên hoặc SĐT khách hàng..."
              leftIcon={<Search className="w-4 h-4" />}
            />
            <div className="flex items-center gap-2">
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
                    className={`h-8 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-primary-500 text-white'
                        : 'bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-50'
                    }`}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 max-h-[500px]">
            {listError ? (
              <div className="p-6 text-center space-y-2 text-xs text-neutral-600">
                <AlertCircle className="w-6 h-6 text-red-500 mx-auto" />
                <p>{listError}</p>
              </div>
            ) : isLoadingList ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-14 rounded-md bg-neutral-100 animate-pulse"
                  />
                ))}
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500 space-y-2">
                <MessageSquare className="w-7 h-7 text-neutral-300 mx-auto" />
                <p>Chưa có cuộc trò chuyện nào.</p>
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = conv.id === selectedId
                const name = conv.counterpart?.displayName || 'Khách hàng'
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => handleSelectConversation(conv.id)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-primary-50/70'
                        : 'hover:bg-neutral-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-ink truncate">
                        {name}
                      </p>
                      <span className="text-[11px] text-neutral-400 tabular-nums shrink-0">
                        {formatTimeVi(conv.lastMessageAt || conv.updatedAt)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="text-xs text-neutral-500 truncate">
                        {conv.lastMessagePreview || 'Bắt đầu cuộc trò chuyện...'}
                      </p>
                      {conv.unreadCount > 0 && (
                        <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-primary-500 text-white text-[11px] font-semibold tabular-nums shrink-0">
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </aside>

        {/* Cột phải: Nội dung cuộc trò chuyện */}
        <section className="lg:col-span-8 flex flex-col">
          {!selectedId ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-sm text-neutral-500 space-y-2">
              <MessageSquare className="w-8 h-8 text-neutral-300" />
              <p>Chọn một cuộc trò chuyện ở bên trái để xem và phản hồi tin nhắn.</p>
            </div>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-ink truncate">
                    {activeDetail?.counterpart?.displayName || 'Khách hàng'}
                  </p>
                  {activeDetail?.counterpart?.phone && (
                    <p className="text-xs text-neutral-500 inline-flex items-center gap-1 tabular-nums">
                      <Phone className="w-3 h-3" />
                      <span>{activeDetail.counterpart.phone}</span>
                    </p>
                  )}
                </div>
                {!canSendMessage && activeDetail && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-neutral-500">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Đã khóa gửi tin</span>
                  </span>
                )}
              </div>

              <div className="flex-1 p-5 space-y-3.5 overflow-y-auto bg-neutral-50/60 max-h-[430px]">
                {isLoadingMessages ? (
                  <div className="flex items-center justify-center py-12 text-xs text-neutral-500 gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-primary-500" />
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
                            <div
                              className={`max-w-[80%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                                isProvider
                                  ? 'bg-primary-500 text-white'
                                  : 'bg-white border border-neutral-200 text-ink'
                              }`}
                            >
                              {msg.body}
                            </div>
                          </div>
                        )
                      })
                    )}
                    <div ref={bottomRef} />
                  </>
                )}
              </div>

              {canSendMessage ? (
                <form
                  onSubmit={handleSubmit(onSendMessage)}
                  className="p-4 border-t border-neutral-200 bg-white space-y-1.5"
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
                        placeholder="Nhập tin nhắn gửi khách hàng..."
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
                <div className="p-4 border-t border-neutral-200 bg-neutral-50 text-xs text-neutral-500 text-center">
                  {activeDetail?.cannotSendReason ||
                    'Hiện không thể gửi thêm tin nhắn trong cuộc trò chuyện này.'}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  )
}

export default ProviderChatPage
