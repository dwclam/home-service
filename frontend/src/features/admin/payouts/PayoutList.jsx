import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatDateVi, formatTimeVi } from '../../../lib/date'
import { money } from '../dashboard/dashboard'
import { PageControls } from '../payments/PaymentList'
import { shortRef } from '../payments/paymentList'
import { maskedAccount } from '../refunds/refundList'
import { PayoutStatus } from './PayoutStatus'

function Partner({ name, email }) {
  return (
    <td className="partner">
      <strong title={name}>{name || '—'}</strong>
      {email && <small title={email}>{email}</small>}
    </td>
  )
}

function Destination({ bank, number }) {
  return (
    <td className="destination">
      <span className="block truncate" title={bank}>{bank || '—'}</span>
      {number && <small>{maskedAccount(number)}</small>}
    </td>
  )
}

function DateCell({ value }) {
  return (
    <td className="date">
      {formatDateVi(value)}
      {value && <small>{formatTimeVi(value)}</small>}
    </td>
  )
}

function OpenCell({ label }) {
  return (
    <td className="open">
      <button aria-label={'Xem chi tiết ' + label} aria-haspopup="dialog"><ChevronRight size={16} /></button>
    </td>
  )
}

function PayoutRow({ row, onOpen }) {
  return (
    <tr onClick={() => onOpen(row.id)}>
      <td className="booking">
        <Link className="order" to={'/admin/bookings/' + row.bookingId} onClick={e => e.stopPropagation()}>
          {row.bookingCode}
        </Link>
        <small title={row.merchantTransferReference}>{shortRef(row.merchantTransferReference)}</small>
      </td>
      <Partner name={row.providerBusinessName} email={row.providerEmail} />
      <Destination bank={row.bankCodeSnapshot} number={row.maskedAccountNumberSnapshot} />
      <td className="num amt"><strong>{money(row.amountVnd)}</strong></td>
      <td className="state"><PayoutStatus status={row.status} /></td>
      <DateCell value={row.requestedAt} />
      <OpenCell label={'phiếu ' + (row.merchantTransferReference || row.bookingCode)} />
    </tr>
  )
}

function BankRow({ row, onOpen }) {
  const name = row.businessName || row.displayName
  const provided = row.bankVerificationStatus !== 'NOT_PROVIDED'
  return (
    <tr onClick={() => onOpen(row.providerId)}>
      <Partner name={name} email={row.email} />
      <Destination bank={provided ? row.bankCode : null} number={provided ? row.maskedAccountNumber : null} />
      <td className="holder">
        {provided && row.accountHolderName
          ? <span className="block truncate" title={row.accountHolderName}>{row.accountHolderName}</span>
          : '—'}
      </td>
      <td className="state"><PayoutStatus bank status={row.bankVerificationStatus} /></td>
      <DateCell value={row.updatedAt} />
      <OpenCell label={'tài khoản ' + (name || row.email)} />
    </tr>
  )
}

export function PayoutList({ banks, data, onOpen, onChange }) {
  return (
    <>
      <div className="bk-table">
        <table className={banks ? 'banks' : 'payouts'} aria-label={banks ? 'Tài khoản nhận tiền' : 'Phiếu chi trả'}>
          <thead>
            <tr>
              {!banks && <th scope="col" className="booking">Đơn & mã phiếu</th>}
              <th scope="col" className="partner">Đối tác</th>
              <th scope="col" className="destination">Tài khoản nhận</th>
              {banks ? <th scope="col" className="holder">Chủ tài khoản</th> : <th scope="col" className="num">Số tiền</th>}
              <th scope="col" className="state">Trạng thái</th>
              <th scope="col" className="date">{banks ? 'Cập nhật' : 'Ngày lập'}</th>
              <th scope="col" aria-label="Xem chi tiết" />
            </tr>
          </thead>
          <tbody>
            {data.items.map(row => banks
              ? <BankRow key={row.providerId} row={row} onOpen={onOpen} />
              : <PayoutRow key={row.id} row={row} onOpen={onOpen} />)}
          </tbody>
        </table>
      </div>
      <PageControls data={data} itemName={banks ? 'đối tác' : 'phiếu chi trả'} onChange={onChange} />
    </>
  )
}
