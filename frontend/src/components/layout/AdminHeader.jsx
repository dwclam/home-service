import { AccountMenu } from './AccountMenu'

export function AdminHeader({ account, onLogout, children }) {
  return (
    <header className="h-16 bg-white/90 backdrop-blur-md border-b border-[#e1ebf7] px-4 sm:px-6 lg:px-8 flex items-center justify-between sticky top-0 z-30">
      <div className="flex items-center gap-3">
        {children}
        <span className="font-display font-bold text-lg text-ink">
          Hệ Thống Quản Trị
        </span>
      </div>

      <AccountMenu
        account={account}
        fallbackName="Quản trị viên"
        menuLinks={[]}
        onLogout={onLogout}
      />
    </header>
  )
}
