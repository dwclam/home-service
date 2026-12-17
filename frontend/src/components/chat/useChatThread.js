import { useCallback, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'

/**
 * Hợp nhất hai danh sách tin nhắn, loại bỏ trùng theo id và sắp xếp tăng dần theo id.
 * @param {Array<object>} existing
 * @param {Array<object>} incoming
 * @returns {Array<object>}
 */
const mergeAndSortMessages = (existing = [], incoming = []) => {
  const byId = new Map()
  for (const item of existing) {
    if (item && item.id != null) {
      byId.set(item.id, item)
    }
  }
  for (const item of incoming) {
    if (item && item.id != null) {
      byId.set(item.id, item)
    }
  }
  return Array.from(byId.values()).sort((a, b) => Number(a.id) - Number(b.id))
}

/**
 * Tìm id lớn nhất trong danh sách tin nhắn hoặc fallback từ giá trị hiện có.
 * @param {Array<object>} items
 * @param {number|string|null|undefined} responseLastId
 * @param {number|null} currentLastId
 * @returns {number|null}
 */
const resolveLatestMessageId = (
  items = [],
  responseLastId = null,
  currentLastId = null
) => {
  let maxId = currentLastId != null ? Number(currentLastId) : 0
  if (responseLastId != null && Number(responseLastId) > maxId) {
    maxId = Number(responseLastId)
  }
  for (const item of items) {
    if (item?.id != null && Number(item.id) > maxId) {
      maxId = Number(item.id)
    }
  }
  return maxId > 0 ? maxId : null
}

/**
 * Hook quản lý vòng đời một luồng hội thoại chat dùng chung, tương thích
 * MessagePageResponse & MessageResponse của Backend.
 *
 * Hỗ trợ:
 * - Reset state sạch khi threadKey thay đổi và chống stale response theo request sequence.
 * - Dedupe và sắp xếp tin nhắn tăng dần theo id.
 * - Tách bạch con trỏ lịch sử (hasMoreOlder / nextBeforeId) khỏi nhịp polling afterId.
 * - Polling tự động tạm dừng khi ẩn tab và poll ngay 1 nhịp khi quay lại tab.
 * - Chặn gửi đồng thời / validate độ dài 1..2000 ký tự.
 *
 * @param {object} options
 * @param {string|number|null|undefined} options.threadKey Khóa duy nhất định danh cuộc hội thoại (vd: `complaint:12`, `booking:45`).
 * @param {(params: { beforeId?: number, afterId?: number, limit: number }) => Promise<object>} options.fetchMessages Hàm tải trang tin nhắn (trả về MessagePageResponse).
 * @param {(payload: { body: string }) => Promise<object>} options.sendMessage Hàm gửi tin nhắn mới (trả về MessageResponse).
 * @param {boolean} [options.enabled=true] Bật/tắt tải dữ liệu và polling.
 * @param {number} [options.pollIntervalMs=5000] Chu kỳ polling tin mới (ms).
 * @param {number} [options.pageSize=30] Số lượng tin nhắn mỗi lần tải.
 * @param {(canSend: boolean) => void} [options.onCanSendChange] Callback khi cờ canSendMessage thay đổi trong quá trình polling (vd: true -> false).
 */
export const useChatThread = ({
  threadKey,
  fetchMessages,
  sendMessage,
  enabled = true,
  pollIntervalMs = 5000,
  pageSize = 30,
  onCanSendChange,
}) => {
  const isActive = Boolean(
    enabled && threadKey !== null && threadKey !== undefined && threadKey !== ''
  )
  const syncKey = `${isActive ? '1' : '0'}:${threadKey ?? ''}`

  const [prevSyncKey, setPrevSyncKey] = useState(syncKey)
  const [messages, setMessages] = useState([])
  const [canSendMessage, setCanSendMessage] = useState(false)
  const [hasMoreOlder, setHasMoreOlder] = useState(false)
  const [isLoadingInitial, setIsLoadingInitial] = useState(isActive)
  const [isLoadingOlder, setIsLoadingOlder] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey)
    setMessages([])
    setCanSendMessage(false)
    setHasMoreOlder(false)
    setIsLoadingOlder(false)
    setIsSending(false)
    setError('')
    setIsLoadingInitial(isActive)
  }

  const callbacksRef = useRef({ fetchMessages, sendMessage, onCanSendChange })
  useEffect(() => {
    callbacksRef.current = { fetchMessages, sendMessage, onCanSendChange }
  })

  const requestSeqRef = useRef(0)
  const nextBeforeIdRef = useRef(null)
  const lastMessageIdRef = useRef(null)
  const canSendRef = useRef(false)
  const inFlightPollRef = useRef(false)

  // Tải danh sách tin nhắn ban đầu khi threadKey/enabled/reloadTick đổi
  useEffect(() => {
    const seq = ++requestSeqRef.current
    nextBeforeIdRef.current = null
    lastMessageIdRef.current = null
    canSendRef.current = false
    inFlightPollRef.current = false

    if (!isActive) {
      return undefined
    }

    let isMounted = true

    callbacksRef.current
      .fetchMessages({ limit: pageSize })
      .then((res) => {
        if (!isMounted || requestSeqRef.current !== seq) return

        const items = Array.isArray(res?.items) ? res.items : []
        const nextCanSend = Boolean(res?.canSendMessage)

        setMessages(mergeAndSortMessages([], items))
        setHasMoreOlder(Boolean(res?.hasMore))
        nextBeforeIdRef.current = res?.nextBeforeId ?? null
        lastMessageIdRef.current = resolveLatestMessageId(
          items,
          res?.lastMessageId,
          null
        )
        canSendRef.current = nextCanSend
        setCanSendMessage(nextCanSend)
        setError('')
      })
      .catch((err) => {
        if (!isMounted || requestSeqRef.current !== seq) return
        setError(
          err?.response?.data?.message ||
            'Không thể tải lịch sử trò chuyện. Vui lòng thử lại.'
        )
      })
      .finally(() => {
        if (isMounted && requestSeqRef.current === seq) {
          setIsLoadingInitial(false)
        }
      })

    return () => {
      isMounted = false
    }
  }, [isActive, threadKey, pageSize, reloadTick])

  // Polling tin nhắn mới khi cuộc trò chuyện đang mở và tab đang hiển thị
  useEffect(() => {
    if (!isActive || !canSendMessage || isLoadingInitial) {
      return undefined
    }

    const runPoll = async () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState !== 'visible'
      ) {
        return
      }
      if (inFlightPollRef.current) return

      const seq = requestSeqRef.current
      inFlightPollRef.current = true

      try {
        const res = await callbacksRef.current.fetchMessages({
          afterId: lastMessageIdRef.current ?? undefined,
          limit: pageSize,
        })

        if (requestSeqRef.current !== seq) return

        const incoming = Array.isArray(res?.items) ? res.items : []
        if (incoming.length > 0) {
          setMessages((prev) => mergeAndSortMessages(prev, incoming))
        }

        lastMessageIdRef.current = resolveLatestMessageId(
          incoming,
          res?.lastMessageId,
          lastMessageIdRef.current
        )

        const prevCanSend = canSendRef.current
        const nextCanSend = Boolean(res?.canSendMessage)
        if (prevCanSend !== nextCanSend) {
          canSendRef.current = nextCanSend
          setCanSendMessage(nextCanSend)
          if (prevCanSend && !nextCanSend) {
            callbacksRef.current.onCanSendChange?.(false)
          } else {
            callbacksRef.current.onCanSendChange?.(nextCanSend)
          }
        }
      } catch {
        // Bỏ qua lỗi mạng thoáng qua trong lúc polling
      } finally {
        inFlightPollRef.current = false
      }
    }

    const intervalId = setInterval(runPoll, pollIntervalMs)

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        runPoll()
      }
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }

    return () => {
      clearInterval(intervalId)
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
    }
  }, [isActive, canSendMessage, isLoadingInitial, pollIntervalMs, pageSize])

  const loadOlder = useCallback(async () => {
    if (
      !isActive ||
      !hasMoreOlder ||
      !nextBeforeIdRef.current ||
      isLoadingOlder ||
      isLoadingInitial
    ) {
      return
    }

    const seq = requestSeqRef.current
    const cursorBeforeId = nextBeforeIdRef.current
    setIsLoadingOlder(true)

    try {
      const res = await callbacksRef.current.fetchMessages({
        beforeId: cursorBeforeId,
        limit: pageSize,
      })

      if (requestSeqRef.current !== seq) return

      const older = Array.isArray(res?.items) ? res.items : []
      if (older.length > 0) {
        setMessages((prev) => mergeAndSortMessages(prev, older))
      }

      setHasMoreOlder(Boolean(res?.hasMore))
      nextBeforeIdRef.current = res?.nextBeforeId ?? null
      lastMessageIdRef.current = resolveLatestMessageId(
        older,
        res?.lastMessageId,
        lastMessageIdRef.current
      )
    } catch (err) {
      if (requestSeqRef.current === seq) {
        toast.error(
          err?.response?.data?.message || 'Không thể tải tin nhắn cũ hơn.'
        )
      }
    } finally {
      if (requestSeqRef.current === seq) {
        setIsLoadingOlder(false)
      }
    }
  }, [isActive, hasMoreOlder, isLoadingOlder, isLoadingInitial, pageSize])

  const send = useCallback(
    async (rawInput) => {
      const rawBody =
        typeof rawInput === 'string' ? rawInput : rawInput?.body ?? ''
      const attachmentUrl =
        typeof rawInput === 'object' && rawInput?.attachmentUrl
          ? String(rawInput.attachmentUrl).trim()
          : undefined
      const trimmed = typeof rawBody === 'string' ? rawBody.trim() : ''

      if (!trimmed && !attachmentUrl) {
        return { ok: false, error: 'Nội dung tin nhắn không được để trống' }
      }
      if (trimmed.length > 2000) {
        return { ok: false, error: 'Nội dung tin nhắn tối đa 2000 ký tự' }
      }
      if (!isActive || isSending) {
        return { ok: false }
      }

      const seq = requestSeqRef.current
      setIsSending(true)

      try {
        const sent = await callbacksRef.current.sendMessage({
          body: trimmed,
          ...(attachmentUrl ? { attachmentUrl } : {}),
        })
        if (requestSeqRef.current !== seq) {
          return { ok: false }
        }

        if (sent && sent.id != null) {
          setMessages((prev) => mergeAndSortMessages(prev, [sent]))
          lastMessageIdRef.current = resolveLatestMessageId(
            [sent],
            sent.id,
            lastMessageIdRef.current
          )
        }
        return { ok: true, message: sent }
      } catch (err) {
        const message =
          err?.response?.data?.message || 'Không thể gửi tin nhắn lúc này.'
        toast.error(message)
        return { ok: false, error: message }
      } finally {
        if (requestSeqRef.current === seq) {
          setIsSending(false)
        }
      }
    },
    [isActive, isSending]
  )

  const appendExternalMessage = useCallback(
    (incomingMessage) => {
      if (!isActive || !incomingMessage || incomingMessage.id == null) return
      setMessages((prev) => mergeAndSortMessages(prev, [incomingMessage]))
      lastMessageIdRef.current = resolveLatestMessageId(
        [incomingMessage],
        incomingMessage.id,
        lastMessageIdRef.current
      )
    },
    [isActive]
  )

  const applyReadReceipt = useCallback(
    ({ readAt, ownAccountId } = {}) => {
      if (!isActive || !readAt || ownAccountId == null) return
      setMessages((prev) => {
        let changed = false
        const next = prev.map((msg) => {
          if (
            msg &&
            msg.readAt == null &&
            msg.senderId != null &&
            String(msg.senderId) === String(ownAccountId)
          ) {
            changed = true
            return { ...msg, readAt }
          }
          return msg
        })
        return changed ? next : prev
      })
    },
    [isActive]
  )

  const pollNow = useCallback(async () => {
    if (!isActive || isLoadingInitial || inFlightPollRef.current) return
    const seq = requestSeqRef.current
    inFlightPollRef.current = true
    try {
      const res = await callbacksRef.current.fetchMessages({
        afterId: lastMessageIdRef.current ?? undefined,
        limit: pageSize,
      })
      if (requestSeqRef.current !== seq) return

      const incoming = Array.isArray(res?.items) ? res.items : []
      if (incoming.length > 0) {
        setMessages((prev) => mergeAndSortMessages(prev, incoming))
      }
      lastMessageIdRef.current = resolveLatestMessageId(
        incoming,
        res?.lastMessageId,
        lastMessageIdRef.current
      )

      const prevCanSend = canSendRef.current
      const nextCanSend = Boolean(res?.canSendMessage)
      if (prevCanSend !== nextCanSend) {
        canSendRef.current = nextCanSend
        setCanSendMessage(nextCanSend)
        callbacksRef.current.onCanSendChange?.(nextCanSend)
      }
    } catch {
      // Bỏ qua lỗi mạng thoáng qua khi đồng bộ bù
    } finally {
      inFlightPollRef.current = false
    }
  }, [isActive, isLoadingInitial, pageSize])

  const reload = useCallback(() => {
    if (!isActive) return
    setIsLoadingInitial(true)
    setError('')
    setReloadTick((prev) => prev + 1)
  }, [isActive])

  return {
    messages,
    canSendMessage,
    hasMoreOlder,
    isLoadingInitial,
    isLoadingOlder,
    isSending,
    error,
    loadOlder,
    send,
    reload,
    appendExternalMessage,
    applyReadReceipt,
    pollNow,
  }
}

export default useChatThread
