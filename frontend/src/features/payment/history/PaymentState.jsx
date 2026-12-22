import { RotateCcw } from 'lucide-react'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { StatusText } from '../../../components/ui/StatusText'
import { PAYMENT_DISPLAY_STATUS_CONFIG } from '../../../constants/status'

const paid = PAYMENT_DISPLAY_STATUS_CONFIG.SUCCEEDED_APPLIED
const states = {
  ...PAYMENT_DISPLAY_STATUS_CONFIG,
  SUCCEEDED_APPLIED: { ...paid, label: 'Đã thanh toán' },
  DEPOSIT_PAID: { ...paid, label: 'Đã đặt cọc' },
  PAID_IN_FULL: { ...paid, label: 'Đã trả đủ' },
  NO_PAYMENT: { ...PAYMENT_DISPLAY_STATUS_CONFIG.CREATED, label: 'Chưa thanh toán' },
}

const refundStates = {
  REFUND_DUE: ['Chờ hoàn tiền', 'warning'],
  REFUNDING: ['Đang hoàn tiền', 'warning'],
  REFUND_FAILED: ['Hoàn thất bại', 'danger'],
  REFUNDED: ['Đã hoàn tiền', 'primary'],
  PARTIALLY_REFUNDED: ['Hoàn một phần', 'primary'],
  OVER_REFUNDED: ['Hoàn vượt nghĩa vụ', 'danger'],
}

export function PaymentState({ state }) {
  const refund = refundStates[state]
  return refund ? (
    <StatusText className="ph-state" icon={RotateCcw} label={refund[0]} tone={refund[1]} />
  ) : (
    <StatusBadge className="ph-state" status={state} configMap={states} />
  )
}
