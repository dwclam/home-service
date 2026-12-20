import { AlertTriangle, CircleCheck, CircleDashed, CircleX, Clock3, RotateCcw, TimerOff } from 'lucide-react'
import { getPaymentDisplayStatus } from '../../../constants/status'
import { paymentLabels, eventLabels } from './paymentList'

const appearance = {
  SUCCEEDED_APPLIED: [CircleCheck, 'good'],
  APPLIED: [CircleCheck, 'good'],
  PENDING: [Clock3, 'pending'],
  RECEIVED: [Clock3, 'pending'],
  UNKNOWN: [AlertTriangle, 'warn'],
  NEEDS_REVIEW: [AlertTriangle, 'warn'],
  SUCCEEDED_UNRESOLVED: [AlertTriangle, 'warn'],
  SUCCEEDED_RETURN_REQUIRED: [RotateCcw, 'warn'],
  FAILED: [CircleX, 'bad'],
  EXPIRED: [TimerOff, 'muted'],
  CREATED: [CircleDashed, 'muted'],
}

export function PaymentStatus({ row, collectionOnly = false }) {
  const key = row.processingStatus || getPaymentDisplayStatus(row.status, collectionOnly ? null : row.allocationStatus)
  const [Icon, tone] = appearance[key] || [CircleDashed, 'muted']
  const label = eventLabels[key] || paymentLabels[key] || key || '—'
  const [main, sub] = label.split(' · ')
  return (
    <span className={'status ' + tone} title={label}>
      <Icon size={15} aria-hidden="true" />
      <span>{main}{sub && <small>{sub}</small>}</span>
    </span>
  )
}
