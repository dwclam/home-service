import { AlertTriangle, CircleCheck, CircleDashed, CircleX, Clock3 } from 'lucide-react'
import { accountLabels, accountState, refundLabels } from './refundList'

const appearance = {
  PENDING: [Clock3, 'pending'],
  UNKNOWN: [AlertTriangle, 'warn'],
  SUCCEEDED: [CircleCheck, 'good'],
  FAILED: [CircleX, 'bad'],
  READY: [CircleCheck, 'good'],
  WAIT: [CircleDashed, 'muted'],
}

export function RefundStatus({ row, queue }) {
  const key = queue ? accountState(row) : row.status
  const [Icon, tone] = appearance[key] || [CircleDashed, 'muted']
  return (
    <span className={'status ' + tone}>
      <Icon size={15} aria-hidden="true" />{(queue ? accountLabels : refundLabels)[key] || key || '—'}
    </span>
  )
}
