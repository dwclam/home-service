import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { AlertTriangle, BriefcaseBusiness, ExternalLink, Info, RefreshCw } from 'lucide-react'
import { formatDateTimeVi } from '../../../lib/date'
import { money } from '../dashboard/dashboard'
import { PaymentDrawer } from '../payments/PaymentDrawer'
import { CopyField } from '../payments/PaymentPreview'
import { getAdminPayoutDetail, getAdminProviderBankAccountDetail } from '../settlementAndPayoutApi'
import { PayoutActionDialog } from './PayoutActionDialog'
import { PayoutStatus } from './PayoutStatus'

function Partner({ name, email }) {
  return (
    <div className="payout-partner">
      <BriefcaseBusiness size={18} aria-hidden="true" />
      <div><strong>{name || 'Đối tác'}</strong>{email && <small>{email}</small>}</div>
    </div>
  )
}

function BankDetails({ code, number, masked, holder }) {
  return (
    <dl>
      <div><dt>Ngân hàng</dt><dd>{code || '—'}</dd></div>
      <div>
        <dt>Số tài khoản</dt>
        <dd className="payout-number">
          {number ? <CopyField label="số tài khoản" value={number} /> : masked || '—'}
        </dd>
      </div>
      <div>
        <dt>Chủ tài khoản</dt>
        <dd className="uppercase"><CopyField label="tên chủ tài khoản" value={holder} /></dd>
      </div>
    </dl>
  )
}

function AccountInfo({ account }) {
  const provided = account.bankVerificationStatus !== 'NOT_PROVIDED' && account.accountNumber
  return (
    <>
      <Partner name={account.businessName || account.displayName} email={account.email} />
      {provided ? (
        <>
          <BankDetails code={account.bankCode} number={account.accountNumber} holder={account.accountHolderName} />
          {account.bankVerifiedAt && (
            <dl><div><dt>Đã xác minh lúc</dt><dd>{formatDateTimeVi(account.bankVerifiedAt)}</dd></div></dl>
          )}
          {account.bankVerificationStatus === 'PENDING' && (
            <p className="pd-hint"><Info size={16} />Đối chiếu số tài khoản và tên chủ tài khoản với thông tin đối tác trước khi xác minh.</p>
          )}
        </>
      ) : (
        <p className="pd-hint"><Info size={16} />Đối tác chưa cung cấp đủ thông tin tài khoản nhận tiền.</p>
      )}
    </>
  )
}

function PayoutInfo({ payout }) {
  return (
    <>
      <div className="payout-amount">
        <CopyField label="số tiền" value={payout.amountVnd}>{money(payout.amountVnd)}</CopyField>
      </div>
      <Partner name={payout.providerBusinessName} email={payout.providerEmail} />
      <BankDetails code={payout.bankCodeSnapshot} number={payout.accountNumberSnapshot}
        masked={payout.maskedAccountNumberSnapshot} holder={payout.accountHolderNameSnapshot} />
      <dl>
        <div>
          <dt>Đơn đặt lịch</dt>
          <dd><Link className="ov-link" to={'/admin/bookings/' + payout.bookingId}>{payout.bookingCode}</Link></dd>
        </div>
        <div><dt>Mã phiếu</dt><dd><CopyField label="mã phiếu" value={payout.merchantTransferReference} /></dd></div>
        {payout.settledAt && <div><dt>Ghi nhận lúc</dt><dd>{formatDateTimeVi(payout.settledAt)}</dd></div>}
        {payout.externalTransferReference && (
          <div><dt>Mã chuyển khoản</dt><dd><CopyField label="mã chuyển khoản" value={payout.externalTransferReference} /></dd></div>
        )}
        {payout.processingFeeVnd != null && (
          <div><dt>Phí chuyển khoản</dt><dd>{money(payout.processingFeeVnd)}</dd></div>
        )}
        {/^https?:\/\//i.test(payout.receiptUrl) && (
          <div>
            <dt>Chứng từ</dt>
            <dd><a className="ov-link" href={payout.receiptUrl} target="_blank" rel="noopener noreferrer">
              Xem biên lai <ExternalLink size={14} />
            </a></dd>
          </div>
        )}
      </dl>
      {payout.status === 'PENDING' && (
        <p className="pd-hint">
          <Info size={16} />Chuyển tiền qua ngân hàng theo thông tin trên phiếu. Sau khi ngân hàng báo thành công, nhập mã chuyển khoản để xác nhận.
        </p>
      )}
      {payout.status === 'UNKNOWN' && (
        <p className="pd-hint payout-warning">
          <AlertTriangle size={16} />Kiểm tra sao kê trước khi ghi nhận kết quả. Không chuyển lại khi chưa rõ kết quả giao dịch cũ.
        </p>
      )}
      {payout.status === 'FAILED' && (
        <>
          {payout.failureReason && (
            <div className="pd-hint payout-error">
              <AlertTriangle size={16} /><div><b>Lý do thất bại</b><p>{payout.failureReason}</p></div>
            </div>
          )}
          <p className="payout-note">Phiếu giữ tài khoản tại thời điểm lập. Kiểm tra tài khoản hiện tại của đối tác trước khi lập phiếu mới từ đơn hàng.</p>
        </>
      )}
    </>
  )
}

