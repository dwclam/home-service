import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, ChevronDown, Menu, X } from 'lucide-react'
import { heroServices } from '../../data/home'
import { BrandLogo } from '../ui/BrandLogo'

export function GuestHeader() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [servicesOpen, setServicesOpen] = useState(false)
  const header = useRef(null)
  const toggle = useRef(null)
  const services = useRef(null)

  function closeMenus() {
    setServicesOpen(false)
    setMobileOpen(false)
  }

  useEffect(() => {
    if (!mobileOpen && !servicesOpen) return
    function dismiss(event) {
      if (!header.current?.contains(event.target)) closeMenus()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [mobileOpen, servicesOpen])

  function handleKeyDown(event) {
    if (event.key !== 'Escape') return
    if (servicesOpen) {
      setServicesOpen(false)
      services.current.focus()
    } else if (mobileOpen) {
      setMobileOpen(false)
      toggle.current.focus()
    }
  }

  return (
    <header
      id="top"
      ref={header}
      className="sticky top-0 z-40 border-b border-neutral-200 bg-white text-[#122b4c]"
      onKeyDown={handleKeyDown}
      onClick={(event) => {
        if (event.target.closest('a')) closeMenus()
      }}
    >
      <div className="guest-header-row gap-2 min-[360px]:gap-3 sm:gap-5 lg:gap-8">
        <BrandLogo size="guest" />
        <div className="ml-auto flex items-center gap-1 max-sm:text-xs sm:gap-2 min-[851px]:order-2 min-[851px]:ml-0 min-[851px]:border-l min-[851px]:border-neutral-200 min-[851px]:pl-5 lg:pl-8">
          <Link to="/login" className="py-2 hover:text-primary-600">Đăng nhập</Link>
          <span aria-hidden="true" className="text-neutral-400">/</span>
          <Link to="/register" className="py-2 hover:text-primary-600">Đăng ký</Link>
        </div>
        <button
          type="button"
          ref={toggle}
          aria-label={mobileOpen ? 'Đóng menu' : 'Mở menu'}
          aria-controls="guest-navigation"
          aria-expanded={mobileOpen}
          className="flex h-11 w-8 items-center justify-center min-[851px]:hidden"
          onClick={() => {
            setMobileOpen(!mobileOpen)
            setServicesOpen(false)
          }}
        >
          {mobileOpen ? <X /> : <Menu />}
        </button>
        <nav
          id="guest-navigation"
          aria-label="Điều hướng chính"
          className={`${mobileOpen ? 'flex' : 'hidden'} absolute inset-x-0 top-full max-h-[calc(100dvh-4rem)] flex-col gap-3 overflow-y-auto border-y bg-white px-5 py-4 shadow-md min-[851px]:static min-[851px]:ml-auto min-[851px]:flex min-[851px]:max-h-none min-[851px]:flex-row min-[851px]:items-center min-[851px]:gap-5 min-[851px]:overflow-visible min-[851px]:border-0 min-[851px]:p-0 min-[851px]:shadow-none lg:gap-8`}
        >
          <div className="relative">
            <button
              ref={services}
              type="button"
              className="flex w-full items-center justify-between gap-2 py-2 hover:text-primary-600 aria-expanded:text-primary-600"
              aria-expanded={servicesOpen}
              aria-controls="service-options"
              onClick={() => setServicesOpen(!servicesOpen)}
            >
              Dịch vụ
              <ChevronDown size={16} className={`transition-transform duration-200 ${servicesOpen ? 'rotate-180' : ''}`} />
            </button>
            <div
              id="service-options"
              className={`${servicesOpen ? 'grid nestify-modal-pop' : 'hidden'} grid-cols-2 rounded-[8px] bg-white text-sm font-medium min-[851px]:absolute min-[851px]:-left-6 min-[851px]:top-[calc(100%+12px)] min-[851px]:max-h-[calc(100dvh-6rem)] min-[851px]:w-[360px] min-[851px]:overflow-y-auto min-[851px]:border min-[851px]:border-[#dce7f5] min-[851px]:p-3 min-[851px]:shadow-xl`}
            >
              {heroServices.map(({ title }) => (
                <Link
                  key={title}
                  to="/login"
                  state={{ from: `/services?keyword=${encodeURIComponent(title.toLowerCase())}` }}
                  className="rounded-[6px] px-3 py-3 hover:bg-primary-50 hover:text-primary-600 focus-visible:bg-primary-50 transition-colors"
                >
                  {title}
                </Link>
              ))}
              <Link to="/services" className="col-span-2 border-t border-neutral-100 px-3 pt-3 pb-2 text-primary-600 hover:underline">
                Tất cả dịch vụ
              </Link>
            </div>
          </div>
          <Link to="/#how-it-works" className="py-2 hover:text-primary-600">Cách đặt lịch</Link>
          <Link to="/provider/login" className="py-2 hover:text-primary-600 min-[851px]:hidden">Đăng nhập đối tác</Link>
          <Link to="/provider/apply" className="flex items-center justify-center gap-2 rounded-[6px] border border-primary-600 py-3 text-primary-600 min-[851px]:hidden hover:bg-primary-50 transition-colors">
            Trở thành đối tác <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        </nav>
        <Link
          to="/provider/apply"
          className="guest-header-action order-3 hidden min-[851px]:inline-flex"
        >
          Trở thành đối tác <ArrowUpRight size={17} aria-hidden="true" />
        </Link>
      </div>
    </header>
  )
}
