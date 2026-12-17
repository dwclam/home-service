import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bell,
  CalendarCheck,
  CheckCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  MessageSquare,
  Play,
  Star,
  Wallet,
  XCircle,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { useAuthStore } from '../auth/authStore'
import { subscribeChatEvents } from '../../lib/chatSocket'
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notificationApi'
import { notifyNavBadgesRefresh } from './useNavBadges'

const TYPE_META = {
  BOOKING_CREATED: {
    icon: CalendarCheck,
    tone: 'bg-primary-50 text-primary-600 border-primary-100',
  },
  BOOKING_ACCEPTED: {
    icon: CreditCard,
    tone: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  DEPOSIT_PAID: {
    icon: CheckCircle2,
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  BOOKING_STARTED: {
    icon: Play,
    tone: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  BOOKING_COMPLETED: {
    icon: CheckCircle2,
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  BOOKING_REJECTED: {
    icon: XCircle,
    tone: 'bg-rose-50 text-rose-600 border-rose-200',
  },
  BOOKING_CANCELLED: {
    icon: XCircle,
    tone: 'bg-rose-50 text-rose-600 border-rose-200',
  },
  BOOKING_EXPIRED: {
    icon: Clock,
    tone: 'bg-neutral-100 text-neutral-600 border-neutral-200',
  },
  REVIEW_RECEIVED: {
    icon: Star,
    tone: 'bg-amber-50 text-amber-600 border-amber-200',
  },
  COMPLAINT_REPLIED: {
    icon: MessageSquare,
    tone: 'bg-indigo-50 text-indigo-600 border-indigo-200',
  },
  COMPLAINT_RESOLVED: {
    icon: CheckCircle2,
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  REFUND_SETTLED: {
    icon: Wallet,
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
}

const formatRelativeTimeVi = (isoString) => {
  if (!isoString) return ''
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000))
  if (diffSec < 60) return 'Vừa xong'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} phút trước`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour} giờ trước`
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 7) return `${diffDay} ngày trước`
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

export const NotificationBell = ({ buttonClassName = '' }) => {
  const navigate = useNavigate()
  const { isAuthenticated, account } = useAuthStore()
  const accountId = account?.id ?? null

  const [isOpen, setIsOpen] = useState(false)
  const [filterMode, setFilterMode] = useState('ALL')
  const [items, setItems] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  const [isMarkingAll, setIsMarkingAll] = useState(false)

  const containerRef = useRef(null)

  const fetchFeed = useCallback(
    async ({ silent = false, mode = filterMode } = {}) => {
      if (!isAuthenticated || !accountId) return
      if (!silent) setIsLoading(true)
      try {
        const res = await getMyNotifications({
          unreadOnly: mode === 'UNREAD',
          page: 0,
          size: 15,
        })
        setItems(res.items)
        setUnreadCount(res.unreadCount)
      } catch {
        // Bỏ qua lỗi mạng thoáng qua
      } finally {
        if (!silent) setIsLoading(false)
      }
    },
    [isAuthenticated, accountId, filterMode]
  )

  // Nạp lần đầu khi đăng nhập (không dùng polling định kỳ)
  useEffect(() => {
    if (!isAuthenticated || !accountId) return undefined
    let isMounted = true
    getMyNotifications({ unreadOnly: false, page: 0, size: 15 })
      .then((res) => {
        if (!isMounted) return
        setItems(res.items)
        setUnreadCount(res.unreadCount)
      })
      .catch(() => {})
    return () => {
      isMounted = false
    }
  }, [isAuthenticated, accountId])

  // Nhận thông báo realtime qua STOMP /user/queue/notifications
  useEffect(() => {
    if (!isAuthenticated || !accountId) return undefined
    return subscribeChatEvents({
      onNotification: (event) => {
        const incoming = event?.notification
        if (!incoming?.id) return

        setItems((prev) => {
          if (prev.some((item) => item.id === incoming.id)) return prev
          return [incoming, ...prev].slice(0, 30)
        })
        setUnreadCount((prev) => prev + 1)
        notifyNavBadgesRefresh()

        toast(incoming.title || 'Bạn có thông báo mới', {
          icon: '🔔',
          duration: 4500,
        })
      },
      onReconnect: () => {
        fetchFeed({ silent: true })
      },
    })
  }, [isAuthenticated, accountId, fetchFeed])

  // Đóng dropdown khi bấm ra ngoài hoặc nhấn Escape
  useEffect(() => {
    if (!isOpen) return undefined
    const handlePointerDown = (event) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setIsOpen(false)
      }
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  if (!isAuthenticated || !accountId) {
    return null
  }

  const handleToggleOpen = () => {
    const nextOpen = !isOpen
    setIsOpen(nextOpen)
    if (nextOpen) {
      fetchFeed({ silent: items.length > 0, mode: filterMode })
    }
  }

  const handleSwitchMode = (nextMode) => {
    setFilterMode(nextMode)
    fetchFeed({ silent: false, mode: nextMode })
  }

  const handleItemClick = async (notification) => {
    setIsOpen(false)
    if (!notification.readAt) {
      setItems((prev) =>
        prev.map((item) =>
          item.id === notification.id
            ? { ...item, readAt: new Date().toISOString() }
            : item
        )
      )
      setUnreadCount((prev) => Math.max(0, prev - 1))
      try {
        const res = await markNotificationRead(notification.id)
        setUnreadCount(res.unreadCount)
      } catch {
        // Giữ trạng thái lạc quan
      }
    }
    if (notification.linkUrl) {
      navigate(notification.linkUrl)
    }
  }

  const handleMarkAllRead = async () => {
    if (isMarkingAll || unreadCount === 0) return
    setIsMarkingAll(true)
    try {
      await markAllNotificationsRead()
      const nowIso = new Date().toISOString()
      setItems((prev) =>
        filterMode === 'UNREAD'
          ? []
          : prev.map((item) => ({ ...item, readAt: item.readAt || nowIso }))
      )
      setUnreadCount(0)
    } catch {
      toast.error('Không thể cập nhật trạng thái thông báo.')
    } finally {
      setIsMarkingAll(false)
    }
  }

  const visibleItems =
    filterMode === 'UNREAD' ? items.filter((item) => !item.readAt) : items

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label={
          unreadCount > 0 ? `Thông báo (${unreadCount} chưa đọc)` : 'Thông báo'
        }
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        title="Thông báo"
        className={`relative inline-flex h-10 w-10 items-center justify-center rounded-[6px] border bg-white/90 transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.96] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20 ${
          unreadCount > 0 || isOpen
            ? 'border-primary-200 text-primary-600 bg-[#f4f8ff]'
            : 'border-[#dce7f5] text-neutral-700 hover:bg-[#f4f8ff] hover:text-primary-600 hover:border-primary-200'
        } ${buttonClassName}`.trim()}
      >
        <Bell className="w-[18px] h-[18px]" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold tabular-nums leading-none shadow-sm">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Trung tâm thông báo"
          className="absolute right-0 mt-2 w-[340px] sm:w-[390px] max-w-[calc(100vw-2rem)] rounded-xl border border-[#dce7f5] bg-white shadow-[0_20px_50px_-18px_rgba(15,23,42,0.25)] overflow-hidden z-50 font-sans"
        >
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-[#edf3fc] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-ink">Thông báo</h3>
              {unreadCount > 0 && (
                <span className="inline-flex items-center rounded-full bg-primary-50 border border-primary-100 px-2 py-0.5 text-[11px] font-bold text-primary-700 tabular-nums">
                  {unreadCount} mới
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={isMarkingAll}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:text-primary-700 disabled:opacity-50 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Đọc tất cả</span>
              </button>
            )}
          </div>

          {/* Filter pills */}
          <div className="px-4 py-2 border-b border-[#edf3fc] bg-[#fafcff] flex items-center gap-1.5">
            {[
              { key: 'ALL', label: 'Tất cả' },
              { key: 'UNREAD', label: 'Chưa đọc' },
            ].map((tab) => {
              const active = filterMode === tab.key
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => handleSwitchMode(tab.key)}
                  className={`h-7 px-3 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary-600 text-white'
                      : 'text-neutral-600 hover:bg-[#eef4fd] hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          {/* List */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-[#edf3fc]">
            {isLoading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-neutral-500">
                <Loader2 className="w-4 h-4 animate-spin text-primary-600" />
                <span>Đang tải thông báo...</span>
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="py-12 px-6 text-center space-y-1.5">
                <Bell
                  className="w-7 h-7 text-neutral-300 mx-auto"
                  aria-hidden="true"
                />
                <p className="text-sm font-semibold text-ink">
                  {filterMode === 'UNREAD'
                    ? 'Không còn thông báo chưa đọc'
                    : 'Chưa có thông báo nào'}
                </p>
                <p className="text-xs text-neutral-500">
                  Mọi cập nhật đơn đặt lịch, hoàn tiền và phản hồi hỗ trợ sẽ hiện ngay tại đây.
                </p>
              </div>
            ) : (
              visibleItems.map((notification) => {
                const meta = TYPE_META[notification.type] || {
                  icon: Bell,
                  tone: 'bg-neutral-50 text-neutral-600 border-neutral-200',
                }
                const Icon = meta.icon
                const isUnread = !notification.readAt

                return (
                  <button
                    key={notification.id}
                    type="button"
                    onClick={() => handleItemClick(notification)}
                    className={`w-full text-left px-4 py-3.5 flex items-start gap-3 transition-colors cursor-pointer ${
                      isUnread
                        ? 'bg-[#f4f8ff]/80 hover:bg-[#ebf3ff]'
                        : 'bg-white hover:bg-[#fafcff]'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${meta.tone}`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-xs leading-snug ${
                            isUnread
                              ? 'font-bold text-ink'
                              : 'font-semibold text-neutral-700'
                          }`}
                        >
                          {notification.title}
                        </p>
                        {isUnread && (
                          <span
                            className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary-600"
                            aria-label="Chưa đọc"
                          />
                        )}
                      </div>
                      <p className="text-xs text-neutral-600 leading-relaxed line-clamp-2">
                        {notification.body}
                      </p>
                      <p className="text-[11px] text-neutral-400 tabular-nums pt-0.5">
                        {formatRelativeTimeVi(notification.createdAt)}
                      </p>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default NotificationBell
