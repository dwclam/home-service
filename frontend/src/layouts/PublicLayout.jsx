import { useState } from 'react'
import { Link, Navigate, Outlet, useNavigate } from 'react-router-dom'
import {
  Menu,
  X,
  LogOut,
  Loader2,
  User,
  MapPin,
  ClipboardList,
  Receipt,
  MessageCircle,
  LifeBuoy,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { useAuthStore } from '../features/auth/authStore'
import { logout } from '../features/auth/api'
import { clearCsrfToken } from '../lib/http'
import { broadcastAuthLogout } from '../lib/authBroadcast'
import { ROLES, ROLE_DEFAULT_ROUTES } from '../constants/roles'
import { BrandLogo } from '../components/ui/BrandLogo'
import { AccountMenu } from '../components/layout/AccountMenu'
import { ScrollToTop } from '../components/ui/ScrollToTop'
import { useUnreadChatCount } from '../features/chat/useUnreadChatCount'

const navLinks = [
  { label: 'Dịch vụ', to: '/services' },
  { label: 'Cách hoạt động', href: '/#how-it-works' },
]

const footerGroups = [
  {
    title: 'Dịch vụ',
    links: [
      { label: 'Khám phá dịch vụ', to: '/services' },
      { label: 'Cách hoạt động', href: '/#how-it-works' },
    ],
  },
  {
    title: 'Đối tác',
    links: [
      { label: 'Đăng ký làm Đối tác', to: '/provider/apply' },
      { label: 'Đăng nhập Đối tác', to: '/provider/login' },
    ],
  },
]

function Header() {
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)

  const { isAuthenticated, account, clearAuth } = useAuthStore()
  const unreadChatCount = useUnreadChatCount(ROLES.CUSTOMER)

  const handleLogout = async () => {
    setMenuOpen(false)
    try {
      await logout()
    } catch (err) {
      console.warn('Logout network error, clearing local session anyway:', err)
    } finally {
      clearCsrfToken()
      clearAuth()
      broadcastAuthLogout()
      toast.success('Đã đăng xuất tài khoản.')
      navigate('/')
    }
  }

  const initialLetter = (account?.displayName || account?.email || 'U')
    .trim()
    .charAt(0)
    .toUpperCase()

  const accountMenuLinks = isAuthenticated
    ? [
        {
          label: 'Hồ sơ cá nhân',
          to: '/customer/profile',
          icon: User,
        },
        {
          label: 'Sổ địa chỉ',
          to: '/customer/addresses',
          icon: MapPin,
        },
        {
          label: 'Đơn đặt của tôi',
          to: '/customer/bookings',
          icon: ClipboardList,
        },
        {
          label: 'Lịch sử thanh toán',
          to: '/customer/payments',
          icon: Receipt,
        },
        {
          label: 'Tin nhắn',
          to: '/customer/messages',
          icon: MessageCircle,
          badge: unreadChatCount,
        },
        {
          label: 'Hỗ trợ & Khiếu nại',
          to: '/customer/complaints',
          icon: LifeBuoy,
        },
      ]
    : []

  return (
    <header id="top" className="sticky top-0 z-40 border-b border-neutral-200 bg-white/95 backdrop-blur">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-3">
          <div className="flex items-center gap-10">
            <BrandLogo size="md" />
            <nav aria-label="Điều hướng chính" className="hidden items-center gap-7 lg:flex">
              {navLinks.map(({ label, href, to }) =>
                to ? (
                  <Link
                    key={label}
                    to={to}
                    className="text-sm font-medium font-sans text-neutral-700 transition-colors hover:text-primary-600"
                  >
                    {label}
                  </Link>
                ) : (
                  <a
                    key={label}
                    href={href}
                    className="text-sm font-medium font-sans text-neutral-700 transition-colors hover:text-primary-600"
                  >
                    {label}
                  </a>
                )
              )}
            </nav>
          </div>

          <div className="hidden items-center gap-3 sm:flex font-sans">
            {!isAuthenticated && (
              <Link
                to="/provider/apply"
                className="inline-flex h-9 items-center rounded-md bg-primary-50 px-3.5 text-xs font-medium text-ink hover:bg-primary-100 transition-colors"
              >
                Trở thành nhà cung cấp
              </Link>
            )}

            {!isAuthenticated ? (
              <>
                <Link
                  to="/login"
                  className="inline-flex h-10 items-center px-3.5 text-sm font-medium text-neutral-700 hover:text-primary-600 transition-colors"
                >
                  Đăng nhập
                </Link>

                <Link
                  to="/register"
                  className="inline-flex h-10 items-center justify-center rounded-md bg-primary-500 px-4 text-[14px] font-medium text-white shadow-sm hover:bg-primary-600 active:bg-primary-700 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25"
                >
                  Đăng ký
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/customer/messages"
                  aria-label={
                    unreadChatCount > 0
                      ? `Tin nhắn (${unreadChatCount} chưa đọc)`
                      : 'Tin nhắn'
                  }
                  title="Tin nhắn"
                  className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 text-neutral-700 hover:bg-neutral-100 hover:text-ink transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
                >
                  <MessageCircle className="w-[18px] h-[18px]" aria-hidden="true" />
                  {unreadChatCount > 0 && (
                    <span className="absolute -top-1 -right-1 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold tabular-nums leading-none">
                      {unreadChatCount > 99 ? '99+' : unreadChatCount}
                    </span>
                  )}
                </Link>
                <AccountMenu
                  account={account}
                  fallbackName="Khách hàng"
                  menuLinks={accountMenuLinks}
                  onLogout={handleLogout}
                />
              </>
            )}
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            {isAuthenticated && (
              <Link
                to="/customer/messages"
                aria-label={
                  unreadChatCount > 0
                    ? `Tin nhắn (${unreadChatCount} chưa đọc)`
                    : 'Tin nhắn'
                }
                className="relative flex h-10 w-10 items-center justify-center rounded-md border border-neutral-200 text-neutral-700 hover:bg-neutral-50 sm:hidden"
              >
                <MessageCircle className="w-[18px] h-[18px]" aria-hidden="true" />
                {unreadChatCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold tabular-nums leading-none">
                    {unreadChatCount > 99 ? '99+' : unreadChatCount}
                  </span>
                )}
              </Link>
            )}
            <button
              type="button"
              className="flex h-10 w-10 items-center justify-center rounded-md border border-neutral-200 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
              aria-label={menuOpen ? 'Đóng menu' : 'Mở menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav
            aria-label="Điều hướng di động"
            className="flex flex-col gap-1 border-t border-neutral-200 py-3 lg:hidden font-sans"
          >
            {navLinks.map(({ label, href, to }) =>
              to ? (
                <Link
                  key={label}
                  to={to}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-md px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  {label}
                </Link>
              ) : (
                <a
                  key={label}
                  href={href}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-md px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  {label}
                </a>
              )
            )}

            {!isAuthenticated && (
              <Link
                to="/provider/apply"
                onClick={() => setMenuOpen(false)}
                className="rounded-md px-3 py-2 text-sm font-medium text-primary-600 hover:bg-neutral-50"
              >
                Trở thành nhà cung cấp
              </Link>
            )}

            <div className="pt-2 mt-2 border-t border-neutral-200 flex flex-col gap-2">
              {!isAuthenticated ? (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMenuOpen(false)}
                    className="inline-flex h-10 w-full items-center justify-center rounded-md border border-neutral-200 bg-white px-4 text-[14px] font-medium text-ink shadow-xs hover:bg-neutral-50 active:bg-neutral-100 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-neutral-200"
                  >
                    Đăng nhập
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMenuOpen(false)}
                    className="inline-flex h-10 w-full items-center justify-center rounded-md bg-primary-500 px-4 text-[14px] font-medium text-white shadow-sm hover:bg-primary-600 active:bg-primary-700 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25"
                  >
                    Đăng ký tài khoản
                  </Link>
                </>
              ) : (
                <div className="space-y-2">
                  <div className="px-3 py-2 bg-neutral-50 rounded-md flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-primary-500 text-white font-semibold text-xs flex items-center justify-center shrink-0">
                      {initialLetter}
                    </div>
                    <div className="truncate">
                      <p className="text-sm font-medium text-ink truncate">
                        {account?.displayName}
                      </p>
                      <p className="text-xs text-neutral-500 truncate">{account?.email}</p>
                    </div>
                  </div>

                  {accountMenuLinks.map((item) => {
                    const Icon = item.icon
                    const badgeCount = Number(item.badge || 0)
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => setMenuOpen(false)}
                        className="w-full flex items-center justify-center gap-2 h-10 rounded-md bg-neutral-100 text-neutral-800 text-sm font-medium hover:bg-neutral-200 transition-colors"
                      >
                        {Icon && <Icon className="w-4 h-4 text-primary-600" />}
                        <span>{item.label}</span>
                        {badgeCount > 0 && (
                          <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-semibold tabular-nums">
                            {badgeCount > 99 ? '99+' : badgeCount}
                          </span>
                        )}
                      </Link>
                    )
                  })}

                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center justify-center gap-2 h-10 rounded-md bg-red-50 text-red-600 text-sm font-medium hover:bg-red-100 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    Đăng xuất
                  </button>
                </div>
              )}
            </div>
          </nav>
        )}
      </div>
    </header>
  )
}

