import { useEffect, useState } from 'react'
import { CalendarDays, CircleAlert, SearchX } from 'lucide-react'
import { ProviderPageHeading } from '../../features/provider/components/ProviderPageHeading'
import { ProviderPagination } from '../../features/provider/components/ProviderPagination'
import { BookingDialogs } from '../../features/provider/bookings/BookingDialogs'
import { BookingList } from '../../features/provider/bookings/BookingList'
import { BookingToolbar } from '../../features/provider/bookings/BookingToolbar'
import { useBookingList } from '../../features/provider/bookings/useBookingList'
import { useBookingActions } from '../../features/provider/bookings/useBookingActions'
import '../../features/provider/bookings/bookings.css'

function Results({ filters, table, now, actions }) {
  const { list, status, range, search, reset } = filters
  if (list.isPending) return <div className="np-empty" role="status">Đang tải đơn đặt lịch…</div>
  if (list.isError) {
    return (
      <div className="np-empty" role="alert">
        <CircleAlert />
        {list.error?.response?.data?.message || 'Không thể tải danh sách đơn đặt lịch.'}
        <button onClick={() => list.refetch()} className="np-link">Thử lại</button>
      </div>
    )
  }

  const { items, totalPages } = list.data
  if (!items.length) {
    const filtered = status !== 'ALL' || range.key !== 'ALL' || search
    return (
      <div className="np-empty" role="status">
        {filtered ? <SearchX /> : <CalendarDays />}
        <strong>{search && totalPages > 1 ? 'Không tìm thấy đơn trên trang này'
          : filtered ? 'Không có đơn phù hợp' : 'Chưa có đơn đặt lịch'}</strong>
        {filtered && <button className="np-link" onClick={reset}>Đặt lại bộ lọc</button>}
      </div>
    )
  }
  return <BookingList items={items} table={table} now={now} actions={actions} />
}

export function ProviderBookingsPage() {
  const filters = useBookingList()
  const actions = useBookingActions()
  const [table, setTable] = useState(false)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  return (
    <main className="np-main pbk-page">
      <ProviderPageHeading title="Đơn đặt lịch" now={now} linkLabel="Xem lịch làm việc" />
      <section className="pbk-panel" aria-label="Danh sách đơn đặt lịch">
        <BookingToolbar filters={filters} table={table} setTable={setTable} />
        <div className="pbk-body" key={filters.list.data?.page} aria-busy={filters.list.isPending}>
          <Results filters={filters} table={table} now={now} actions={actions} />
        </div>
        {filters.list.data && !filters.list.isError && (
          <ProviderPagination
            data={filters.list.data}
            search={filters.search}
            unit="đơn"
            label="Phân trang đơn đặt lịch"
            onPageChange={filters.setPage}
          />
        )}
      </section>
      <BookingDialogs actions={actions} now={now} />
    </main>
  )
}

export default ProviderBookingsPage
