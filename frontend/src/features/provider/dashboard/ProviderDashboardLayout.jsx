import { useRef, useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NavLink } from 'react-router-dom'
import { Menu, PanelLeftClose, X } from 'lucide-react'
import { BrandLogo } from '../../../components/ui/BrandLogo'
import painter from '../../../assets/auth/painter.svg'
import './dashboard.css'

function Navigation({ items, onNavigate }) {
  const groups = [
    ['', [items.overview]],
    ['Công việc', [items.bookings, items.availability, items.messages]],
    ['Cơ sở', [items.services, items.earnings, items.reviews, items.profile]],
  ]

  return (
    <nav aria-label="Cổng đối tác" className="min-h-0 overflow-y-auto px-[13px] pt-1 pb-3">
      {groups.map(([title, links]) => (
        <div key={title}>
          {title && <h2 className="mx-3 mt-5 mb-2 text-[11px] tracking-[.08em] uppercase font-semibold text-[#607b9d]">{title}</h2>}
          {links.map(({ to, end, label, badge, icon: Icon }) => (
            <NavLink key={to} to={to} end={end} onClick={onNavigate}
              className="flex items-center gap-3 px-[13px] min-h-[41px] mb-0.5 rounded-[10px] font-medium text-[#425977] hover:bg-[#f5f9ff] aria-[current=page]:bg-[#eaf2ff] aria-[current=page]:text-[#105edc] aria-[current=page]:font-semibold">
              <Icon size={17} />
              {label}
              {badge > 0 && (
                <span aria-label={badge + ' mục chưa xem'} className="ml-auto px-1.5 py-0.5 text-xs text-[#295694] bg-[#eef5ff] rounded-md font-semibold">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  )
}

export function ProviderDashboardLayout({ items, renderHeader, children }) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 15_000, gcTime: 60_000, retry: false } },
  }))
  const [collapsed, setCollapsed] = useState(false)
  const drawer = useRef(null)
  const closeDrawer = () => drawer.current.close()
  const openMenu = () => {
    if (window.matchMedia('(min-width: 1024px)').matches) setCollapsed(false)
    else drawer.current.showModal()
  }

  return (
    <div className="np-dashboard flex min-h-dvh font-sans text-sm">
      {!collapsed && (
        <aside className="sticky top-0 hidden lg:flex flex-col shrink-0 w-[clamp(224px,17.2vw,264px)] h-dvh bg-white border-r border-[#dbe6f4]">
          <div className="flex items-center justify-between h-[82px] shrink-0 pl-6 pr-5">
            <BrandLogo size="sm" to="/provider" />
            <button className="np-icon" onClick={() => setCollapsed(true)} aria-label="Thu gọn menu">
              <PanelLeftClose size={18} />
            </button>
          </div>
          <Navigation items={items} />
          <img className="mt-auto min-h-0 h-[132px] object-contain object-right-bottom mb-2" src={painter} alt="" />
        </aside>
      )}
      <div className="flex flex-1 min-w-0 flex-col">
        {renderHeader(
          <button className={'np-icon' + (collapsed ? '' : ' lg:hidden')} onClick={openMenu} aria-label="Mở menu đối tác">
            <Menu size={20} />
          </button>
        )}
        <div className="np-surface">
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        </div>
      </div>
      <dialog ref={drawer} aria-label="Menu đối tác" className="np-drawer"
        onClick={event => { if (event.target === drawer.current) closeDrawer() }}>
        <div className="flex flex-col h-full">
          <div className="flex items-center justify-between h-20 shrink-0 px-6">
            <BrandLogo size="sm" to={null} />
            <button className="np-icon" onClick={closeDrawer} aria-label="Đóng menu"><X size={19} /></button>
          </div>
          <Navigation items={items} onNavigate={closeDrawer} />
        </div>
      </dialog>
    </div>
  )
}
