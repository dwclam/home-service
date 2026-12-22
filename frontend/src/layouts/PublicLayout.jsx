import { useEffect, useState } from 'react'
import { Link, Navigate, Outlet, matchPath, useLocation, useNavigate } from 'react-router-dom'
import {
  Menu,
  X,
  LogOut,
  Loader2,
  User,
  MapPin,
  ClipboardList,
  Heart,
  Receipt,
  MessageCircle,
  LifeBuoy,
  Phone,
  Mail,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { useAuthStore } from '../features/auth/authStore'
import { logout } from '../features/auth/api'
import { clearCsrfToken } from '../lib/http'
import { broadcastAuthLogout } from '../lib/authBroadcast'
import { ROLES, ROLE_DEFAULT_ROUTES } from '../constants/roles'
import { BrandLogo } from '../components/ui/BrandLogo'
import { GuestHeader } from '../components/layout/GuestHeader'
import { AccountMenu } from '../components/layout/AccountMenu'
import { ScrollToTop } from '../components/ui/ScrollToTop'
import { useUnreadChatCount } from '../features/chat/useUnreadChatCount'
import { useCustomerNavBadges } from '../features/notifications/useNavBadges'
import { useFavoriteStore } from '../features/favorites/favoriteStore'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { ScrollProgressBar } from '../components/motion/MotionPrimitives'

const navLinks = [
  { label: 'Trang chủ', to: '/' },
  { label: 'Dịch vụ', to: '/services' },
  { label: 'Cách hoạt động', to: '/#how-it-works' },
]

const compactFooterRoutes = ['/', '/services', '/customer/*', '/booking/new', '/payments/result']

const serviceFooterGroup = {
  title: 'Dịch vụ & Hướng dẫn',
  links: [
    { label: 'Khám phá dịch vụ', to: '/services' },
    { label: 'Đặt lịch dịch vụ mới', to: '/booking/new' },
    { label: 'Quy trình hoạt động', to: '/#how-it-works' },
    { label: 'Chính sách cọc & hoàn tiền', to: '/#faq' },
  ],
}

const customerAccountFooterGroup = {
  title: 'Tài khoản của bạn',
  links: [
    { label: 'Đơn đặt của tôi', to: '/customer/bookings' },
    { label: 'Đã lưu & Thợ quen', to: '/customer/favorites' },
    { label: 'Lịch sử thanh toán', to: '/customer/payments' },
    { label: 'Hồ sơ cá nhân', to: '/customer/profile' },
  ],
}

const guestPartnerFooterGroup = {
  title: 'Dành cho Đối tác',
  links: [
    { label: 'Đăng ký làm Đối tác', to: '/provider/apply' },
    { label: 'Đăng nhập Đối tác', to: '/provider/login' },
    { label: 'Đăng nhập Khách hàng', to: '/login' },
    { label: 'Tạo tài khoản mới', to: '/register' },
  ],
}

const supportFooterLinks = [
  { label: 'Trung tâm Hỗ trợ & Khiếu nại', to: '/customer/complaints' },
  { label: 'Trò chuyện với Nhà cung cấp', to: '/customer/messages' },
]

function CustomerHeader() {
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)

  const { account, clearAuth } = useAuthStore()
  const unreadChatCount = useUnreadChatCount(ROLES.CUSTOMER)
  const customerBadges = useCustomerNavBadges()
  const favoriteServiceIds = useFavoriteStore((s) => s.serviceIds)
  const favoriteProviderIds = useFavoriteStore((s) => s.providerIds)
  const seenFavoriteKeys = useFavoriteStore((s) => s.seenKeys)
  const favoritesLoadedAccountId = useFavoriteStore((s) => s.loadedForAccountId)
  const markFavoritesSeen = useFavoriteStore((s) => s.markFavoritesSeen)

  const totalFavoritesCount =
    favoriteServiceIds.length + favoriteProviderIds.length
  const isOnFavoritesPage = location.pathname === '/customer/favorites'
  const seenFavoriteKeySet = new Set(seenFavoriteKeys)
  const unseenFavoritesCount = isOnFavoritesPage
    ? 0
    : favoriteServiceIds.filter((id) => !seenFavoriteKeySet.has(`s:${id}`))
        .length +
      favoriteProviderIds.filter((id) => !seenFavoriteKeySet.has(`p:${id}`))
        .length
  const hasUnseenFavorites = unseenFavoritesCount > 0

  useEffect(() => {
    if (isOnFavoritesPage) {
      markFavoritesSeen()
    }
  }, [isOnFavoritesPage, favoritesLoadedAccountId, markFavoritesSeen])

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

  const accountMenuLinks = [
    {
      label: 'Hồ sơ cá nhân',
      to: '/customer/profile',
      icon: User,
    },
    {
      label: 'Đơn đặt của tôi',
      to: '/customer/bookings',
      icon: ClipboardList,
      badge: customerBadges.bookings,
    },
    {
      label: 'Đã lưu & Thợ quen',
      to: '/customer/favorites',
      icon: Heart,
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

  return (
    <header id="top" className="sticky top-0 z-40 border-b border-[#e1ebf7]/90 bg-white/92 backdrop-blur-md">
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

          <div className="hidden items-center gap-2 sm:flex font-sans">
            <Link
              to="/customer/favorites"
              onClick={markFavoritesSeen}
              aria-label={
                totalFavoritesCount > 0
                  ? `Đã lưu & Thợ quen (${totalFavoritesCount} mục)`
                  : 'Đã lưu & Thợ quen'
              }
              title="Đã lưu & Thợ quen"
              className={`relative inline-flex h-10 w-10 items-center justify-center rounded-[6px] border bg-white/90 transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.96] outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20 ${
                hasUnseenFavorites
                  ? 'border-rose-200 bg-rose-50/60 text-rose-600 hover:bg-rose-50 hover:border-rose-300'
                  : 'border-[#dce7f5] text-neutral-700 hover:bg-[#f4f8ff] hover:text-primary-600 hover:border-primary-200'
              }`}
            >
              <Heart
                className={`w-[18px] h-[18px] ${
                  hasUnseenFavorites ? 'text-rose-500 fill-rose-500/15' : ''
                }`}
                aria-hidden="true"
              />
              {hasUnseenFavorites && (
                <span className="absolute -top-1.5 -right-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold tabular-nums leading-none shadow-sm">
                  {unseenFavoritesCount > 99 ? '99+' : unseenFavoritesCount}
                </span>
              )}
            </Link>
            <Link
              to="/customer/bookings"
              aria-label={
                customerBadges.bookings > 0
                  ? `Đơn đặt của tôi (${customerBadges.bookings} cần đặt cọc)`
                  : 'Đơn đặt của tôi'
              }
              title="Đơn đặt của tôi"
              className={`relative inline-flex h-10 w-10 items-center justify-center rounded-[6px] border bg-white/90 transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.96] outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20 ${
                customerBadges.bookings > 0
                  ? 'border-primary-200 text-primary-600 bg-[#f4f8ff]'
                  : 'border-[#dce7f5] text-neutral-700 hover:bg-[#f4f8ff] hover:text-primary-600 hover:border-primary-200'
              }`}
            >
              <ClipboardList className="w-[18px] h-[18px]" aria-hidden="true" />
              {customerBadges.bookings > 0 && (
                <span className="absolute -top-1.5 -right-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold tabular-nums leading-none shadow-sm">
                  {customerBadges.bookings > 99 ? '99+' : customerBadges.bookings}
                </span>
              )}
            </Link>
            <Link
              to="/customer/messages"
              aria-label={
                unreadChatCount > 0
                  ? `Tin nhắn (${unreadChatCount} chưa đọc)`
                  : 'Tin nhắn'
              }
              title="Tin nhắn"
              className={`relative inline-flex h-10 w-10 items-center justify-center rounded-[6px] border bg-white/90 transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.96] outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20 ${
                unreadChatCount > 0
                  ? 'border-primary-200 text-primary-600 bg-[#f4f8ff]'
                  : 'border-[#dce7f5] text-neutral-700 hover:bg-[#f4f8ff] hover:text-primary-600 hover:border-primary-200'
              }`}
            >
              <MessageCircle className="w-[18px] h-[18px]" aria-hidden="true" />
              {unreadChatCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold tabular-nums leading-none shadow-sm">
                  {unreadChatCount > 99 ? '99+' : unreadChatCount}
                </span>
              )}
            </Link>
            <NotificationBell />
            <AccountMenu
              account={account}
              fallbackName="Khách hàng"
              menuLinks={accountMenuLinks}
              onLogout={handleLogout}
            />
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <Link
              to="/customer/bookings"
              aria-label={
                customerBadges.bookings > 0
                  ? `Đơn đặt của tôi (${customerBadges.bookings} cần đặt cọc)`
                  : 'Đơn đặt của tôi'
              }
              className="relative flex h-10 w-10 items-center justify-center rounded-md border border-neutral-200 text-neutral-700 hover:bg-neutral-50 sm:hidden"
            >
              <ClipboardList className="w-[18px] h-[18px]" aria-hidden="true" />
              {customerBadges.bookings > 0 && (
                <span className="absolute -top-1.5 -right-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold tabular-nums leading-none">
                  {customerBadges.bookings > 99 ? '99+' : customerBadges.bookings}
                </span>
              )}
            </Link>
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
            <div className="sm:hidden">
              <NotificationBell />
            </div>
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

            <div className="pt-2 mt-2 border-t border-neutral-200 flex flex-col gap-2">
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
                        <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-[4px] bg-red-600 text-white text-[11px] font-semibold tabular-nums">
                          {badgeCount > 99 ? '99+' : badgeCount}
                        </span>
                      )}
                    </Link>
                  )
                })}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center justify-center gap-2 h-10 rounded-[6px] bg-red-50 text-red-600 text-sm font-medium hover:bg-red-100 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Đăng xuất
                </button>
              </div>
            </div>
          </nav>
        )}
      </div>
    </header>
  )
}

