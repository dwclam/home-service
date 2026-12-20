import { Link } from 'react-router-dom'
import { ArrowUpRight, ChevronRight, Clock3, CreditCard, RotateCcw } from 'lucide-react'
import { StatusBadge } from '../../../../components/ui/StatusBadge'
import {
  BOOKING_STATUS, getPaymentDisplayStatus, PAYMENT_DISPLAY_STATUS_CONFIG, SETTLEMENT_STATUS_CONFIG,
} from '../../../../constants/status'
import { formatDateTimeVi } from '../../../../lib/date'
import { money } from '../../dashboard/dashboard'
import { kindLabels } from '../../payments/paymentList'
import { CopyField } from '../../payments/PaymentPreview'
import { initialFilters as refundFilters } from '../../refunds/refundList'
import { BookingInfoDialog } from './BookingInfoDialog'
import { BookingAudit } from './BookingHistory'
import { BookingSettlement } from './BookingSettlement'

function paymentTotals(booking, info, transactions) {
  const collected = booking.grossCollectedVnd ?? info?.computedGrossCollectedVnd
    ?? transactions.reduce((sum, tx) => tx.status === 'SUCCEEDED' ? sum + Number(tx.receivedAmountVnd ?? 0) : sum, 0)
  return {
    collected: Number(collected),
    refunded: Number(info?.computedRefundedVnd ?? booking.refundedVnd ?? 0),
    remaining: info?.computedRemainingRefundVnd == null ? null : Number(info.computedRemainingRefundVnd),
  }
}

function Transaction({ tx, refundSettled }) {
  const status = getPaymentDisplayStatus(tx.status, tx.allocationStatus)
  const applied = status === 'SUCCEEDED_APPLIED'
  const kind = kindLabels[tx.kind] || 'Thanh toán'
  const gateway = tx.processor === 'VNPAY' ? 'VNPay' : tx.processor
  const linkLabel = tx.refundDueVnd > 0 && !refundSettled
    ? 'Xử lý hoàn tiền'
    : 'Giao dịch' + (gateway ? ' ' + gateway : '')
  return (
    <div className="bd-receipt">
      <span className="bd-icon"><CreditCard size={17} /></span>
      <BookingInfoDialog className="bd-transaction" title={kind}
        label={applied ? 'Đã thu ' + kind.toLowerCase() : kind}>
        <dl>
          <div><dt>Mã tham chiếu</dt><dd>{tx.merchantReference || (tx.id ? '#' + tx.id : '—')}</dd></div>
          <div><dt>Cần thu</dt><dd>{money(tx.expectedAmountVnd)}</dd></div>
          <div><dt>Thực nhận</dt><dd>{money(tx.receivedAmountVnd)}</dd></div>
          <div><dt>Cần hoàn</dt><dd>{tx.refundDueVnd ? money(tx.refundDueVnd) : '—'}</dd></div>
          <div><dt>Thời gian</dt><dd>{formatDateTimeVi(tx.succeededAt || tx.createdAt)}</dd></div>
        </dl>
      </BookingInfoDialog>
      {applied ? <strong className="bd-value">{money(tx.receivedAmountVnd)}</strong>
        : <StatusBadge className="bd-value" status={status} configMap={PAYMENT_DISPLAY_STATUS_CONFIG} />}
      {tx.id && (
        <Link className="pd-link" to={'/admin/payments/' + tx.id}>
          {linkLabel} <ArrowUpRight size={13} />
        </Link>
      )}
    </div>
  )
}

function RefundBank({ bank }) {
  return (
    <BookingInfoDialog title="Tài khoản nhận hoàn tiền" className="pd-link bd-bank">
      {bank ? (
        <dl>
          <div><dt>Ngân hàng</dt><dd>{bank.bankName}</dd></div>
          <div>
            <dt>Số tài khoản</dt>
            <dd>{bank.accountNumber
              ? <CopyField value={bank.accountNumber} label="số tài khoản" />
              : bank.maskedAccountNumber}</dd>
          </div>
          <div><dt>Chủ tài khoản</dt><dd>{bank.accountHolderName}</dd></div>
        </dl>
      ) : <p className="pd-note mt-2">Khách hàng chưa cung cấp thông tin tài khoản nhận hoàn tiền.</p>}
    </BookingInfoDialog>
  )
}

