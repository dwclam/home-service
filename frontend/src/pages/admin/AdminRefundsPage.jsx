import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Inbox, RefreshCw, SearchX } from 'lucide-react'
import { AdminPageHeading, DashboardLayout } from '../../features/admin/dashboard/DashboardNav'
import { DashboardDrawer } from '../../features/admin/dashboard/DashboardDrawer'
import { allTime } from '../../features/admin/payments/paymentList'
import { RefundList } from '../../features/admin/refunds/RefundList'
import { RefundPreview } from '../../features/admin/refunds/RefundPreview'
import { RefundToolbar } from '../../features/admin/refunds/RefundToolbar'
import { initialFilters, refundQuery } from '../../features/admin/refunds/refundList'
import '../../features/admin/bookings/bookings.css'
import '../../features/admin/payments/payments.css'
import '../../features/admin/refunds/refunds.css'

export function AdminRefundsPage() {
  const saved = useLocation().state?.paymentList
  const [queue, setQueue] = useState(saved?.queue ?? false)
  const [orders, setOrders] = useState(saved?.orders ?? initialFilters)
  const [waiting, setWaiting] = useState(saved?.waiting ?? initialFilters)
  const [view, setView] = useState(null)
  const [preview, setPreview] = useState(null)
  const filters = queue ? waiting : orders
  const setFilters = queue ? setWaiting : setOrders
  const { data, dataUpdatedAt, isFetching, isPending, error, refetch } = useQuery({
    ...refundQuery(queue, filters),
    staleTime: 0,
    gcTime: 0,
  })

  function change(patch) {
    setFilters(prev => ({ ...prev, page: 0, ...patch }))
  }

  function reset() {
    setFilters({ ...initialFilters, size: filters.size })
  }

  const filtered = filters.keyword || filters.bookingId || filters.paymentTransactionId ||
    filters.status !== 'ALL' || filters.range.preset !== 'ALL'
  const item = queue ? 'giao dịch chưa lập lệnh' : 'lệnh hoàn tiền'
  return (
    <DashboardLayout show={key => setView({ key })}>
      <div className="bk-page pay-page refund-page">
        <AdminPageHeading title="Hoàn tiền" updatedAt={dataUpdatedAt || undefined}>
          <button className="ov-btn bk-scan" aria-label="Làm mới" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw size={16} className={isFetching ? 'animate-spin' : ''} />
            <span>Làm mới</span>
          </button>
        </AdminPageHeading>
        <div className="bk-list">
          <RefundToolbar key={String(queue)} queue={queue} onSwitch={setQueue}
            filters={filters} onChange={change} onReset={reset} />
          {isPending ? (
            <div className="ov-empty" role="status">Đang tải {item}…</div>
          ) : error ? (
            <div className="ov-empty" role="alert">
              {error.response?.data?.message || 'Không thể tải danh sách ' + item + '.'}
              <button className="ov-link" disabled={isFetching} onClick={() => refetch()}>Thử lại</button>
            </div>
          ) : data.items.length ? (
            <RefundList key={JSON.stringify([queue, filters])} data={data} queue={queue}
              onPreview={setPreview} onChange={change} />
          ) : (
            <div className="ov-empty" role="status">
              {filtered ? <SearchX size={30} /> : <Inbox size={30} />}
              <strong>{filtered ? 'Không tìm thấy ' + item + ' phù hợp' : 'Chưa có ' + item + ' nào'}</strong>
              {data.page > 0 ? (
                <button className="ov-link" onClick={() => change({ page: 0 })}>Về trang đầu</button>
              ) : filtered && <button className="ov-link" onClick={reset}>Xóa bộ lọc và từ khóa</button>}
            </div>
          )}
        </div>
        {preview && <RefundPreview row={preview} queue={queue} onClose={() => setPreview(null)}
          detailState={{ paymentList: { list: 'refunds', queue, orders, waiting } }} />}
      </div>
      {view && <DashboardDrawer view={view} range={allTime} onClose={() => setView(null)} />}
    </DashboardLayout>
  )
}

export default AdminRefundsPage