function CompactFooter({ groups }) {
  return (
    <footer id="footer" className="border-t border-[#d7e4f4] bg-white text-[12.5px] text-neutral-500">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-4 px-4 py-5 sm:grid-cols-3 sm:px-6 md:flex md:justify-between lg:px-8">
        <div className="col-span-full flex items-center justify-between gap-3 md:flex-col md:items-start md:justify-start">
          <BrandLogo size="md" />
          <span className="text-xs">© 2026 Nestify</span>
        </div>
        {groups.map(({ title, links }) => (
          <div key={title} className="flex flex-col items-start gap-2">
            <h3 className="font-semibold text-ink">{title}</h3>
            {links.map(({ label, to }) => (
              <Link key={to} to={to} className="hover:text-primary-600">{label}</Link>
            ))}
          </div>
        ))}
        <div className="col-span-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:col-span-1 sm:flex sm:flex-col sm:items-start">
          <h3 className="col-span-2 font-semibold text-ink">Liên hệ hỗ trợ</h3>
          <a href="tel:19006886" className="hover:text-primary-600">1900 6886 · <span className="whitespace-nowrap">07:30 – 21:30</span></a>
          <a href="mailto:admin@nestify.vn" className="hover:text-primary-600">admin@nestify.vn</a>
          {supportFooterLinks.map(({ label, to }) => (
            <Link key={to} to={to} className="hover:text-primary-600">{label}</Link>
          ))}
        </div>
      </div>
    </footer>
  )
}