function Payments({ booking, transactions, totals, status, onTab }) {
  const { depositPercent, depositAmountVnd, balanceAmountVnd, totalAmountVnd, customerRefundBankAccount } = booking
  const showBank = customerRefundBankAccount || transactions.some(tx => Number(tx.refundDueVnd) > 0)
  const refundSettled = totals.refunded > 0 && totals.remaining === 0
  const hasBalanceTransaction = transactions.some(tx => tx.kind === 'BALANCE')
  const cancelledBeforeBalance = booking.status === BOOKING_STATUS.CANCELLED && !hasBalanceTransaction
    && Number(balanceAmountVnd) > 0 && totals.collected <= Number(depositAmountVnd)
  const awaitingBalance = [BOOKING_STATUS.CONFIRMED, BOOKING_STATUS.IN_PROGRESS].includes(booking.status)
    && !hasBalanceTransaction && Number(balanceAmountVnd) > 0 && totals.collected < Number(totalAmountVnd)
    && transactions.some(tx => tx.kind === 'DEPOSIT' && tx.status === 'SUCCEEDED' && tx.allocationStatus === 'APPLIED')
  const orders = { ...refundFilters, bookingId: String(booking.id) }

  return (
    <>
      <div className="bd-content bd-payments">
        <div className="bd-line bd-price">
          <span>Giá trị đơn hàng</span><strong>{money(totalAmountVnd)}</strong>
        </div>
        <div className="bd-info">
          <span>Cọc{depositPercent != null && ' ' + depositPercent + '%'} · {money(depositAmountVnd)}</span>
          {cancelledBeforeBalance
            ? <span>Không thu {money(balanceAmountVnd)} còn lại do đơn đã hủy</span>
            : <span>Phần còn lại · {money(balanceAmountVnd)}</span>}
        </div>
        {transactions.map(tx => <Transaction key={tx.id} tx={tx} refundSettled={refundSettled} />)}
        {!transactions.length && <p className="pd-note mt-4">Chưa có giao dịch thanh toán.</p>}
        {awaitingBalance && (
          <div className="bd-receipt">
            <span className="bd-icon"><Clock3 size={17} /></span>
            <p>Chưa thu phần còn lại</p>
            <strong className="bd-value">{money(balanceAmountVnd)}</strong>
            <small>Sau khi hoàn thành dịch vụ</small>
          </div>
        )}
        {totals.refunded > 0 && (
          <div className="bd-receipt">
            <span className="bd-icon bd-green"><RotateCcw size={17} /></span>
            <p>Đã hoàn cho khách</p>
            <strong className="bd-value">{money(totals.refunded)}</strong>
            <Link className="pd-link" to="/admin/refunds" state={{ paymentList: { list: 'refunds', queue: false, orders } }}>
              Lệnh hoàn tiền <ArrowUpRight size={13} />
            </Link>
          </div>
        )}
        {totals.remaining > 0 && (
          <div className="bd-line bd-due"><span>Còn phải hoàn khách</span><strong>{money(totals.remaining)}</strong></div>
        )}
      </div>
      <div className="bd-line bd-bottom">
        {status && <StatusBadge status={status} configMap={SETTLEMENT_STATUS_CONFIG} />}
        {showBank && <RefundBank bank={customerRefundBankAccount} />}
        <button className="pd-link" onClick={() => onTab('settlement')}>Xem đối soát <ChevronRight size={14} /></button>
      </div>
    </>
  )
}

export function BookingFinance({ booking, settlementInfo, tab, onTab, ...actions }) {
  const status = settlementInfo?.settlementStatus || booking.settlement?.settlementStatus
  const transactions = Array.isArray(booking.paymentTransactions) ? booking.paymentTransactions : []
  const totals = paymentTotals(booking, settlementInfo, transactions)
  const hasLogs = Array.isArray(booking.adminAuditLogs) && booking.adminAuditLogs.length > 0
  const active = tab === 'audit' && !hasLogs ? 'payments' : tab

  return (
    <section className="pd-card bd-finance">
      <div className="pd-tabs" role="group" aria-label="Tài chính đơn hàng">
        <button aria-pressed={active === 'payments'} onClick={() => onTab('payments')}>Thanh toán</button>
        <button aria-pressed={active === 'settlement'} onClick={() => onTab('settlement')}>Đối soát</button>
        {hasLogs && (
          <button aria-pressed={active === 'audit'} onClick={() => onTab('audit')}>
            <span>Nhật ký quản trị</span><span>Nhật ký</span>
          </button>
        )}
      </div>
      {active === 'payments' && (
        <Payments booking={booking} transactions={transactions} totals={totals} status={status} onTab={onTab} />
      )}
      {active === 'settlement' && (
        <BookingSettlement booking={booking} info={settlementInfo} status={status} totals={totals} {...actions} />
      )}
      {active === 'audit' && (
        <div className="bd-content"><BookingAudit logs={booking.adminAuditLogs} /></div>
      )}
    </section>
  )
}