function Footer() {
  const { isAuthenticated, account } = useAuthStore()
  const isCustomer = isAuthenticated && account?.accountType === ROLES.CUSTOMER
  const visibleFooterGroups = isCustomer
    ? footerGroups.filter((group) => group.title !== 'Đối tác')
    : footerGroups

  return (
    <footer id="footer" className="border-t border-neutral-200 bg-neutral-50 font-sans">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div
          className={`grid gap-8 ${
            isCustomer ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 md:grid-cols-4'
          }`}
        >
          <div className={isCustomer ? 'sm:col-span-2' : 'col-span-2'}>
            <BrandLogo size="md" />
            <p className="mb-5 mt-4 max-w-xs text-sm leading-relaxed text-neutral-500">
              Nền tảng kết nối khách hàng với nhà cung cấp dịch vụ gia đình uy tín hàng đầu Việt Nam.
            </p>
          </div>

          {visibleFooterGroups.map((group) => (
            <div key={group.title}>
              <h3 className="mb-4 text-sm font-semibold text-ink">{group.title}</h3>
              <ul className="space-y-3">
                {group.links.map(({ label, href, to }) => (
                  <li key={label}>
                    {to ? (
                      <Link
                        to={to}
                        className="text-sm text-neutral-500 hover:text-primary-600 transition-colors"
                      >
                        {label}
                      </Link>
                    ) : (
                      <a
                        href={href}
                        className="text-sm text-neutral-500 hover:text-primary-600 transition-colors"
                      >
                        {label}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 border-t border-neutral-200 pt-8">
          <p className="text-sm text-neutral-500">© 2026 Nestify. Bảo lưu mọi quyền.</p>
        </div>
      </div>
    </footer>
  )
}

export const PublicLayout = ({ children }) => {
  const { isAuthenticated, isInitialized, account } = useAuthStore()

  if (!isInitialized) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 font-sans">
        <Loader2 className="w-8 h-8 text-primary-500 animate-spin mb-3" />
        <p className="text-sm font-medium text-neutral-500">Đang tải...</p>
      </div>
    )
  }

  if (
    isAuthenticated &&
    account?.accountType &&
    account.accountType !== ROLES.CUSTOMER
  ) {
    return (
      <Navigate
        to={ROLE_DEFAULT_ROUTES[account.accountType] || '/provider'}
        replace
      />
    )
  }

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <ScrollToTop />
      <Header />
      <main className="flex-1 flex flex-col">{children || <Outlet />}</main>
      <Footer />
    </div>
  )
}

export default PublicLayout
