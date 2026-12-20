import { useState, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, LogOut } from 'lucide-react'

export const AccountMenu = ({
  account,
  avatarUrl,
  fallbackName = 'Tài khoản',
  menuLinks = [],
  onLogout,
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [failedAvatar, setFailedAvatar] = useState(null)
  const containerRef = useRef(null)

  useEffect(() => {
    if (!isOpen) return

    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false)
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  const displayName = account?.displayName || fallbackName
  const initialLetter = (account?.displayName || account?.email || fallbackName)
    .trim()
    .charAt(0)
    .toUpperCase()

  return (
    <div className="relative font-sans" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center gap-2.5 h-10 px-2.5 rounded-[6px] hover:bg-[#f4f8ff] border border-[#dce7f5] bg-white/90 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label={displayName}
      >
        <div className="w-6 h-6 rounded-[4px] overflow-hidden bg-primary-600 text-white font-semibold text-xs flex items-center justify-center shrink-0">
          {avatarUrl && avatarUrl !== failedAvatar ? (
            <img src={avatarUrl} alt="" className="w-full h-full object-cover bg-white"
              onError={() => setFailedAvatar(avatarUrl)} />
          ) : initialLetter}
        </div>
        <span className="text-sm font-medium text-ink max-w-[140px] truncate hidden sm:inline">
          {displayName}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-neutral-400 shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-primary-600' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="menu"
          className="nestify-modal-pop absolute right-0 mt-2 w-60 rounded-[8px] bg-white border border-[#dce7f5] shadow-[0_18px_36px_-14px_rgba(17,63,142,0.2)] py-1.5 z-50"
        >
          <div className="px-4 py-2.5 border-b border-[#edf3fc]">
            <p className="text-sm font-semibold text-ink truncate">
              {displayName}
            </p>
            {account?.email && (
              <p className="text-xs text-neutral-500 truncate">
                {account.email}
              </p>
            )}
          </div>

          <div className="py-1 px-1.5 space-y-0.5">
            {menuLinks.map((item) => {
              const Icon = item.icon
              const badgeCount = Number(item.badge || 0)
              const itemClasses = `w-full flex items-center gap-2.5 px-3 py-2 rounded-[6px] text-sm transition-colors text-left focus-visible:outline-none focus-visible:bg-[#f4f8ff] ${
                badgeCount > 0
                  ? 'font-bold text-ink hover:bg-[#f4f8ff] hover:text-primary-700'
                  : 'text-neutral-700 hover:bg-[#f4f8ff] hover:text-primary-700'
              }`
              const content = (
                <>
                  {Icon && <Icon className="w-4 h-4 text-primary-600 shrink-0" />}
                  <span className="flex-1 truncate">{item.label}</span>
                  {badgeCount > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold tabular-nums shrink-0">
                      {badgeCount > 99 ? '99+' : badgeCount}
                    </span>
                  )}
                </>
              )

              if (item.to) {
                return (
                  <Link
                    key={item.label}
                    to={item.to}
                    role="menuitem"
                    onClick={() => setIsOpen(false)}
                    className={itemClasses}
                  >
                    {content}
                  </Link>
                )
              }

              return (
                <a
                  key={item.label}
                  href={item.href}
                  role="menuitem"
                  onClick={() => setIsOpen(false)}
                  className={itemClasses}
                >
                  {content}
                </a>
              )
            })}

            <div className="my-1 border-t border-[#edf3fc]" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false)
                onLogout?.()
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[6px] text-sm text-red-600 hover:bg-red-50 transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:bg-red-50"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default AccountMenu
