import { useState } from 'react'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { Outlet, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  ClipboardList,
  Wrench,
  CalendarClock,
  Wallet,
  Star,
  MessageSquare,
  Store,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { useAuthStore } from '../features/auth/authStore'
import { logout } from '../features/auth/api'
import { clearCsrfToken } from '../lib/http'
import { broadcastAuthLogout } from '../lib/authBroadcast'
import { AccountMenu } from '../components/layout/AccountMenu'
import { ROLES } from '../constants/roles'
import { useUnreadChatCount } from '../features/chat/useUnreadChatCount'
import { useProviderNavBadges } from '../features/notifications/useNavBadges'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { getMyProviderProfile } from '../features/provider/api'
import { ProviderDashboardLayout } from '../features/provider/dashboard/ProviderDashboardLayout'

const profileKey = ['providerProfile']

export const ProviderLayout = () => {
  const accountId = useAuthStore(state => state.account?.id)
  return <ProviderWorkspace key={accountId} />
}

function ProviderWorkspace() {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 15_000, gcTime: 60_000, retry: false } },
  }))
  const profile = useQuery({
    queryKey: profileKey,
    queryFn: async () => (await getMyProviderProfile()).data,
    staleTime: Infinity,
  }, client)
  // null dùng ảnh đã lưu, chuỗi rỗng là bản xem trước khi gỡ ảnh.
  const [logoPreview, setLogoPreview] = useState(null)
  const navigate = useNavigate()
  const { account, clearAuth } = useAuthStore()
  const unreadChatCount = useUnreadChatCount(ROLES.PROVIDER)
  const providerBadges = useProviderNavBadges()

  const handleLogout = async () => {
    try {
      await logout()
    } catch (err) {
      console.warn('Logout network error, clearing session anyway:', err)
    } finally {
      clearCsrfToken()
      clearAuth()
      broadcastAuthLogout()
      toast.success('Đã đăng xuất tài khoản đối tác.')
      navigate('/provider/login')
    }
  }

  const menu = {
    overview: {
      to: '/provider',
      label: 'Tổng quan',
      icon: LayoutDashboard,
      end: true,
    },
    bookings: {
      to: '/provider/bookings',
      label: 'Đơn đặt lịch',
      icon: ClipboardList,
      badge: providerBadges.bookings,
    },
    services: {
      to: '/provider/services',
      label: 'Gói dịch vụ',
      icon: Wrench,
    },
    availability: {
      to: '/provider/availability',
      label: 'Lịch làm việc',
      icon: CalendarClock,
    },
    earnings: {
      to: '/provider/earnings',
      label: 'Thu nhập',
      icon: Wallet,
    },
    reviews: {
      to: '/provider/reviews',
      label: 'Đánh giá',
      icon: Star,
    },
    messages: {
      to: '/provider/messages',
      label: 'Tin nhắn',
      icon: MessageSquare,
      badge: unreadChatCount,
    },
    profile: {
      to: '/provider/profile',
      label: 'Hồ sơ cơ sở',
      icon: Store,
    },
  }

  const renderHeader = (menuButton) => (
    <header className="h-16 bg-white/90 backdrop-blur-md border-b border-[#e1ebf7] px-4 sm:px-6 lg:px-8 flex items-center justify-between sticky top-0 z-30">
      <div className="flex items-center gap-3">
        {menuButton}
        <span className="font-display font-bold text-lg text-ink">
          Cổng Đối Tác
        </span>
      </div>

      <div className="flex items-center gap-2.5">
        <NotificationBell />
        <AccountMenu
          account={account}
          avatarUrl={logoPreview ?? profile.data?.logoUrl}
          fallbackName="Nhà cung cấp"
          menuLinks={[
            { label: 'Hồ sơ cơ sở', to: '/provider/profile', icon: Store },
          ]}
          onLogout={handleLogout}
        />
      </div>
    </header>
  )

  return (
    <QueryClientProvider client={client}>
      <ProviderDashboardLayout items={menu} renderHeader={renderHeader}>
        <Outlet context={{
          profile,
          setLogoPreview,
          onProfileSaved: data => client.setQueryData(profileKey, data),
        }} />
      </ProviderDashboardLayout>
    </QueryClientProvider>
  )
}

export default ProviderLayout
