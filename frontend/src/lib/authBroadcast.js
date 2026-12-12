/**
 * Cơ chế đồng bộ phiên đăng nhập đa tab an toàn với Refresh Token Rotation.
 *
 * Bảo mật:
 * - TUYỆT ĐỐI KHÔNG lưu accessToken, refreshToken hay mật khẩu vào localStorage,
 *   sessionStorage hoặc truyền qua BroadcastChannel.
 * - Chỉ truyền tín hiệu nhẹ (LOGIN với accountId/accountType, hoặc LOGOUT) và
 *   dùng Web Locks API để tuần tự hóa các lời gọi POST /api/auth/refresh giữa nhiều tab.
 */

const AUTH_CHANNEL_NAME = 'nestify_auth_sync'
const REFRESH_LOCK_NAME = 'nestify_auth_refresh'

const createTabId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

const TAB_ID = createTabId()

const postSyncMessage = (payload) => {
  if (typeof BroadcastChannel === 'undefined') return
  let channel = null
  try {
    channel = new BroadcastChannel(AUTH_CHANNEL_NAME)
    channel.postMessage({ ...payload, tabId: TAB_ID })
  } catch {
    // Trình duyệt hạn chế BroadcastChannel trong ngữ cảnh hiện tại
  } finally {
    try {
      channel?.close()
    } catch {
      // Bỏ qua lỗi khi đóng channel
    }
  }
}

/**
 * Phát tín hiệu đăng nhập thành công sang các tab khác (chỉ gửi accountId và accountType).
 * @param {{ accountId?: number|string|null, accountType?: string|null }} payload
 */
export const broadcastAuthLogin = ({ accountId = null, accountType = null } = {}) => {
  postSyncMessage({
    type: 'LOGIN',
    accountId,
    accountType,
  })
}

/**
 * Phát tín hiệu đăng xuất sang toàn bộ các tab khác.
 */
export const broadcastAuthLogout = () => {
  postSyncMessage({
    type: 'LOGOUT',
  })
}

/**
 * Đăng ký lắng nghe tín hiệu đồng bộ phiên từ các tab khác (tự động bỏ qua tín hiệu từ chính tab hiện tại).
 * @param {(message: { type: 'LOGIN'|'LOGOUT', accountId?: number|string|null, accountType?: string|null, tabId: string }) => void} listener
 * @returns {() => void} Hàm cleanup hủy đăng ký
 */
export const subscribeAuthSync = (listener) => {
  if (typeof BroadcastChannel === 'undefined' || typeof listener !== 'function') {
    return () => {}
  }

  let channel = null
  try {
    channel = new BroadcastChannel(AUTH_CHANNEL_NAME)
  } catch {
    return () => {}
  }

  const handleMessage = (event) => {
    const data = event?.data
    if (!data || data.tabId === TAB_ID) return
    listener(data)
  }

  channel.addEventListener('message', handleMessage)

  return () => {
    channel.removeEventListener('message', handleMessage)
    try {
      channel.close()
    } catch {
      // Bỏ qua lỗi khi đóng channel
    }
  }
}

/**
 * Tuần tự hóa lời gọi /api/auth/refresh giữa nhiều tab thông qua Web Locks API
 * để tránh kích hoạt Refresh Token Reuse Detection ở Backend.
 * @template T
 * @param {() => Promise<T>} task
 * @returns {Promise<T>}
 */
export const runWithRefreshLock = async (task) => {
  if (
    typeof navigator !== 'undefined' &&
    navigator.locks &&
    typeof navigator.locks.request === 'function'
  ) {
    return navigator.locks.request(REFRESH_LOCK_NAME, async () => task())
  }
  return task()
}