function Footer() {
  const { isAuthenticated, account } = useAuthStore()
  const { pathname } = useLocation()
  const isCustomer = isAuthenticated && account?.accountType === ROLES.CUSTOMER
  const middleColumns = [
    serviceFooterGroup,
    isCustomer ? customerAccountFooterGroup : guestPartnerFooterGroup,
  ]

  if (compactFooterRoutes.some(route => matchPath(route, pathname))) {
    return <CompactFooter groups={middleColumns} />
  }

  return (
    <footer id="footer" className="border-t border-[#e1ebf7] bg-white/90 backdrop-blur-sm font-sans">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-12">
          {/* Cột 1: Thương hiệu & Liên hệ CSKH */}
          <div className="lg:col-span-4 space-y-4">
            <div>
              <BrandLogo size="md" />
              <p className="mt-3 max-w-xs text-sm leading-relaxed text-neutral-500">
                Nền tảng kết nối khách hàng với nhà cung cấp dịch vụ gia đình uy tín hàng đầu Việt Nam.
              </p>
            </div>

            <ul className="space-y-2 text-xs text-neutral-600">
              <li className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-primary-600 shrink-0" aria-hidden="true" />
                <span>
                  Hotline hỗ trợ:{' '}
                  <a
                    href="tel:19006886"
                    className="font-semibold text-ink hover:text-primary-600 transition-colors tabular-nums"
                  >
                    1900 6886
                  </a>{' '}
                  <span className="text-neutral-400">(07:30 – 21:30)</span>
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-primary-600 shrink-0" aria-hidden="true" />
                <span>
                  Email:{' '}
                  <a
                    href="mailto:admin@nestify.vn"
                    className="font-medium text-ink hover:text-primary-600 transition-colors"
                  >
                    admin@nestify.vn
                  </a>
                </span>
              </li>
              <li className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-primary-600 shrink-0" aria-hidden="true" />
                <span>Hà Nội · TP. Hồ Chí Minh · Đà Nẵng</span>
              </li>
            </ul>
          </div>

          {/* Cột 2 & Cột 3: Dịch vụ & Tài khoản / Đối tác */}
          {middleColumns.map((group) => (
            <div key={group.title} className="lg:col-span-2">
              <h3 className="mb-3.5 text-sm font-semibold text-ink">{group.title}</h3>
              <ul className="space-y-2.5">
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

          {/* Cột 4: Hỗ trợ & An tâm đặt lịch */}
          <div className="lg:col-span-4 space-y-3.5">
            <h3 className="text-sm font-semibold text-ink">Hỗ trợ & An tâm đặt lịch</h3>
            <ul className="space-y-2.5">
              {supportFooterLinks.map(({ label, to }) => (
                <li key={label}>
                  <Link
                    to={to}
                    className="text-sm text-neutral-500 hover:text-primary-600 transition-colors"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-8 border-t border-[#edf3fc] pt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-neutral-500">
          <p>© 2026 Nestify. Bảo lưu mọi quyền.</p>
          <p className="text-neutral-400">
            Thanh toán qua VNPay · Bảo vệ quyền lợi khách hàng minh bạch
          </p>
        </div>
      </div>
    </footer>
  )
}

export const PublicLayout = ({ children }) => {
  const { isAuthenticated, isInitialized, account } = useAuthStore()
  const location = useLocation()
  const isMessagesWorkspace = location.pathname.startsWith('/customer/messages')

  if (!isInitialized) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center nestify-page-bg font-sans">
        <Loader2 className="w-8 h-8 text-primary-600 animate-spin mb-3" />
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
    <div
      className={`flex flex-col nestify-page-bg ${
        isMessagesWorkspace
          ? 'h-dvh overflow-hidden'
          : 'min-h-screen overflow-x-clip'
      }`}
    >
      <ScrollToTop />
      {!isMessagesWorkspace && <ScrollProgressBar />}
      {isAuthenticated ? <CustomerHeader /> : <GuestHeader />}
      <main
        className={`flex-1 flex flex-col ${
          isMessagesWorkspace ? 'min-h-0 overflow-hidden' : ''
        }`}
      >
        {children || <Outlet />}
      </main>
      {!isMessagesWorkspace && <Footer />}
    </div>
  )
}

export default PublicLayout
