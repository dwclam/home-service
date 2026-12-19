import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Copy, TimerOff, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { SETTLEMENT_STATUS_CONFIG } from '../../../constants/status'
import { formatDateTimeVi, formatDateVi } from '../../../lib/date'
import { money } from '../dashboard/dashboard'
import { BookingStatus, Service } from './BookingSummary'
import { initialFilters, settlementLabel, timeSlot } from './bookingList'

function Dialog({ title, onClose, children, footer, confirm = false }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className={'ov-dialog ov-drawer ' + (confirm ? 'bk-confirm' : 'bk-drawer')}
      aria-labelledby="bk-dialog-title" onCancel={onClose}
      onClick={e => { if (e.target === ref.current) onClose() }}>
      <div>
        <div className="ov-cap">
          <h2 id="bk-dialog-title">{title}</h2>
          <button aria-label="Đóng" onClick={onClose}><X size={19} /></button>
        </div>
        <div className="ov-details">{children}</div>
        <footer>{footer}</footer>
      </div>
    </dialog>
  )
}

export function BookingFilters({ query, apply, onClose }) {
  const [draft, setDraft] = useState(() => ({
    from: query.from, to: query.to, settlementStatus: query.settlementStatus, dateFilterType: query.dateFilterType,
  }))
  const invalid = draft.from && draft.to && draft.from > draft.to
  const field = key => ({
    value: draft[key], onChange: e => setDraft({ ...draft, [key]: e.target.value }),
  })
  return (
    <Dialog title="Bộ lọc đơn hàng" onClose={onClose} footer={
      <>
        <button className="ov-btn" onClick={() => setDraft(initialFilters)}>Đặt lại</button>
        <button form="bk-form" className="ov-btn ov-primary" disabled={!!invalid}>Áp dụng</button>
      </>
    }>
      <form id="bk-form" onSubmit={e => {
        e.preventDefault()
        if (!invalid) apply(draft)
      }}>
        <label>Trạng thái đối soát
          <select {...field('settlementStatus')}>
            <option value="ALL">Tất cả đối soát</option>
            {Object.keys(SETTLEMENT_STATUS_CONFIG).map(key =>
              <option value={key} key={key}>{settlementLabel(key)}</option>
            )}
          </select>
        </label>
        <label>Lọc theo
          <select {...field('dateFilterType')}>
            <option value="STARTS_AT">Ngày hẹn</option>
            <option value="CREATED_AT">Ngày tạo đơn</option>
          </select>
        </label>
        <div className="bk-dates">
          <label>Từ ngày<input type="date" {...field('from')} /></label>
          <label>Đến ngày<input type="date" {...field('to')} /></label>
        </div>
        {invalid && <p className="ov-red" role="alert">Ngày kết thúc phải từ ngày bắt đầu trở đi.</p>}
      </form>
    </Dialog>
  )
}

async function copyCode(code) {
  try {
    await navigator.clipboard.writeText(code)
    toast.success('Đã sao chép mã đơn.')
  } catch {
    toast.error('Không thể sao chép. Hãy chọn mã đơn để sao chép thủ công.')
  }
}

export function BookingPreview({ data, index, move, onClose }) {
  const row = data.items[index]
  const position = data.page * data.size + index + 1
  return (
    <Dialog title="Xem nhanh đơn hàng" onClose={onClose} footer={
      <>
        <button className="ov-btn" disabled={position <= 1} onClick={() => move(index - 1)}>
          <ChevronLeft size={15} /> Đơn trước
        </button>
        <span aria-live="polite">{position} / {data.totalElements}</span>
        <button className="ov-btn" disabled={position >= data.totalElements} onClick={() => move(index + 1)}>
          Đơn sau <ChevronRight size={15} />
        </button>
      </>
    }>
      <div key={row.id}>
        <Service row={row} />
        <div className="flex items-center justify-between my-3 gap-2 flex-wrap">
          <BookingStatus status={row.status} />
          <button className="ov-link" onClick={() => copyCode(row.bookingCode)}><Copy /> Sao chép mã</button>
        </div>
        <h3>Lịch hẹn</h3>
        <div className="ov-row">Ngày thực hiện <b>{formatDateVi(row.startsAt)}</b></div>
        <div className="ov-row">Khung giờ <b>{timeSlot(row)}</b></div>
        <div className="ov-row">Thời điểm tạo <b>{formatDateTimeVi(row.createdAt)}</b></div>
        <h3>Liên hệ</h3>
        <div className="ov-row">Khách hàng <b>{row.customer?.displayName || '—'}<small>{row.customer?.phone || row.customer?.email}</small></b></div>
        <div className="ov-row">Nhà cung cấp <b>{row.provider?.businessName || '—'}<small>{row.provider?.phone || row.provider?.email}</small></b></div>
        <h3>Giá trị đơn hàng</h3>
        <div className="ov-row">Tiền cọc <b>{money(row.depositAmountVnd)}</b></div>
        <div className="ov-row">Phần còn lại <b>{money(row.balanceAmountVnd)}</b></div>
        <div className="ov-row ov-summary">Tổng tiền <b>{money(row.totalAmountVnd)}</b></div>
        <div className="ov-row">Đối soát <b>{settlementLabel(row.settlementStatus)}</b></div>
        <Link className="ov-btn ov-primary mt-4" to={'/admin/bookings/' + row.id}>Xem chi tiết đơn hàng</Link>
      </div>
    </Dialog>
  )
}

export function ExpireConfirmation({ onClose, onConfirm }) {
  return (
    <Dialog title="Quét đơn quá hạn?" confirm onClose={onClose} footer={
      <>
        <button className="ov-btn" onClick={onClose}>Hủy</button>
        <button className="ov-btn ov-primary" onClick={onConfirm}><TimerOff size={16} /> Xác nhận quét</button>
      </>
    }>
      <p>Hệ thống sẽ chuyển các đơn quá hạn chờ xác nhận hoặc chờ đặt cọc sang trạng thái <strong>Hết hạn</strong>.</p>
      <p className="mt-3">Thao tác áp dụng cho <strong>tất cả đơn hàng</strong>, kể cả các đơn ngoài bộ lọc hiện tại.</p>
    </Dialog>
  )
}