function Actions({ data, bank, onAction, onCheckAccount, onClose }) {
  if (bank) {
    if (data.bankVerificationStatus === 'PENDING' && data.accountNumber) {
      return <button className="ov-btn ov-primary" onClick={() => onAction('verify')}>Xác minh tài khoản</button>
    }
    if (data.bankVerificationStatus === 'VERIFIED') {
      return <button className="ov-btn payout-danger" onClick={() => onAction('unverify')}>Gỡ xác minh</button>
    }
  } else if (data.status === 'PENDING' || data.status === 'UNKNOWN') {
    return (
      <>
        <button className="ov-btn payout-danger" onClick={() => onAction('fail')}>Báo thất bại</button>
        <button className="ov-btn ov-primary" onClick={() => onAction('confirm')}>Xác nhận đã chuyển</button>
      </>
    )
  } else if (data.status === 'FAILED') {
    return <button className="ov-btn ov-primary" onClick={() => onCheckAccount(data)}>Kiểm tra tài khoản</button>
  }
  return <button className="ov-btn" onClick={onClose}>Đóng</button>
}

export function PayoutDialog({ id, bank = false, onClose, onCheckAccount, onConflict }) {
  const [action, setAction] = useState(null)
  const load = bank ? getAdminProviderBankAccountDetail : getAdminPayoutDetail
  const { data, isFetching, error, refetch } = useQuery({
    queryKey: ['payout-detail', bank ? 'bank' : 'payout', id],
    queryFn: ({ signal }) => load(id, { signal }),
    gcTime: 0,
    staleTime: 0,
    refetchOnReconnect: false,
  })
  const title = bank ? 'Tài khoản nhận tiền' : 'Chi tiết phiếu chi trả'
  const timestamp = bank ? data?.updatedAt : data?.requestedAt
  const ready = data && !error && !isFetching

  function reload() {
    setAction(null)
    refetch()
  }

  function handleConflict() {
    reload()
    onConflict()
  }

  if (ready && action) {
    return <PayoutActionDialog action={action} data={data} onBack={() => setAction(null)}
      onClose={onClose} onConflict={handleConflict} />
  }

  return (
    <PaymentDrawer centered title={title} onClose={onClose} footer={ready && (
      <Actions bank={bank} data={data} onAction={setAction} onCheckAccount={onCheckAccount} onClose={onClose} />
    )}>
      {isFetching ? (
        <div className="ov-empty" role="status">Đang tải chi tiết…</div>
      ) : !ready ? (
        <div className="ov-empty" role="alert">
          {error?.response?.data?.message || 'Không thể tải thông tin chi tiết.'}
          <button className="ov-link" onClick={reload}>Thử lại</button>
        </div>
      ) : (
        <>
          <div className="payout-summary">
            <PayoutStatus bank={bank} status={bank ? data.bankVerificationStatus : data.status} />
            {timestamp && <span>{bank ? 'Cập nhật' : 'Lập lúc'} {formatDateTimeVi(timestamp)}</span>}
            <button aria-label="Làm mới chi tiết" onClick={reload}><RefreshCw size={15} /></button>
          </div>
          {bank ? <AccountInfo account={data} /> : <PayoutInfo payout={data} />}
        </>
      )}
    </PaymentDrawer>
  )
}
