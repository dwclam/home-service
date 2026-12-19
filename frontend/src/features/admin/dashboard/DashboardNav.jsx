import { useRef, useState } from 'react'
import { Link, useLocation, useOutletContext } from 'react-router-dom'
import { Eye, Menu, PanelLeftClose, X } from 'lucide-react'
import { AdminHeader } from '../../../components/layout/AdminHeader'
import { BrandLogo } from '../../../components/ui/BrandLogo'
import { formatDateTimeVi } from '../../../lib/date'
import room from '../../../assets/auth/living-room.svg'

import './dashboard.css'

const groups = [
  ['', [['dashboard', 'Tổng quan']]],
  ['Vận hành', [
    ['bookings', 'Đơn đặt lịch'], ['provider-applications', 'Duyệt đối tác'],
    ['complaints', 'Khiếu nại'], ['reviews', 'Đánh giá'],
  ]],
  ['Tài chính', [
    ['payments', 'Giao dịch'], ['refunds', 'Hoàn tiền'],
    ['payouts', 'Chi trả đối tác'], ['reports', 'Báo cáo'],
  ]],
  ['Hệ thống', [['categories', 'Danh mục'], ['users', 'Người dùng']]],
]

function NavItems({ items, onNavigate, onPreview }) {
  const { pathname } = useLocation()
  return (
    <nav aria-label="Quản trị Nestify" className="ov-nav">
      {groups.map(([title, links]) => (
        <div key={title}>
          {title && <h2>{title}</h2>}
          {links.map(([key, label]) => {
            const { to, badge, icon: Icon } = items.find(item => item.to === '/admin/' + key)
            const active = pathname === to || pathname.startsWith(to + '/')
            return (
              <div className="ov-nav-row" key={key}>
                <Link to={to} aria-current={active ? 'page' : undefined}
                  onClick={() => onNavigate(active)}>
                  <Icon size={18} />
                  {label}
                  {badge > 0 && <span aria-label={badge + ' mục chưa xem'}>{badge > 99 ? '99+' : badge}</span>}
                </Link>
                {!active && key !== 'dashboard' && (
                  <button type="button" aria-haspopup="dialog" onClick={() => onPreview(key)}
                    title={'Xem nhanh ' + label} aria-label={'Xem nhanh ' + label}>
                    <Eye size={16} />
                  </button>
                )}
              </div>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

export function AdminPageHeading({ title, updatedAt, status, children }) {
  return (
    <header className="ov-head">
      <div className="ov-title">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-ink">
          {title}
          <svg aria-hidden="true" viewBox="0 0 33 32">
            <path d="M6 13 10 3M14 18l11-9M19 25l10-1" stroke="#ffb629" strokeWidth="4.2" strokeLinecap="round" />
          </svg>
        </h1>
        <p className="mt-1 text-xs text-neutral-500">
          {status || (updatedAt && <>Cập nhật {formatDateTimeVi(updatedAt)}</>)}
        </p>
      </div>
      {children}
    </header>
  )
}

export function DashboardLayout({ show, children }) {
  const { navItems, account, onLogout } = useOutletContext()
  const [collapsed, setCollapsed] = useState(false)
  const mobile = useRef(null)
  function navigate(isCurrent) {
    mobile.current.close()
    if (isCurrent) window.scrollTo({ top: 0 })
  }
  function preview(key) {
    mobile.current.close()
    show(key)
  }
  const navigation = <NavItems items={navItems} onNavigate={navigate} onPreview={preview} />

  return (
    <div className="admin-overview nestify-page-bg">
      {!collapsed && (
        <aside className="ov-aside">
          <div className="ov-brand">
            <BrandLogo size="sm" to="/admin/dashboard" />
            <button aria-label="Thu gọn menu" onClick={() => setCollapsed(true)}><PanelLeftClose size={18} /></button>
          </div>
          {navigation}
          <img className="ov-room" src={room} alt="" />
        </aside>
      )}
      <div className="min-w-0 flex flex-col flex-1">
        <AdminHeader account={account} onLogout={onLogout}>
          <button className={'ov-menu' + (collapsed ? ' ov-collapsed' : '')} aria-label="Mở menu quản trị"
            onClick={() => window.matchMedia('(min-width:1024px)').matches
              ? setCollapsed(false) : mobile.current.showModal()}>
            <Menu size={22} />
          </button>
        </AdminHeader>
        <div className="ov-surface"><main>{children}</main></div>
      </div>
      <dialog ref={mobile} aria-label="Menu quản trị" className="ov-dialog ov-menu-dialog"
        onClick={e => { if (e.target === mobile.current) mobile.current.close() }}>
        <div className="ov-mobile-nav">
          <div className="ov-brand">
            <BrandLogo size="sm" to={null} />
            <button onClick={() => mobile.current.close()} aria-label="Đóng menu"><X size={19} /></button>
          </div>
          {navigation}
        </div>
      </dialog>
    </div>
  )
}
