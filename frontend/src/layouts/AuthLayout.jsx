import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { BrandLogo } from '../components/ui/BrandLogo'
import room from '../assets/auth/living-room.svg'
import painter from '../assets/auth/painter.svg'
import './AuthLayout.css'

export function AuthLayout({
  title,
  description,
  customer = false,
  compact = false,
  accent = false,
  children,
}) {
  return (
    <div className="auth-layout">
      <div className="auth-scene" aria-hidden="true">
        <img src={room} alt="" />
        <img src={painter} alt="" />
      </div>

      <header className="guest-header-row justify-between">
        <BrandLogo size="guest" />
        <nav className="flex items-center gap-7">
          <Link to="/" className="hidden py-2 hover:text-primary-600 focus-visible:text-primary-600 active:text-primary-600 sm:block">
            Trang chủ
          </Link>
          <Link
            to={customer ? '/provider/apply' : '/login'}
            className="guest-header-action inline-flex"
          >
            {customer ? 'Trở thành đối tác' : 'Khách hàng'}
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        </nav>
      </header>

      <main className="auth-main">
        <div className={`auth-panel${compact ? ' auth-panel-compact' : ''}`}>
          <div className="mb-6 text-center">
            <h1 className="text-[28px] font-extrabold leading-tight tracking-[-0.045em] sm:text-[32px]">
              <span className="relative inline-block">
                {title}
                {accent && (
                  <svg aria-hidden="true" className="absolute -right-6 -top-2 w-7" viewBox="0 0 33 32">
                    <path d="M6 13 10 3M14 18l11-9M19 25l10-1" stroke="#ffb629" strokeWidth="4.2" strokeLinecap="round" />
                  </svg>
                )}
              </span>
            </h1>
            {description && <p className="mt-2 text-sm leading-relaxed text-[#506887]">{description}</p>}
          </div>
          {children}
        </div>
      </main>
    </div>
  )
}
