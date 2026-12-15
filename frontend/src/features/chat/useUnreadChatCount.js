import { useCallback, useEffect, useState } from 'react'

import { useAuthStore } from '../auth/authStore'
import { ROLES } from '../../constants/roles'
import { getCustomerConversations } from './customerChatApi'
import { getProviderConversations } from './providerChatApi'
import { subscribeChatEvents } from '../../lib/chatSocket'

const UNREAD_SYNC_EVENT = 'nestify:chat-unread-sync'

export const notifyUnreadChatSync = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(UNREAD_SYNC_EVENT))
  }
}

export const useUnreadChatCount = (role) => {
  const { isAuthenticated, account } = useAuthStore()
  const [unreadCount, setUnreadCount] = useState(0)

  const isEnabled =
    isAuthenticated &&
    Boolean(account?.id) &&
    account?.accountType === role &&
    (role === ROLES.CUSTOMER || role === ROLES.PROVIDER)

  const refreshUnread = useCallback(async () => {
    if (!isEnabled) {
      setUnreadCount(0)
      return
    }
    try {
      if (role === ROLES.CUSTOMER) {
        const res = await getCustomerConversations({
          unreadOnly: true,
          page: 0,
          size: 50,
        })
        const items = res?.items || []
        const total = items.reduce(
          (sum, item) => sum + Number(item?.unreadCount || 0),
          0
        )
        setUnreadCount(total)
      } else if (role === ROLES.PROVIDER) {
        const res = await getProviderConversations({
          unreadOnly: true,
          page: 0,
          size: 50,
        })
        const items = res?.pageData?.items || []
        const total = items.reduce(
          (sum, item) => sum + Number(item?.unreadCount || 0),
          0
        )
        setUnreadCount(total)
      }
    } catch {
      // Giữ nguyên số hiện tại nếu mất mạng thoáng qua
    }
  }, [isEnabled, role])

  useEffect(() => {
    if (!isEnabled) return undefined

    const initialTimer = setTimeout(() => {
      refreshUnread()
    }, 0)

    const unsubscribe = subscribeChatEvents({
      onMessage: (event) => {
        if (!event || event.conversationType !== 'PROVIDER' || !event.message) {
          return
        }
        const isFromSelf =
          account?.id != null &&
          event.message.senderId != null &&
          String(event.message.senderId) === String(account.id)
        if (!isFromSelf) {
          setUnreadCount((prev) => prev + 1)
          refreshUnread()
        }
      },
      onReadReceipt: (event) => {
        if (!event || event.conversationType !== 'PROVIDER') return
        const isSelfReader =
          account?.id != null &&
          event.readerAccountId != null &&
          String(event.readerAccountId) === String(account.id)
        if (isSelfReader) {
          refreshUnread()
        }
      },
      onReconnect: () => {
        refreshUnread()
      },
    })

    const handleManualSync = () => {
      refreshUnread()
    }

    const handleVisibility = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible'
      ) {
        refreshUnread()
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener(UNREAD_SYNC_EVENT, handleManualSync)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility)
    }

    return () => {
      clearTimeout(initialTimer)
      unsubscribe()
      if (typeof window !== 'undefined') {
        window.removeEventListener(UNREAD_SYNC_EVENT, handleManualSync)
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility)
      }
    }
  }, [isEnabled, account?.id, refreshUnread])

  return isEnabled ? unreadCount : 0
}
