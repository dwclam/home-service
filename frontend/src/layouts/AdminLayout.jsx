import { useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { NavLink, Outlet, matchPath, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  ClipboardList,
  CreditCard,
  RotateCcw,
  Wallet,
  LifeBuoy,
  Star,
  FileBarChart2,
  Layers,
  UserCheck,
  Users,
  Menu,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { useAuthStore } from '../features/auth/authStore'
import { logout } from '../features/auth/api'
import { clearCsrfToken } from '../lib/http'
import { broadcastAuthLogout } from '../lib/authBroadcast'
import { BrandLogo } from '../components/ui/BrandLogo'
import { AdminHeader } from '../components/layout/AdminHeader'
import { useAdminNavBadges } from '../features/notifications/useNavBadges'
import { useAdminQueries } from '../features/admin/dashboard/useAdminDashboard'

const NEW_SHELL_ROUTES = [
  '/admin/dashboard',
  '/admin/bookings',
  '/admin/bookings/:bookingId',
  '/admin/provider-applications',
  '/admin/complaints/*',
  '/admin/reviews',
  '/admin/payments',
  '/admin/payments/:paymentId',
  '/admin/refunds',
  '/admin/refunds/:refundId',
  '/admin/payouts/:payoutId?',
  '/admin/reports',
  '/admin/categories',
  '/admin/users',
]

export const AdminLayout = () => {
  const accountId = useAuthStore(state => state.account?.id)
  return <AdminWorkspace key={accountId} />
}

function AdminWorkspace() {
  const queries = useAdminQueries()
  return (
    <QueryClientProvider client={queries}>
      <AdminContent />
    </QueryClientProvider>
  )
}

function AdminContent() {
  const navigate = useNavigate()
  const { account, clearAuth } = useAuthStore()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const { pathname } = useLocation()
  const usesDashboardShell = NEW_SHELL_ROUTES.some((pattern) =>
    Boolean(matchPath(pattern, pathname))
  )
  const [pending, setPending] = useState(null)
  const badges = useAdminNavBadges(setPending)

  const handleLogout = async () => {
    setMobileMenuOpen(false)
    try {
      await logout()
    } catch (err) {
      console.warn('Logout network error, clearing session anyway:', err)
    } finally {
      clearCsrfToken()
      clearAuth()
      broadcastAuthLogout()
      toast.success('Đã đăng xuất tài khoản quản trị.')
      navigate('/admin/login')
    }
  }

  const navItems = [
    {
      to: '/admin/dashboard',
      label: 'Tổng quan',
      icon: LayoutDashboard,
    },
    {
      to: '/admin/bookings',
      label: 'Quản lý Đơn hàng',
      icon: ClipboardList,
      badge: badges.bookings,
    },
    {
      to: '/admin/payments',
      label: 'Đối soát giao dịch',
      icon: CreditCard,
      badge: badges.payments,
    },
    {
      to: '/admin/refunds',
      label: 'Hoàn tiền khách hàng',
      icon: RotateCcw,
      badge: badges.refunds,
    },
    {
      to: '/admin/payouts',
      label: 'Chi trả Nhà cung cấp',
      icon: Wallet,
      badge: badges.payouts,
    },
    {
      to: '/admin/complaints',
      label: 'Khiếu nại & Hỗ trợ',
      icon: LifeBuoy,
      badge: badges.complaints,
    },
    {
      to: '/admin/reviews',
      label: 'Kiểm duyệt đánh giá',
      icon: Star,
    },
    {
      to: '/admin/reports',
      label: 'Báo cáo & Xuất CSV',
      icon: FileBarChart2,
    },
    {
      to: '/admin/categories',
      label: 'Quản lý Danh mục',
      icon: Layers,
    },
    {
      to: '/admin/provider-applications',
      label: 'Duyệt hồ sơ NCC',
      icon: UserCheck,
      badge: badges.providerApplications,
    },
    {
      to: '/admin/users',
      label: 'Quản lý Người dùng',
      icon: Users,
    },
  ]

  const outletContext = { account, navItems, pending, onLogout: handleLogout }

  if (usesDashboardShell) {
    return <Outlet context={outletContext} />
  }

  const totalPendingCount = navItems.reduce(
    (sum, item) => sum + Number(item.badge || 0),
    0
  )

  return (
    <div className="min-h-screen nestify-page-bg flex font-sans overflow-x-clip">
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-white/90 backdrop-blur-md border-r border-[#e1ebf7] shrink-0">
        <div className="h-16 flex items-center justify-between px-6 border-b border-[#edf3fc]">
          <BrandLogo size="sm" to="/admin/dashboard" />
          <span className="text-xs font-semibold text-primary-600">
            Quản trị
          </span>
        </div>

        <nav className="flex-1 px-3.5 py-5 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon
            const badgeCount = Number(item.badge || 0)
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-colors ${
                    isActive
                      ? 'bg-[#f0f6ff] text-primary-700 font-bold ring-1 ring-[#d9e7fb]'
                      : badgeCount > 0
                        ? 'text-ink font-bold hover:bg-[#f4f8ff] hover:text-primary-700'
                        : 'text-neutral-700 font-medium hover:bg-[#f8fbff] hover:text-primary-700'
                  }`
                }
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    badgeCount > 0 ? 'text-primary-600' : ''
                  }`}
                />
                <span className="flex-1 truncate">{item.label}</span>
                {badgeCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold tabular-nums shrink-0 shadow-[0_2px_6px_rgba(220,38,38,0.3)]">
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </span>
                )}
              </NavLink>
            )
          })}
        </nav>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <AdminHeader account={account} onLogout={handleLogout}>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden relative p-2 rounded-xl border border-[#dce7f5] text-neutral-600 hover:bg-[#f4f8ff] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
            aria-label="Mở menu quản trị"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            {totalPendingCount > 0 && !mobileMenuOpen && (
              <span className="absolute -top-1.5 -right-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold tabular-nums">
                {totalPendingCount > 99 ? '99+' : totalPendingCount}
              </span>
            )}
          </button>
        </AdminHeader>

        {mobileMenuOpen && (
          <div className="lg:hidden bg-white border-b border-[#e1ebf7] px-4 py-3 space-y-1 font-sans">
            {navItems.map((item) => {
              const Icon = item.icon
              const badgeCount = Number(item.badge || 0)
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-colors ${
                      isActive
                        ? 'bg-[#f0f6ff] text-primary-700 font-bold'
                        : badgeCount > 0
                          ? 'text-ink font-bold hover:bg-[#f4f8ff]'
                          : 'text-neutral-700 font-medium hover:bg-[#f8fbff]'
                    }`
                  }
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      badgeCount > 0 ? 'text-primary-600' : ''
                    }`}
                  />
                  <span className="flex-1 truncate">{item.label}</span>
                  {badgeCount > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold tabular-nums shrink-0">
                      {badgeCount > 99 ? '99+' : badgeCount}
                    </span>
                  )}
                </NavLink>
              )
            })}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
          <Outlet context={outletContext} />
        </main>
      </div>
    </div>
  )
}

export default AdminLayout
