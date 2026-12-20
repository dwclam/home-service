import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, Loader2, ZoomIn } from 'lucide-react'
import { Button } from '../ui/Button'
import { ImageLightbox } from '../ui/ImageLightbox'

const FIVE_MINUTES_MS = 5 * 60 * 1000
const NEAR_BOTTOM_THRESHOLD_PX = 120

const getLocalDateKey = (isoString) => {
  if (!isoString) return ''
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const formatDateDividerLabel = (isoString) => {
  if (!isoString) return ''
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''

  const now = new Date()
  const todayKey = getLocalDateKey(now.toISOString())
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const yesterdayKey = getLocalDateKey(yesterday.toISOString())
  const targetKey = getLocalDateKey(isoString)

  if (targetKey === todayKey) return 'Hôm nay'
  if (targetKey === yesterdayKey) return 'Hôm qua'

  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}

const formatTimeShort = (isoString) => {
  if (!isoString) return ''
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

const isSameSender = (prevMsg, currentMsg) => {
  if (!prevMsg || !currentMsg) return false
  if (prevMsg.senderId != null && currentMsg.senderId != null) {
    return String(prevMsg.senderId) === String(currentMsg.senderId)
  }
  return prevMsg.senderType === currentMsg.senderType
}

const isWithinFiveMinutes = (prevMsg, currentMsg) => {
  if (!prevMsg?.createdAt || !currentMsg?.createdAt) return false
  const prevMs = new Date(prevMsg.createdAt).getTime()
  const currMs = new Date(currentMsg.createdAt).getTime()
  if (Number.isNaN(prevMs) || Number.isNaN(currMs)) return false
  return Math.abs(currMs - prevMs) <= FIVE_MINUTES_MS
}

/**
 * Hiển thị danh sách tin nhắn với ngăn cách ngày, gom nhóm theo người gửi trong 5 phút,
 * giữ nguyên vị trí cuộn khi tải tin cũ hơn và tự cuộn / hiển thị nút "Tin nhắn mới".
 *
 * @param {object} props
 * @param {Array<object>} [props.messages=[]] Danh sách MessageResponse đã sắp xếp theo id tăng dần.
 * @param {number|string|null} [props.currentAccountId] Id tài khoản hiện tại để phân biệt tin nhắn của chính mình.
 * @param {string} [props.currentAccountType] Vai trò tài khoản hiện tại dùng làm fallback khi thiếu currentAccountId.
 * @param {Record<string, string>} [props.roleLabelMap={}] Nhãn hiển thị theo senderType (vd: `{ ADMIN: 'Hỗ trợ Nestify', CUSTOMER: 'Bạn' }`).
 * @param {boolean} [props.isLoadingInitial=false] Trạng thái đang tải lần đầu.
 * @param {boolean} [props.isLoadingOlder=false] Trạng thái đang tải tin nhắn cũ hơn.
 * @param {boolean} [props.hasMoreOlder=false] Còn tin nhắn cũ hơn để tải.
 * @param {() => Promise<void>|void} [props.onLoadOlder] Callback tải thêm tin nhắn cũ hơn.
 * @param {string} [props.emptyText='Chưa có tin nhắn nào.'] Nội dung khi danh sách rỗng.
 * @param {string} [props.className=''] Class bổ sung cho khung cuộn tin nhắn.
 */
export const ChatMessageList = ({
  messages = [],
  currentAccountId = null,
  currentAccountType = '',
  roleLabelMap = {},
  isLoadingInitial = false,
  isLoadingOlder = false,
  hasMoreOlder = false,
  onLoadOlder,
  emptyText = 'Chưa có tin nhắn nào.',
  renderBookingRef = null,
  showReadReceipt = false,
  className = '',
}) => {
  const scrollContainerRef = useRef(null)
  const scrollMetaRef = useRef({
    pendingOlder: null,
    scrolledTailId: null,
  })

  const checkIsOwnMessage = (msg) => {
    if (!msg) return false
    if (currentAccountId != null && msg.senderId != null) {
      return String(msg.senderId) === String(currentAccountId)
    }
    if (currentAccountType && msg.senderType) {
      return msg.senderType === currentAccountType
    }
    return false
  }

  const lastMessage =
    messages.length > 0 ? messages[messages.length - 1] : null
  const tailId = lastMessage?.id ?? null

  const [prevTailId, setPrevTailId] = useState(null)
  const [seenTailId, setSeenTailId] = useState(null)
  const [isNearBottom, setIsNearBottom] = useState(true)
  const [lightboxIndex, setLightboxIndex] = useState(-1)

  const galleryImages = useMemo(() => {
    return messages
      .filter((m) => Boolean(m?.attachmentUrl))
      .map((m) => {
        const own =
          currentAccountId != null && m.senderId != null
            ? String(m.senderId) === String(currentAccountId)
            : Boolean(currentAccountType && m.senderType === currentAccountType)
        const roleLabel = m.senderType ? roleLabelMap[m.senderType] : ''
        const sender = own
          ? roleLabel || 'Bạn'
          : m.senderDisplayName || roleLabel || 'Người tham gia'
        const dateLabel = formatDateDividerLabel(m.createdAt)
        const timeLabel = formatTimeShort(m.createdAt)
        return {
          messageId: m.id,
          url: m.attachmentUrl,
          caption: m.body || '',
          sender,
          timestamp: [dateLabel, timeLabel].filter(Boolean).join(' · '),
        }
      })
  }, [messages, currentAccountId, currentAccountType, roleLabelMap])

  const openLightboxForMessage = (messageId) => {
    const idx = galleryImages.findIndex((item) => item.messageId === messageId)
    if (idx >= 0) {
      setLightboxIndex(idx)
    }
  }

  if (tailId !== prevTailId) {
    setPrevTailId(tailId)
    if (tailId == null) {
      setSeenTailId(null)
      setIsNearBottom(true)
    } else {
      const isInitialBatch = prevTailId == null
      if (isInitialBatch || checkIsOwnMessage(lastMessage) || isNearBottom) {
        setSeenTailId(tailId)
      }
    }
  }

  const hasNewUnread = Boolean(
    tailId != null &&
      seenTailId != null &&
      Number(tailId) > Number(seenTailId) &&
      !isNearBottom
  )

  useLayoutEffect(() => {
    const el = scrollContainerRef.current
    if (!el) return

    if (messages.length === 0) {
      scrollMetaRef.current.pendingOlder = null
      scrollMetaRef.current.scrolledTailId = null
      return
    }

    if (scrollMetaRef.current.pendingOlder) {
      const { prevScrollHeight, prevScrollTop } =
        scrollMetaRef.current.pendingOlder
      scrollMetaRef.current.pendingOlder = null
      const heightDelta = el.scrollHeight - prevScrollHeight
      el.scrollTop = prevScrollTop + Math.max(0, heightDelta)
      return
    }

    const currentTail = messages[messages.length - 1]
    const currentTailId = currentTail?.id ?? null

    if (scrollMetaRef.current.scrolledTailId == null) {
      scrollMetaRef.current.scrolledTailId = currentTailId
      el.scrollTop = el.scrollHeight
      return
    }

    if (currentTailId !== scrollMetaRef.current.scrolledTailId) {
      scrollMetaRef.current.scrolledTailId = currentTailId
      const isOwnLatest =
        currentAccountId != null && currentTail?.senderId != null
          ? String(currentTail.senderId) === String(currentAccountId)
          : Boolean(
              currentAccountType &&
                currentTail?.senderType === currentAccountType
            )

      if (isOwnLatest || isNearBottom) {
        const prefersReducedMotion =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        el.scrollTo({
          top: el.scrollHeight,
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
        })
      }
    }
  }, [messages, isNearBottom, currentAccountId, currentAccountType])

  const handleScroll = () => {
    const el = scrollContainerRef.current
    if (!el) return
    const distanceFromBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight
    const near = distanceFromBottom < NEAR_BOTTOM_THRESHOLD_PX
    setIsNearBottom(near)
    if (near && tailId != null) {
      setSeenTailId(tailId)
    }
  }

  const handleLoadOlderClick = async () => {
    const el = scrollContainerRef.current
    scrollMetaRef.current.pendingOlder = el
      ? {
          prevScrollHeight: el.scrollHeight,
          prevScrollTop: el.scrollTop,
        }
      : null

    await onLoadOlder?.()
  }

  const handleScrollToNewest = () => {
    const el = scrollContainerRef.current
    if (tailId != null) {
      setSeenTailId(tailId)
    }
    setIsNearBottom(true)
    if (el) {
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      el.scrollTo({
        top: el.scrollHeight,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      })
    }
  }

  return (
    <div className="relative flex-1 min-h-0">
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className={`h-[420px] overflow-y-auto px-4 sm:px-6 py-4 bg-white ${className}`.trim()}
      >
        {isLoadingInitial ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-sm text-neutral-500">
            <Loader2
              className="w-5 h-5 animate-spin text-primary-500"
              aria-hidden="true"
            />
            <span>Đang tải tin nhắn...</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center">
            <p className="text-sm text-neutral-500 max-w-sm">{emptyText}</p>
          </div>
        ) : (
          <div>
            {hasMoreOlder && (
              <div className="flex justify-center pb-4">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleLoadOlderClick}
                  disabled={isLoadingOlder}
                  leftIcon={
                    isLoadingOlder ? (
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : undefined
                  }
                >
                  {isLoadingOlder ? 'Đang tải...' : 'Tải tin nhắn cũ hơn'}
                </Button>
              </div>
            )}

            {messages.map((msg, index) => {
              const prevMsg = index > 0 ? messages[index - 1] : null
              const prevDateKey = getLocalDateKey(prevMsg?.createdAt)
              const currDateKey = getLocalDateKey(msg.createdAt)
              const showDateDivider = currDateKey && currDateKey !== prevDateKey

              const isGroupedWithPrev =
                !showDateDivider &&
                isSameSender(prevMsg, msg) &&
                isWithinFiveMinutes(prevMsg, msg)

              const isOwn = checkIsOwnMessage(msg)
              const roleLabel = msg.senderType
                ? roleLabelMap[msg.senderType]
                : ''
              const senderHeading = isOwn
                ? roleLabel || 'Bạn'
                : msg.senderDisplayName || roleLabel || 'Người tham gia'
              const senderSubRole =
                !isOwn && msg.senderDisplayName && roleLabel
                  ? ` · ${roleLabel}`
                  : ''

              const isLastOwnRead =
                showReadReceipt &&
                isOwn &&
                Boolean(msg.readAt) &&
                !messages
                  .slice(index + 1)
                  .some((m) => checkIsOwnMessage(m) && Boolean(m.readAt))

              const bookingRefNode =
                msg.bookingCode && typeof renderBookingRef === 'function'
                  ? renderBookingRef(msg, isOwn)
                  : null

              return (
                <div key={msg.id}>
                  {showDateDivider && (
                    <div
                      className={`flex items-center justify-center ${
                        index > 0 ? 'mt-5 mb-3' : 'mb-3'
                      }`}
                    >
                      <span className="text-[11px] font-medium text-neutral-500 px-2.5 py-0.5 bg-neutral-100 rounded-full tabular-nums">
                        {formatDateDividerLabel(msg.createdAt)}
                      </span>
                    </div>
                  )}

                  <div
                    className={`flex flex-col ${
                      isOwn ? 'items-end' : 'items-start'
                    } ${
                      showDateDivider ? 'mt-1' : isGroupedWithPrev ? 'mt-1' : 'mt-4'
                    }`}
                  >
                    {!isGroupedWithPrev && (
                      <span className="text-[11px] font-medium text-neutral-500 mb-1 px-0.5">
                        {senderHeading}
                        {senderSubRole}
                      </span>
                    )}

                    {(() => {
                      const hasImage = Boolean(msg.attachmentUrl)
                      const hasText = Boolean(msg.body && msg.body.trim())
                      const isImageOnly = hasImage && !hasText && !bookingRefNode

                      if (isImageOnly) {
                        return (
                          <button
                            type="button"
                            onClick={() => openLightboxForMessage(msg.id)}
                            className="group relative block max-w-[280px] sm:max-w-[320px] overflow-hidden rounded-2xl border border-black/8 bg-neutral-100 shadow-xs transition-all duration-200 hover:shadow-md cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
                            aria-label="Phóng to ảnh đính kèm"
                          >
                            <img
                              src={msg.attachmentUrl}
                              alt="Ảnh đính kèm trong tin nhắn"
                              loading="lazy"
                              onLoad={() => {
                                if (isNearBottom && scrollContainerRef.current) {
                                  scrollContainerRef.current.scrollTop =
                                    scrollContainerRef.current.scrollHeight
                                }
                              }}
                              className="block max-h-[280px] w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                            />
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 transition-colors duration-200 group-hover:bg-black/20">
                              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white opacity-0 scale-90 backdrop-blur-xs transition-all duration-200 group-hover:opacity-100 group-hover:scale-100">
                                <ZoomIn className="w-4 h-4" aria-hidden="true" />
                              </span>
                            </span>
                          </button>
                        )
                      }

                      if (hasImage) {
                        return (
                          <div
                            className={`max-w-[300px] sm:max-w-[340px] overflow-hidden rounded-2xl shadow-xs ${
                              isOwn
                                ? 'bg-primary-600 text-white'
                                : 'bg-neutral-100 text-ink border border-neutral-200/80'
                            }`}
                          >
                            {bookingRefNode && (
                              <div
                                className={`px-3.5 py-2 border-b text-xs ${
                                  isOwn
                                    ? 'border-white/20 text-white/95'
                                    : 'border-neutral-200 text-primary-600'
                                }`}
                              >
                                {bookingRefNode}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => openLightboxForMessage(msg.id)}
                              className="group relative block w-full overflow-hidden bg-black/5 cursor-zoom-in focus:outline-none"
                              aria-label="Phóng to ảnh đính kèm"
                            >
                              <img
                                src={msg.attachmentUrl}
                                alt="Ảnh đính kèm trong tin nhắn"
                                loading="lazy"
                                onLoad={() => {
                                  if (isNearBottom && scrollContainerRef.current) {
                                    scrollContainerRef.current.scrollTop =
                                      scrollContainerRef.current.scrollHeight
                                  }
                                }}
                                className="block max-h-[260px] w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                              />
                              <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 transition-colors duration-200 group-hover:bg-black/20">
                                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white opacity-0 scale-90 backdrop-blur-xs transition-all duration-200 group-hover:opacity-100 group-hover:scale-100">
                                  <ZoomIn className="w-4 h-4" aria-hidden="true" />
                                </span>
                              </span>
                            </button>
                            {hasText && (
                              <div className="px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words">
                                {msg.body}
                              </div>
                            )}
                          </div>
                        )
                      }

                      return (
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                            isOwn
                              ? 'bg-primary-600 text-white'
                              : 'bg-neutral-100 text-ink'
                          }`}
                        >
                          {bookingRefNode && (
                            <div
                              className={`mb-1.5 pb-1.5 border-b text-xs ${
                                isOwn
                                  ? 'border-white/20 text-white/95'
                                  : 'border-neutral-200 text-primary-600'
                              }`}
                            >
                              {bookingRefNode}
                            </div>
                          )}
                          {msg.body}
                        </div>
                      )
                    })()}

                    <div className="flex items-center gap-2 text-[11px] text-neutral-500 mt-1 px-0.5 tabular-nums">
                      <span>{formatTimeShort(msg.createdAt)}</span>
                      {isLastOwnRead && (
                        <span className="text-neutral-400">· Đã xem</span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {!isNearBottom && !isLoadingInitial && messages.length > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center z-10">
          <button
            type="button"
            onClick={handleScrollToNewest}
            title="Cuộn xuống tin nhắn mới nhất"
            aria-label="Cuộn xuống tin nhắn mới nhất"
            className="pointer-events-auto relative w-10 h-10 rounded-full bg-white border border-[#dce7f5] text-primary-600 shadow-[0_6px_18px_-4px_rgba(15,23,42,0.22)] hover:bg-[#f0f6ff] hover:border-primary-300 hover:scale-105 active:scale-95 transition-all flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30"
          >
            <ArrowDown className="w-5 h-5" strokeWidth={2.25} aria-hidden="true" />
            {hasNewUnread && (
              <span
                className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-red-500 ring-2 ring-white"
                aria-hidden="true"
              />
            )}
          </button>
        </div>
      )}

      <ImageLightbox
        isOpen={lightboxIndex >= 0}
        images={galleryImages}
        initialIndex={lightboxIndex}
        onClose={() => setLightboxIndex(-1)}
      />
    </div>
  )
}

export default ChatMessageList
