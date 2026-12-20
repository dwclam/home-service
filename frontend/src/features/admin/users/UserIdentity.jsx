import { BriefcaseBusiness, CircleCheck, Clock3, LockKeyhole, ShieldCheck } from 'lucide-react'
import { ROLES } from '../../../constants/roles'
import { statusLabels } from './userAccounts'

const icons = { ACTIVE: CircleCheck, PENDING_EMAIL: Clock3, SUSPENDED: LockKeyhole }

export function UserStatus({ status }) {
  const Icon = icons[status]
  if (!Icon) return 'Chưa xác định'
  return (
    <span className="usr-status" data-status={status}>
      <Icon size={14} />{statusLabels[status]}
    </span>
  )
}

export function UserIdentity({ user }) {
  const name = user.displayName?.trim()
  const initial = (name || user.email || '?').split(/\s+/).at(-1)[0].toUpperCase()
  return (
    <span className="usr-person">
      <span className="usr-avatar" data-role={user.accountType} aria-hidden="true">
        {user.accountType === ROLES.PROVIDER ? <BriefcaseBusiness size={17} />
          : user.accountType === ROLES.ADMIN ? <ShieldCheck size={17} /> : initial}
      </span>
      <span>
        <b>{name || 'Chưa có tên'}</b>
        <small>{user.email}</small>
      </span>
    </span>
  )
}
