import { CircleCheck, CircleX, Clock3, MessageSquare } from 'lucide-react'
import { COMPLAINT_STATUS_CONFIG } from '../../../constants/status'

const icons = { OPEN: Clock3, IN_REVIEW: MessageSquare, RESOLVED: CircleCheck, REJECTED: CircleX }

export function ComplaintStatus({ status }) {
  const Icon = icons[status]
  return (
    <span className={'cp-status ' + status}>
      {Icon && <Icon size={15} />}
      {COMPLAINT_STATUS_CONFIG[status]?.label ?? status}
    </span>
  )
}
