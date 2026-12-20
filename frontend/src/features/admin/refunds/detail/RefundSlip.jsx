import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowRight, Check, Eye, EyeOff, Info } from 'lucide-react'
import { REFUND_FAILURE_CODE_LABELS } from '../../../../constants/status'
import { formatDateTimeVi } from '../../../../lib/date'
import { money } from '../../dashboard/dashboard'
import { CopyField } from '../../payments/PaymentPreview'
import { RefundStatus } from '../RefundStatus'
import { maskedAccount } from '../refundList'
import wallet from './wallet.svg'

const descriptions = {
  PENDING: 'Chuyển khoản thủ công',
  UNKNOWN: 'Cần đối chiếu với ngân hàng',
  SUCCEEDED: 'Hoàn tiền qua ngân hàng',
  FAILED: 'Lệnh đã đóng',
}

function ClosedAccountNumber({ number, masked }) {
  const [visible, setVisible] = useState(false)
  const label = visible ? 'Ẩn số tài khoản' : 'Hiện số tài khoản'
  const Icon = visible ? EyeOff : Eye
  return (
    <span className="rd-closed-number">
      <span aria-live="polite">{visible ? number : masked}</span>
      <button type="button" aria-label={label} title={label} onClick={() => setVisible(value => !value)}>
        <Icon size={18} aria-hidden="true" />
      </button>
    </span>
  )
}

function TransferActions({ uncertain, blocked, onAction }) {
  return (
    <div className="rd-result">
      {uncertain ? (
        <p className="rd-advice rd-caution">
          <AlertTriangle size={16} />Chưa rõ kết quả. Hãy kiểm tra sao kê trước khi xử lý và tránh chuyển tiền lần hai.
        </p>
      ) : (
        <p className="rd-advice"><Info size={16} />Chỉ xác nhận khi ngân hàng báo chuyển thành công.</p>
      )}
      <div className="rd-actions">
        <button className="ov-btn rd-fail" disabled={blocked} onClick={() => onAction('fail')}>
          Đánh dấu thất bại
        </button>
        <button className="ov-btn ov-primary" disabled={blocked} onClick={() => onAction('confirm')}>
          <Check size={16} />Xác nhận đã chuyển
        </button>
      </div>
    </div>
  )
}

function TransferResult({ refund, paymentLink }) {
  if (refund.status === 'FAILED') {
    return (
      <div className="rd-result">
        <h3>{REFUND_FAILURE_CODE_LABELS[refund.failureCode] || refund.failureCode}</h3>
        {refund.failureReason && <p>{refund.failureReason}</p>}
        <Link className="pd-link" {...paymentLink}>
          Kiểm tra khoản còn phải hoàn <ArrowRight size={15} />
        </Link>
      </div>
    )
  }
  if (refund.status !== 'SUCCEEDED') return null
  return (
    <dl className="rd-result">
      <div>
        <dt>Mã chuyển khoản</dt>
        <dd><CopyField value={refund.externalRefundId} label="mã chuyển khoản" /></dd>
      </div>
      <div><dt>Phí chuyển khoản</dt><dd>{money(refund.processingFeeVnd)}</dd></div>
      <div><dt>Đã xác nhận</dt><dd>{formatDateTimeVi(refund.settledAt)}</dd></div>
    </dl>
  )
}

export function RefundSlip({ refund, open, blocked, onAction, paymentLink }) {
  const { status, amountVnd, settledAmountVnd, accountNumberSnapshot, accountHolderNameSnapshot } = refund
  const amount = status === 'SUCCEEDED' ? settledAmountVnd ?? amountVnd : amountVnd
  const masked = maskedAccount(refund.maskedAccountNumberSnapshot)
  let accountNumber = masked
  if (open && accountNumberSnapshot) {
    accountNumber = <CopyField value={accountNumberSnapshot} label="số tài khoản" />
  } else if (!blocked && accountNumberSnapshot && (status === 'SUCCEEDED' || status === 'FAILED')) {
    accountNumber = <ClosedAccountNumber number={accountNumberSnapshot} masked={masked} />
  }

  return (
    <article className="rd-slip" aria-label="Phiếu chuyển khoản">
      <header className="rd-head">
        <div>
          <div aria-live="polite"><RefundStatus row={refund} /></div>
          <div className="rd-amount">
            {status === 'PENDING'
              ? <CopyField value={amount} label="số tiền">{money(amount)}</CopyField>
              : money(amount)}
          </div>
          <p>{descriptions[status]}</p>
        </div>
        <img src={wallet} alt="" width="166" height="124" />
      </header>
      <dl className="rd-account">
        <div><dt>Ngân hàng</dt><dd>{refund.bankNameSnapshot || '—'}</dd></div>
        <div><dt>Số tài khoản</dt><dd className="rd-number">{accountNumber}</dd></div>
        <div>
          <dt>Chủ tài khoản</dt>
          <dd>{open ? <CopyField value={accountHolderNameSnapshot} label="tên chủ tài khoản" />
            : accountHolderNameSnapshot || '—'}</dd>
        </div>
      </dl>
      <div className="rd-perforation" aria-hidden="true" />
      {open
        ? <TransferActions uncertain={status === 'UNKNOWN'} blocked={blocked} onAction={onAction} />
        : <TransferResult refund={refund} paymentLink={paymentLink} />}
    </article>
  )
}
