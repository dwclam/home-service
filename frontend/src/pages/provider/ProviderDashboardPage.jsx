import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  CheckCircle2,
  XCircle,
  Clock,
  ClipboardList,
  Wrench,
  CalendarClock,
  Wallet,
  Star,
  MessageSquare,
  Store,
  ArrowRight,
} from 'lucide-react'

import { useAuthStore } from '../../features/auth/authStore'
import { getMe } from '../../features/auth/api'
import { StatusText } from '../../components/ui/StatusText'

const ACCOUNT_STATUS_META = {
  ACTIVE: {
    label: 'Đang hoạt động',
    tone: 'success',
    icon: CheckCircle2,
  },
  SUSPENDED: {
    label: 'Tạm khóa',
    tone: 'danger',
    icon: XCircle,
  },
  PENDING_VERIFICATION: {
    label: 'Chờ xác thực',
    tone: 'warning',
    icon: Clock,
  },
}

const QUICK_LINKS = [
  {
    to: '/provider/bookings',
    label: 'Đơn đặt lịch',
    icon: ClipboardList,
  },
  {
    to: '/provider/services',
    label: 'Gói dịch vụ',
    icon: Wrench,
  },
  {
    to: '/provider/availability',
    label: 'Lịch làm việc',
    icon: CalendarClock,
  },
  {
    to: '/provider/earnings',
    label: 'Thu nhập',
    icon: Wallet,
  },
  {
    to: '/provider/reviews',
    label: 'Đánh giá',
    icon: Star,
  },
  {
    to: '/provider/messages',
    label: 'Tin nhắn',
    icon: MessageSquare,
  },
  {
    to: '/provider/profile',
    label: 'Hồ sơ cơ sở',
    icon: Store,
  },
]

export const ProviderDashboardPage = () => {
  const { account } = useAuthStore()
  const [profile, setProfile] = useState(null)

  useEffect(() => {
    let isMounted = true

    getMe()
      .then((me) => {
        if (isMounted && me) {
          setProfile(me)
        }
      })
      .catch((error) => {
        console.warn('Không thể làm mới thông tin đối tác:', error)
      })

    return () => {
      isMounted = false
    }
  }, [])

  const currentAccount = profile || account
  const statusInfo = ACCOUNT_STATUS_META[currentAccount?.status] || {
    label: 'Đang cập nhật',
    tone: 'neutral',
    icon: Clock,
  }

  return (
    <div className="space-y-6 font-sans">
      <h1 className="text-2xl font-display font-bold text-ink">
        Tổng quan Đối tác
      </h1>

      <div className="bg-white rounded-md border border-neutral-200 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <p className="text-base font-semibold text-ink">
            {currentAccount?.displayName || 'Đối tác dịch vụ'}
          </p>
          <p className="text-xs text-neutral-500">
            {currentAccount?.email || '—'}
            {currentAccount?.phone ? ` · ${currentAccount.phone}` : ''}
          </p>
        </div>

        <StatusText
          icon={statusInfo.icon}
          label={statusInfo.label}
          tone={statusInfo.tone}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {QUICK_LINKS.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className="bg-white rounded-md border border-neutral-200 p-4 flex items-center justify-between hover:border-primary-300 transition-colors"
          >
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-md bg-primary-50 flex items-center justify-center text-primary-600 shrink-0">
                <Icon className="w-4 h-4" />
              </span>
              <span className="text-sm font-semibold text-ink">{label}</span>
            </div>
            <ArrowRight className="w-4 h-4 text-neutral-400" />
          </Link>
        ))}
      </div>
    </div>
  )
}

export default ProviderDashboardPage
