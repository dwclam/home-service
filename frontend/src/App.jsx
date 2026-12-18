import { useEffect } from 'react'
import { RouterProvider } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'

import { router } from './app/router'
import { useAuthStore } from './features/auth/authStore'
import { useFavoriteStore } from './features/favorites/favoriteStore'
import { ROLES } from './constants/roles'
import { http, clearCsrfToken } from './lib/http'
import { runWithRefreshLock, subscribeAuthSync } from './lib/authBroadcast'
import { connectChatSocket, disconnectChatSocket } from './lib/chatSocket'
import './App.css'

// Singleton promise ở cấp module tránh bắn 2 request /auth/refresh song song dưới <StrictMode>
let bootstrapAuthPromise = null

function App() {
  const { isAuthenticated, accessToken, account, setAuth, setInitialized, clearAuth } =
    useAuthStore()
  const loadFavorites = useFavoriteStore((s) => s.loadFavorites)
  const resetFavorites = useFavoriteStore((s) => s.resetFavorites)

  useEffect(() => {
    let isMounted = true

    if (!bootstrapAuthPromise) {
      bootstrapAuthPromise = runWithRefreshLock(() =>
        http.post('/auth/refresh', null, {
          _skipRefresh: true, // Tránh retry loop nếu cookie không hợp lệ
        })
      )
    }

    const bootstrapAuth = async () => {
      try {
        const response = await bootstrapAuthPromise

        if (isMounted && response?.data?.accessToken) {
          setAuth({
            account: response.data.account,
            accessToken: response.data.accessToken,
          })
        } else if (isMounted) {
          clearAuth()
        }
      } catch {
        // Chưa đăng nhập hoặc cookie refresh hết hạn/thu hồi -> xóa sạch state auth
        if (isMounted) {
          clearAuth()
        }
      } finally {
        // Đánh dấu hoàn tất quá trình khởi tạo ứng dụng
        if (isMounted) {
          setInitialized(true)
        }
      }
    }

    bootstrapAuth()

    return () => {
      isMounted = false
    }
  }, [setAuth, setInitialized, clearAuth])

  // Đồng bộ phiên đăng nhập / đăng xuất giữa các tab qua BroadcastChannel & Web Locks
  useEffect(() => {
    let isMounted = true
    let pendingResync = false
    let resyncInFlight = false

    const performResync = async () => {
      if (!pendingResync || resyncInFlight || !isMounted) return
      if (
        typeof document !== 'undefined' &&
        document.visibilityState !== 'visible'
      ) {
        return
      }

      pendingResync = false
      resyncInFlight = true
      try {
        const response = await runWithRefreshLock(() =>
          http.post('/auth/refresh', null, { _skipRefresh: true })
        )
        if (!isMounted) return
        if (response?.data?.accessToken) {
          setAuth({
            account: response.data.account,
            accessToken: response.data.accessToken,
          })
        } else {
          clearAuth()
        }
      } catch {
        if (isMounted) {
          clearAuth()
        }
      } finally {
        resyncInFlight = false
      }
    }

    const unsubscribe = subscribeAuthSync((message) => {
      if (!isMounted || !message?.type) return

      if (message.type === 'LOGOUT') {
        pendingResync = false
        clearCsrfToken()
        clearAuth()
        disconnectChatSocket()
        return
      }

      if (message.type === 'LOGIN') {
        const currentAccount = useAuthStore.getState().account
        const isSameSession =
          Boolean(currentAccount) &&
          String(currentAccount.id) === String(message.accountId) &&
          currentAccount.accountType === message.accountType

        if (isSameSession) return

        clearCsrfToken()
        clearAuth()
        disconnectChatSocket()
        pendingResync = true

        if (
          typeof document === 'undefined' ||
          document.visibilityState === 'visible'
        ) {
          performResync()
        }
      }
    })

    const handleTabActive = () => {
      if (
        typeof document === 'undefined' ||
        document.visibilityState === 'visible'
      ) {
        performResync()
      }
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleTabActive)
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleTabActive)
    }

    return () => {
      isMounted = false
      unsubscribe()
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleTabActive)
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleTabActive)
      }
    }
  }, [setAuth, clearAuth])

  // Duy trì 1 kết nối WebSocket STOMP duy nhất khi người dùng đăng nhập, tự ngắt khi đăng xuất
  useEffect(() => {
    if (isAuthenticated && accessToken) {
      connectChatSocket()
    } else {
      disconnectChatSocket()
    }
  }, [isAuthenticated, accessToken])

  // Tải danh sách ID dịch vụ & thợ yêu thích 1 lần khi đăng nhập vai trò Khách hàng
  useEffect(() => {
    if (
      isAuthenticated &&
      accessToken &&
      account?.id &&
      account?.accountType === ROLES.CUSTOMER
    ) {
      loadFavorites(account.id)
    } else {
      resetFavorites()
    }
  }, [
    isAuthenticated,
    accessToken,
    account?.id,
    account?.accountType,
    loadFavorites,
    resetFavorites,
  ])

  return (
    <>
      <RouterProvider router={router} />
      <Toaster
        position="bottom-right"
        toastOptions={{
          duration: 3500,
          style: {
            fontFamily: 'Be Vietnam Pro, system-ui, sans-serif',
            fontSize: '14px',
            borderRadius: '8px',
          },
        }}
      />
    </>
  )
}

export default App
