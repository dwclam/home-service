import { useState } from 'react'
import { ChevronRight, CircleCheck, CircleX, FileText } from 'lucide-react'
import { REFUND_FAILURE_CODE_LABELS } from '../../../../constants/status'
import { formatDateTimeVi, formatTimeVi, formatWeekdayAndDayMonthVi } from '../../../../lib/date'
import { money } from '../../dashboard/dashboard'
import { PaymentDrawer } from '../../payments/PaymentDrawer'
import { maskedAccount, refundLabels } from '../refundList'

const actions = {
  ADMIN_CREATE_REFUND: { label: 'Lập lệnh hoàn tiền', icon: FileText },
  ADMIN_CONFIRM_REFUND_SUCCEEDED: { label: 'Xác nhận đã chuyển tiền', icon: CircleCheck, tone: 'rd-done' },
  ADMIN_MARK_REFUND_FAILED: { label: 'Đánh dấu hoàn thất bại', icon: CircleX, tone: 'rd-failed' },
}

function ActivityDialog({ entry, refund, onClose }) {
  const { beforeStatus, afterStatus, status, amountVnd, settledAmountVnd, externalRefundId, failureCode } = entry.changes || {}
  const current = afterStatus || status
  return (
    <PaymentDrawer centered title={actions[entry.action]?.label || entry.action} onClose={onClose}
      footer={<button className="ov-btn" onClick={onClose}>Đóng</button>}>
      <dl>
        <div><dt>Người thực hiện</dt><dd>{entry.adminDisplayName || 'Quản trị viên'}</dd></div>
        <div><dt>Thời gian</dt><dd>{formatDateTimeVi(entry.createdAt)}</dd></div>
        <div><dt>Mã lệnh</dt><dd>{refund.merchantRefundReference}</dd></div>
        <div>
          <dt>Tài khoản</dt>
          <dd>{refund.bankNameSnapshot} {maskedAccount(refund.maskedAccountNumberSnapshot)}</dd>
        </div>
        {(beforeStatus || current) && (
          <div>
            <dt>Trạng thái</dt>
            <dd>
              {beforeStatus && (refundLabels[beforeStatus] || beforeStatus) + ' → '}
              {refundLabels[current] || current || '—'}
            </dd>
          </div>
        )}
        {settledAmountVnd != null
          ? <div><dt>Thực hoàn</dt><dd>{money(settledAmountVnd)}</dd></div>
          : <div><dt>Số tiền</dt><dd>{money(amountVnd ?? refund.amountVnd)}</dd></div>}
        {externalRefundId && <div><dt>Mã chuyển khoản</dt><dd>{externalRefundId}</dd></div>}
        {failureCode && <div><dt>Lý do</dt><dd>{REFUND_FAILURE_CODE_LABELS[failureCode] || failureCode}</dd></div>}
      </dl>
      {entry.reason && <p className="pd-hint">{entry.reason}</p>}
    </PaymentDrawer>
  )
}

export function RefundActivity({ refund }) {
  const [selected, setSelected] = useState(null)
  return (
    <section className="rd-history">
      <h2>Nhật ký xử lý</h2>
      <ol>
        {refund.auditLogs.map(entry => {
          const { icon: Icon = FileText, label, tone = '' } = actions[entry.action] || {}
          const { dayMonth } = formatWeekdayAndDayMonthVi(entry.createdAt)
          return (
            <li key={entry.id}>
              <span className={tone}><Icon size={14} /></span>
              <div>
                <div className="rd-event">
                  <button aria-haspopup="dialog" onClick={() => setSelected(entry)}>
                    {label || entry.action}<ChevronRight size={14} />
                  </button>
                  <time dateTime={entry.createdAt} title={formatDateTimeVi(entry.createdAt)}>
                    {formatTimeVi(entry.createdAt)} · {dayMonth}
                  </time>
                </div>
                <p>{entry.adminDisplayName || 'Quản trị viên'}</p>
                {entry.reason && entry.reason !== refund.failureReason && <p className="rd-note">{entry.reason}</p>}
              </div>
            </li>
          )
        })}
      </ol>
      {selected && <ActivityDialog entry={selected} refund={refund} onClose={() => setSelected(null)} />}
    </section>
  )
}
