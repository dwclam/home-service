import { useEffect, useRef, useState } from 'react'
import { CircleHelp, Info, X } from 'lucide-react'
import { ToolbarSearch } from '../bookings/BookingToolbar'
import { PaymentDrawer } from '../payments/PaymentDrawer'
import { PayoutStatusFilter } from './PayoutStatus'

function PayoutHelp({ banks, onSwitch }) {
  const [open, setOpen] = useState(false)
  const label = banks ? 'Cách xác minh' : 'Lập phiếu ở đâu?'
  const close = () => setOpen(false)
  return (
    <>
      <button className="payout-help" aria-label={label} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <CircleHelp size={16} /><span>{label}</span>
      </button>
      {open && (
        <PaymentDrawer centered title={banks ? 'Xác minh tài khoản' : 'Lập phiếu chi trả'} onClose={close}
          footer={banks ? <button className="ov-btn" onClick={close}>Đóng</button> : (
            <button className="ov-btn ov-primary" onClick={() => onSwitch(true)}>Xem tài khoản nhận tiền</button>
          )}>
          {banks ? (
            <ol className="payout-steps">
              <li>Lọc <strong>Chờ xác minh</strong> và chọn đúng đối tác theo tên, email.</li>
              <li>Kiểm tra ngân hàng, số tài khoản và tên chủ tài khoản.</li>
              <li>Chọn <strong>Xác minh tài khoản</strong> khi các thông tin đã khớp.</li>
            </ol>
          ) : (
            <>
              <ol className="payout-steps">
                <li>Vào <strong>Đơn đặt lịch</strong> và mở đơn cần chi trả.</li>
                <li>Trong tab <strong>Đối soát</strong>, kiểm tra kết quả đã chốt và số tiền còn phải trả.</li>
                <li>Khi tài khoản đã được xác minh và đơn đủ điều kiện, chọn <strong>Lập phiếu chi trả NCC</strong>.</li>
              </ol>
              <p className="pd-hint"><Info size={16} />Phiếu đã lập sẽ xuất hiện ở đây để bạn ghi nhận kết quả chuyển khoản.</p>
            </>
          )}
        </PaymentDrawer>
      )}
    </>
  )
}

export function PayoutToolbar({ banks, onSwitch, filters, onChange, bookingId, onClearBooking }) {
  const [draft, setDraft] = useState(null)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  function search(value) {
    clearTimeout(timer.current)
    setDraft(null)
    const keyword = value.trim()
    if (keyword !== filters.keyword) onChange({ keyword })
  }

  function type(value) {
    clearTimeout(timer.current)
    setDraft(value)
    timer.current = setTimeout(() => search(value), 350)
  }

  return (
    <>
      <div className="topline">
        <div className="bk-tabs" role="group" aria-label="Loại danh sách">
          <button aria-pressed={!banks} onClick={() => onSwitch(false)}>Phiếu chi trả</button>
          <button aria-pressed={banks} onClick={() => onSwitch(true)}>Tài khoản nhận tiền</button>
        </div>
        <PayoutHelp banks={banks} onSwitch={onSwitch} />
      </div>
      <div className="bk-toolbar" onKeyDown={event => {
        if (event.key === 'Escape' && event.target.closest('.bk-search')) search('')
      }}>
        <ToolbarSearch value={draft ?? filters.keyword} setValue={type} onSearch={search}
          placeholder={banks ? 'Tìm đối tác, email, ngân hàng' : 'Tìm đối tác, mã đơn, phiếu hoặc giao dịch'} />
        <PayoutStatusFilter bank={banks} status={filters.status} onChange={onChange} />
      </div>
      {bookingId && (
        <div className="bk-filters">
          <button onClick={onClearBooking}>Đơn #{bookingId} <X aria-label="Bỏ lọc theo đơn" /></button>
        </div>
      )}
    </>
  )
}
