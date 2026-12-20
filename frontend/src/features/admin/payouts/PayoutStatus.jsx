import { AlertTriangle, BadgeCheck, CircleCheck, CircleDashed, CircleX, Clock3 } from 'lucide-react'
import { BANK_VERIFICATION_CONFIG, PAYOUT_STATUS_CONFIG } from '../../../constants/status'
import { ChoiceMenu } from '../bookings/BookingToolbar'

const payoutLabels = {
  PENDING: PAYOUT_STATUS_CONFIG.PENDING.label,
  SUCCEEDED: PAYOUT_STATUS_CONFIG.SUCCEEDED.label,
  FAILED: PAYOUT_STATUS_CONFIG.FAILED.label,
  UNKNOWN: 'Cần đối soát',
}
const bankLabels = {
  PENDING: BANK_VERIFICATION_CONFIG.PENDING.label,
  VERIFIED: BANK_VERIFICATION_CONFIG.VERIFIED.label,
  NOT_PROVIDED: BANK_VERIFICATION_CONFIG.NOT_PROVIDED.label,
}
const appearance = {
  PENDING: [Clock3, 'pending'],
  UNKNOWN: [AlertTriangle, 'warn'],
  FAILED: [CircleX, 'bad'],
  SUCCEEDED: [CircleCheck, 'good'],
  VERIFIED: [BadgeCheck, 'good'],
  NOT_PROVIDED: [CircleDashed, 'muted'],
}

export function PayoutStatus({ bank, status }) {
  const [Icon, tone] = appearance[status] || appearance.NOT_PROVIDED
  const labels = bank ? bankLabels : payoutLabels
  return (
    <span className={'status ' + tone}>
      <Icon size={15} aria-hidden="true" />{labels[status] || status || '—'}
    </span>
  )
}

export function PayoutStatusFilter({ bank, status, onChange }) {
  const labels = { ALL: 'Tất cả trạng thái', ...(bank ? bankLabels : payoutLabels) }
  return (
    <ChoiceMenu className={'bk-sort' + (status !== 'ALL' ? ' selected' : '')}
      buttonClassName="ov-btn" label="Trạng thái" selected={status} options={Object.entries(labels)}
      onSelect={value => onChange({ status: value })}>
      {labels[status]}
    </ChoiceMenu>
  )
}
