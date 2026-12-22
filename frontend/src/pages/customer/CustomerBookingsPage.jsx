import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, CalendarDays, Clock, Loader2, Plus, SearchX } from 'lucide-react'
import toast from 'react-hot-toast'
import calendar from '../../assets/booking-calendar.svg'
import { HistoryFooter, HistoryHeader } from '../../components/customer/HistoryLayout'
import { useAuthStore } from '../../features/auth/authStore'
import { cancelCustomerBooking } from '../../features/booking/api'
import { CancelBookingModal } from '../../features/booking/components/CancelBookingModal'
import { useBookingAgenda } from '../../features/booking/agenda/useBookingAgenda'
import { AgendaToolbar } from '../../features/booking/agenda/AgendaToolbar'
import { BookingAgenda } from '../../features/booking/agenda/BookingAgenda'
import { money } from '../../features/payment/history/paymentDisplay'
import '../../features/booking/agenda/agenda.css'

function AgendaHeader({ agenda }) {
  const { overdue, dues, filters, reset } = agenda
  const [first] = overdue
  return (
    <>
      <HistoryHeader title="Đơn đặt của tôi" artwork={calendar}>
        <div className="agenda-shortcuts">
          {first
            ? <button disabled aria-describedby="overdue-message"><Plus size={16} />Đặt lịch mới</button>
            : <Link to="/booking/new"><Plus size={16} />Đặt lịch mới</Link>}
          {dues.length > 0 && (
            <button aria-pressed={filters.view === 'DUE'} onClick={() => reset(filters.view === 'DUE' ? 'ALL' : 'DUE')}>
              <Clock size={16} />{dues.length} đơn cần thanh toán
            </button>
          )}
        </div>
      </HistoryHeader>
      {first && (
        <div className="agenda-alert" role="alert">
          <AlertCircle size={19} aria-hidden="true" />
          <div id="overdue-message">
            <strong>Tạm ngừng đặt lịch mới</strong>
            <p>{overdue.length === 1
              ? 'Đơn ' + first.bookingCode + ' đã quá hạn thanh toán. Bạn cần trả ' + money(first.amountVnd) + ' để đặt lịch mới.'
              : 'Bạn cần thanh toán ' + overdue.length + ' đơn quá hạn để đặt lịch mới. Đơn đến hạn sớm nhất là ' + first.bookingCode + '.'}</p>
          </div>
          <Link className="ph-btn ph-primary" to={'/customer/bookings/' + first.bookingId + '#balance'}>Thanh toán ngay</Link>
        </div>
      )}
    </>
  )
}

function AgendaContent({ agenda, onCancel }) {
  const { query, reset, filters, setPage, dues, now } = agenda
  const data = query.data?.bookings
  if (query.isError && !data) {
    return (
      <div className="ph-empty" role="alert">
        <AlertCircle />
        <p>{query.error?.response?.data?.message || 'Không thể tải danh sách đơn đặt lịch.'}</p>
        <button className="ph-link" onClick={() => query.refetch()}>Thử lại</button>
      </div>
    )
  }
  if (!data || query.isPlaceholderData) {
    return <div className="ph-empty" role="status"><Loader2 className="animate-spin" />Đang tải đơn đặt…</div>
  }
  if (!data.items.length) {
    const filtered = filters.view !== 'ALL' || filters.status || filters.keyword || filters.page
    return (
      <div className="ph-empty">
        {filtered ? <SearchX /> : <CalendarDays />}
        <p>{filtered ? 'Không có đơn đặt phù hợp' : 'Bạn chưa có đơn đặt nào'}</p>
        {filtered
          ? <button className="ph-link" onClick={() => reset()}>Xóa bộ lọc và từ khóa</button>
          : <Link className="ph-link" to="/services">Khám phá dịch vụ</Link>}
      </div>
    )
  }
  return (
    <>
      <BookingAgenda bookings={data.items} dues={dues} now={now} onCancel={onCancel} />
      <HistoryFooter data={data} onPage={setPage} onRefresh={() => query.refetch()} refreshing={query.isFetching} />
    </>
  )
}

function CustomerAgenda() {
  const agenda = useBookingAgenda()
  const [cancelling, setCancelling] = useState(null)
  const { query } = agenda

  async function confirmCancel(bookingId, values) {
    try {
      const result = await cancelCustomerBooking(bookingId, values)
      toast.success(result.message || 'Đã hủy đơn đặt lịch.')
    } catch (error) {
      const apiError = error?.response?.data
      if ((apiError?.code || error?.code) !== 'DATA_CONFLICT' && error?.response?.status !== 409) {
        toast.error(apiError?.message || error?.message || 'Không thể hủy đơn đặt lịch.')
        return
      }
      toast.error('Thông tin đơn đã được cập nhật. Đang tải lại dữ liệu...')
    }
    setCancelling(null)
    query.refetch()
  }

  return (
    <>
      <div className="ph-history agenda nestify-section-enter">
        <AgendaHeader agenda={agenda} />
        {query.isRefetchError && (
          <p className="mb-3 text-sm" role="alert">
            Không thể cập nhật đơn đặt. <button className="ph-link" onClick={() => query.refetch()}>Thử lại</button>
          </p>
        )}
        <section className="ph-sheet" aria-label="Danh sách đơn đặt">
          <AgendaToolbar agenda={agenda} />
          <AgendaContent agenda={agenda} onCancel={setCancelling} />
        </section>
      </div>
      <CancelBookingModal isOpen={Boolean(cancelling)} booking={cancelling}
        onClose={() => setCancelling(null)} onConfirmCancel={confirmCancel} />
    </>
  )
}

export function CustomerBookingsPage() {
  const accountId = useAuthStore(state => state.account?.id)
  return <CustomerAgenda key={accountId} />
}

export default CustomerBookingsPage
