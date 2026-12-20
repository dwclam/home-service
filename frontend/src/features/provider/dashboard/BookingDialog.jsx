import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CircleCheck, Clock3, Info, MessageSquare, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { BOOKING_STATUS, BOOKING_STATUS_CONFIG } from '../../../constants/status'
import { acceptProviderBooking, rejectProviderBooking } from '../../booking/api'
import { RejectBookingModal } from '../../booking/components/RejectBookingModal'
import { notifyNavBadgesRefresh } from '../../notifications/useNavBadges'
import { formatVndShort } from '../utils/availabilityTimeline'
import { appointmentTime, responseDeadline } from './schedule'

export function BookingDialog({ booking, now, onClose }) {
  const client = useQueryClient()
  const dialog = useRef(null)
  const [rejecting, setRejecting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { id, version, status, ward, city, addressLine } = booking
  const location = [addressLine, ward, city].filter(Boolean).join(', ')
  const waiting = status === BOOKING_STATUS.PENDING_PROVIDER
  const deadline = responseDeadline(booking, now)
  const canRespond = waiting && !deadline?.expired
  const StatusIcon = waiting || status === BOOKING_STATUS.IN_PROGRESS ? Clock3 : CircleCheck

  useEffect(() => {
    const element = dialog.current
    if (rejecting) return
    element.showModal()
    return () => element.close()
  }, [rejecting])

  function closeAndRefresh() {
    onClose()
    client.invalidateQueries({ queryKey: ['bookings'] })
    notifyNavBadgesRefresh()
  }

  async function respond(payload) {
    if (busy || !waiting) return
    if (responseDeadline(booking, new Date())?.expired) {
      toast.error('Đã hết hạn phản hồi đơn đặt lịch.')
      closeAndRefresh()
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = payload
        ? await rejectProviderBooking(id, payload)
        : await acceptProviderBooking(id, { version })
      toast.success(result.message)
      closeAndRefresh()
    } catch (err) {
      const { data, status: httpStatus } = err.response ?? {}
      if ((data?.code ?? err.code) === 'DATA_CONFLICT' || (httpStatus ?? err.status) === 409) {
        toast.error(data?.message || 'Đơn hàng đã thay đổi trạng thái. Đang tải lại dữ liệu…')
        closeAndRefresh()
      } else {
        const message = data?.message || err.message || 'Không thể phản hồi đơn. Vui lòng thử lại.'
        if (rejecting) toast.error(message)
        else setError(message)
      }
    } finally {
      setBusy(false)
    }
  }

  if (rejecting) {
    return (
      <RejectBookingModal isOpen booking={booking} onClose={() => { if (!busy) setRejecting(false) }}
        onConfirmReject={(_, payload) => respond(payload)} />
    )
  }

  return (
    <dialog ref={dialog} className="np-dialog" aria-labelledby="np-detail-title"
      onCancel={event => { if (busy) event.preventDefault(); else onClose() }}
      onClick={event => { if (event.target === dialog.current && !busy) onClose() }}>
      <div>
        <header className="flex items-center justify-between border-b border-[#e5edf7] px-5 py-4">
          <h2 className="font-display text-xl text-ink font-bold" id="np-detail-title">Chi tiết đơn</h2>
          <button className="np-icon" disabled={busy} aria-label="Đóng" onClick={onClose}><X size={17} /></button>
        </header>
        <div className="p-5">
          <div className="flex justify-between items-center gap-2 flex-wrap">
            <span className={'flex gap-1.5 items-center font-medium ' + BOOKING_STATUS_CONFIG[status].textClass}>
              <StatusIcon size={15} />{BOOKING_STATUS_CONFIG[status].label}
            </span>
            <span className="text-[#586e8a]">{booking.bookingCode}</span>
          </div>
          <h3 className="font-display font-bold text-[21px] text-ink mt-1 mb-4">{booking.serviceTitle}</h3>
          <dl>
            <dt>Lịch hẹn</dt><dd>{appointmentTime(booking, now)}</dd>
            <dt>Người nhận</dt><dd>{booking.recipientName || '—'}</dd>
            <dt>{addressLine ? 'Địa chỉ' : 'Khu vực'}</dt><dd>{location || '—'}</dd>
            <dt>Giá trị đơn</dt><dd className="font-display text-xl text-ink font-bold">{formatVndShort(booking.totalAmountVnd)}</dd>
            {deadline && (
              <>
                <dt>Phản hồi trước</dt>
                <dd className="text-amber-700">{deadline.expired ? 'Đã hết hạn' : deadline.label}</dd>
              </>
            )}
          </dl>
          {canRespond && (
            <p className="flex gap-2 mt-4 px-3 py-2.5 rounded-lg bg-[#f2f7ff] text-[#355d8e]">
              <Info className="mt-0.5" size={15} />
              Sau khi bạn nhận đơn, khách cần đặt cọc 30% để xác nhận lịch hẹn.
            </p>
          )}
          {error && <p role="alert" className="text-red-700 mt-3">{error}</p>}
        </div>
        <footer className="flex flex-wrap gap-2 items-center justify-end border-t border-[#e5edf7] py-3.5 px-4 sm:px-5">
          <Link className="np-link mr-auto" to={'/provider/messages?bookingId=' + id}>
            <MessageSquare /> Nhắn tin
          </Link>
          {canRespond ? (
            <>
              <button className="np-button border-red-200 text-red-700 hover:bg-red-50"
                disabled={busy} onClick={() => { setError(''); setRejecting(true) }}>Từ chối</button>
              <button className="np-button bg-[#1163ed] border-transparent text-white hover:bg-blue-700"
                disabled={busy} onClick={() => respond()}>{busy ? 'Đang nhận…' : 'Nhận đơn'}</button>
            </>
          ) : (
            <button className="np-button border-[#dbe6f4] hover:bg-blue-50" disabled={busy} onClick={onClose}>Đóng</button>
          )}
        </footer>
      </div>
    </dialog>
  )
}
