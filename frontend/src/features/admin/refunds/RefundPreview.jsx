import { useQuery } from '@tanstack/react-query'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { REFUND_FAILURE_CODE_LABELS, REFUND_REASON_LABELS } from '../../../constants/status'
import { formatDateTimeVi } from '../../../lib/date'
import { money } from '../dashboard/dashboard'
import { getAdminPaymentDetail } from '../paymentReconciliationApi'
import { PaymentDrawer } from '../payments/PaymentDrawer'
import { CopyField, Item } from '../payments/PaymentPreview'
import { kindLabels, refundInfo } from '../payments/paymentList'
import { RefundStatus } from './RefundStatus'
import { maskedAccount } from './refundList'

function BankAccount({ bank, maskedNumber, holder }) {
  return (
    <>
      <Item label="Ngân hàng">{bank || '—'}</Item>
      <Item label="Số tài khoản">{maskedAccount(maskedNumber)}</Item>
      <Item label="Chủ tài khoản">{holder || '—'}</Item>
    </>
  )
}

function RefundDetails({ row, detailState }) {
  const failure = REFUND_FAILURE_CODE_LABELS[row.failureCode] || row.failureCode
  return (
    <>
      <Item label="Mã lệnh"><CopyField value={row.merchantRefundReference} /></Item>
      {row.externalRefundId && <Item label="Mã chuyển khoản"><CopyField value={row.externalRefundId} /></Item>}
      {(failure || row.failureReason) && (
        <div className="note warning">
          <strong>{failure}</strong>
          {row.failureReason && <p>{row.failureReason}</p>}
        </div>
      )}
      {row.status === 'UNKNOWN' && (
        <p className="note caution">Kiểm tra kết quả với ngân hàng trước khi xác nhận để tránh chuyển tiền hai lần.</p>
      )}
      <h3>Tài khoản khi lập lệnh</h3>
      <BankAccount bank={row.bankNameSnapshot} maskedNumber={row.maskedAccountNumberSnapshot}
        holder={row.accountHolderNameSnapshot} />
      <h3>Lịch sử xử lý</h3>
      <ol className="history">
        {row.status === 'SUCCEEDED' && (
          <li>
            <strong>Đã xác nhận chuyển khoản</strong>
            <small>{formatDateTimeVi(row.settledAt)}</small>
            <small>{row.processedByAdminEmail}</small>
          </li>
        )}
        {row.status === 'FAILED' && (
          <li>
            <strong>Ghi nhận chuyển thất bại</strong>
            {row.updatedAt && <small>Cập nhật {formatDateTimeVi(row.updatedAt)}</small>}
            <small>{row.processedByAdminEmail}</small>
          </li>
        )}
        {row.status === 'UNKNOWN' && <li><strong>Đang đối soát với ngân hàng</strong></li>}
        <li><strong>Đã lập lệnh hoàn tiền</strong><small>{formatDateTimeVi(row.requestedAt)}</small></li>
      </ol>
      <Link className="ov-link related" to={'/admin/payments/' + row.paymentTransactionId} state={detailState}>
        Xem giao dịch thu <ArrowRight />
      </Link>
    </>
  )
}

// Chỉ lấy thông tin khi mở khung xem nhanh. Không lưu số tài khoản đầy đủ vào bộ nhớ truy vấn.
async function loadMaskedAccount(id, signal) {
  const { customerRefundBankAccount: account } = await getAdminPaymentDetail(id, { signal })
  if (!account) return null
  const { bankName, maskedAccountNumber, accountHolderName, updatedAt } = account
  return { bankName, maskedAccountNumber, accountHolderName, updatedAt }
}

function CurrentAccount({ paymentId }) {
  const { data: account, isPending, isError, refetch } = useQuery({
    queryKey: ['admin', 'refund-account', paymentId],
    queryFn: ({ signal }) => loadMaskedAccount(paymentId, signal),
    gcTime: 0,
  })
  if (isPending) return <p className="ov-note" role="status">Đang tải tài khoản nhận…</p>
  if (isError) return (
    <p className="ov-note" role="alert">
      Không tải được tài khoản nhận. <button className="ov-link" onClick={() => refetch()}>Thử lại</button>
    </p>
  )
  if (!account) return <p className="note">Chưa có thông tin tài khoản nhận hoàn.</p>
  return (
    <>
      {account.updatedAt && <p className="ov-note">Khách cập nhật lúc {formatDateTimeVi(account.updatedAt)}</p>}
      <BankAccount bank={account.bankName} maskedNumber={account.maskedAccountNumber} holder={account.accountHolderName} />
    </>
  )
}

function WaitingDetails({ row }) {
  return (
    <>
      <Item label="Mã giao dịch"><CopyField value={row.merchantReference} /></Item>
      <Item label="Khoản thu">{kindLabels[row.kind] || row.kind}</Item>
      <Item label="Lý do hoàn">{REFUND_REASON_LABELS[row.refundReason] || row.refundReason || '—'}</Item>
      <Item label="Đã thu">{money(row.receivedAmountVnd)}</Item>
      <Item label="Cần hoàn">{money(row.refundDueVnd)}</Item>
      <Item label="Đã hoàn">{money(row.refundedAmountVnd)}</Item>
      <h3>Tài khoản nhận hiện tại</h3>
      {row.refundBankAccountSubmitted ? <CurrentAccount paymentId={row.id} /> : (
        <p className="note">Khách chưa cung cấp tài khoản nhận hoàn.</p>
      )}
    </>
  )
}

export function RefundPreview({ queue, row, onClose, detailState }) {
  const settled = !queue && row.status === 'SUCCEEDED'
  const amount = queue ? refundInfo(row).remaining : settled ? row.settledAmountVnd : row.amountVnd
  return (
    <PaymentDrawer title={queue ? 'Khoản chưa lập lệnh' : 'Xem nhanh lệnh hoàn'} onClose={onClose} footer={
      <>
        <button className="ov-btn" onClick={onClose}>Đóng</button>
        <Link className="ov-btn ov-primary" to={(queue ? '/admin/payments/' : '/admin/refunds/') + row.id}
          state={detailState}>
          {queue ? 'Mở giao dịch' : 'Mở chi tiết'} <ArrowRight size={16} />
        </Link>
      </>
    }>
      <div className="lead">
        <div>
          <small>{queue ? 'Còn phải hoàn' : settled ? 'Đã hoàn' : 'Số tiền theo lệnh'}</small>
          <h3>{money(amount)}</h3>
        </div>
        <RefundStatus row={row} queue={queue} />
      </div>
      <Item label="Đơn đặt lịch">
        <Link className="order" to={'/admin/bookings/' + row.bookingId}>{row.bookingCode}</Link>
      </Item>
      <Item label="Khách hàng">{row.customerDisplayName || '—'}<small>{row.customerEmail}</small></Item>
      {queue ? <WaitingDetails row={row} /> : <RefundDetails row={row} detailState={detailState} />}
    </PaymentDrawer>
  )
}
