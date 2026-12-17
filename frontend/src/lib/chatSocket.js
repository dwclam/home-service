import { Client } from '@stomp/stompjs'
import { useAuthStore } from '../features/auth/authStore'
import { http } from './http'

/**
 * Kết nối WebSocket / STOMP singleton dùng chung toàn ứng dụng Nestify
 * cho cả Chat Khách–NCC (PROVIDER: UC13/UC24) và Chat Hỗ trợ (SUPPORT: UC39/UC33).
 *
 * Bảo mật theo StompJwtAuthChannelInterceptor.java:
 * - Native WebSocket tại `/ws` (không dùng SockJS).
 * - Gửi Access JWT trong STOMP native header `Authorization: Bearer <token>` (KHÔNG đưa lên URL).
 * - Chỉ đăng ký 2 user queue riêng tư: `/user/queue/messages` và `/user/queue/read-receipts`.
 * - Mọi thao tác ghi (gửi tin / đánh dấu đã đọc) đi qua REST API.
 */

const messageListeners = new Set()
const readReceiptListeners = new Set()
const notificationListeners = new Set()
const reconnectListeners = new Set()
const connectionListeners = new Set()

let stompClient = null
let isConnected = false
let hasConnectedOnce = false
let refreshInFlight = null

const resolveBrokerUrl = () => {
  const explicitWsUrl = import.meta.env.VITE_WS_URL
  if (explicitWsUrl) return explicitWsUrl

  const apiUrl = import.meta.env.VITE_API_URL
  if (apiUrl && /^https?:\/\//i.test(apiUrl)) {
    try {
      const parsed = new URL(apiUrl)
      const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:'
      return `${wsProtocol}//${parsed.host}/ws`
    } catch {
      // Fallback sang window.location bên dưới
    }
  }

  if (typeof window === 'undefined') {
    return 'ws://localhost:8080/ws'
  }
  const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${wsProtocol}//${window.location.host}/ws`
}

const notifyConnectionState = (connected) => {
  if (isConnected === connected) return
  isConnected = connected
  connectionListeners.forEach((listener) => {
    try {
      listener(connected)
    } catch (err) {
      console.warn('ChatSocket connection listener error:', err)
    }
  })
}

const refreshAccessTokenForSocket = async () => {
  if (refreshInFlight) return refreshInFlight
  refreshInFlight = http
    .post('/auth/refresh', null, { _skipRefresh: true })
    .then(({ data }) => {
      const newToken = data?.accessToken
      if (newToken) {
        if (data?.account) {
          useAuthStore.getState().setAuth({
            account: data.account,
            accessToken: newToken,
          })
        } else {
          useAuthStore.getState().setAccessToken(newToken)
        }
        return newToken
      }
      return null
    })
    .catch(() => null)
    .finally(() => {
      refreshInFlight = null
    })
  return refreshInFlight
}

const createClient = () => {
  const client = new Client({
    brokerURL: resolveBrokerUrl(),
    reconnectDelay: 4000,
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    debug: () => {},

    beforeConnect: async () => {
      let token = useAuthStore.getState().accessToken
      if (!token) {
        token = await refreshAccessTokenForSocket()
      }
      if (!token) {
        client.deactivate()
        return
      }
      client.connectHeaders = {
        Authorization: `Bearer ${token}`,
      }
    },

    onConnect: () => {
      notifyConnectionState(true)

      client.subscribe('/user/queue/messages', (frame) => {
        try {
          const event = JSON.parse(frame.body)
          messageListeners.forEach((listener) => {
            try {
              listener(event)
            } catch (err) {
              console.warn('ChatSocket message listener error:', err)
            }
          })
        } catch (err) {
          console.warn('Không thể parse STOMP message payload:', err)
        }
      })

      client.subscribe('/user/queue/read-receipts', (frame) => {
        try {
          const event = JSON.parse(frame.body)
          readReceiptListeners.forEach((listener) => {
            try {
              listener(event)
            } catch (err) {
              console.warn('ChatSocket read-receipt listener error:', err)
            }
          })
        } catch (err) {
          console.warn('Không thể parse STOMP read-receipt payload:', err)
        }
      })

      client.subscribe('/user/queue/notifications', (frame) => {
        try {
          const event = JSON.parse(frame.body)
          notificationListeners.forEach((listener) => {
            try {
              listener(event)
            } catch (err) {
              console.warn('ChatSocket notification listener error:', err)
            }
          })
        } catch (err) {
          console.warn('Không thể parse STOMP notification payload:', err)
        }
      })

      if (hasConnectedOnce) {
        reconnectListeners.forEach((listener) => {
          try {
            listener()
          } catch (err) {
            console.warn('ChatSocket reconnect listener error:', err)
          }
        })
      }
      hasConnectedOnce = true
    },

    onDisconnect: () => {
      notifyConnectionState(false)
    },

    onWebSocketClose: () => {
      notifyConnectionState(false)
    },

    onStompError: async () => {
      notifyConnectionState(false)
      // Có thể do Access JWT hết hạn -> làm mới để nhịp reconnect tiếp theo dùng token mới
      if (useAuthStore.getState().isAuthenticated) {
        await refreshAccessTokenForSocket()
      }
    },
  })

  return client
}

/**
 * Kích hoạt kết nối WebSocket STOMP khi người dùng đã đăng nhập.
 */
export const connectChatSocket = () => {
  const { isAuthenticated, accessToken } = useAuthStore.getState()
  if (!isAuthenticated || !accessToken) return

  if (!stompClient) {
    stompClient = createClient()
  }

  if (!stompClient.active) {
    stompClient.activate()
  }
}

/**
 * Đóng kết nối WebSocket STOMP khi người dùng đăng xuất hoặc hết phiên.
 */
export const disconnectChatSocket = async () => {
  hasConnectedOnce = false
  notifyConnectionState(false)
  if (stompClient) {
    const clientToStop = stompClient
    stompClient = null
    try {
      await clientToStop.deactivate()
    } catch {
      // Bỏ qua lỗi khi đóng socket
    }
  }
}

/**
 * Trạng thái kết nối WebSocket hiện tại.
 */
export const isChatSocketConnected = () => isConnected

/**
 * Đăng ký lắng nghe sự kiện chat realtime (trả về hàm cleanup hủy đăng ký).
 * @param {object} handlers
 * @param {(event: object) => void} [handlers.onMessage]
 * @param {(event: object) => void} [handlers.onReadReceipt]
 * @param {() => void} [handlers.onReconnect]
 * @param {(connected: boolean) => void} [handlers.onConnectionChange]
 */
export const subscribeChatEvents = ({
  onMessage,
  onReadReceipt,
  onNotification,
  onReconnect,
  onConnectionChange,
} = {}) => {
  if (onMessage) messageListeners.add(onMessage)
  if (onReadReceipt) readReceiptListeners.add(onReadReceipt)
  if (onNotification) notificationListeners.add(onNotification)
  if (onReconnect) reconnectListeners.add(onReconnect)
  if (onConnectionChange) connectionListeners.add(onConnectionChange)

  return () => {
    if (onMessage) messageListeners.delete(onMessage)
    if (onReadReceipt) readReceiptListeners.delete(onReadReceipt)
    if (onNotification) notificationListeners.delete(onNotification)
    if (onReconnect) reconnectListeners.delete(onReconnect)
    if (onConnectionChange) connectionListeners.delete(onConnectionChange)
  }
}
