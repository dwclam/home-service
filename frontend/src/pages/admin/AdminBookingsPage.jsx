import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle2, TimerOff, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { getAdminBookings, triggerAdminExpireOverdueBookings } from '../../features/booking/api'
import { useAdminDashboard } from '../../features/admin/dashboard/useAdminDashboard'
import { AdminPageHeading, DashboardLayout } from '../../features/admin/dashboard/DashboardNav'
import { DashboardDrawer } from '../../features/admin/dashboard/DashboardDrawer'
import { BookingToolbar } from '../../features/admin/bookings/BookingToolbar'
import { BookingList } from '../../features/admin/bookings/BookingList'
import { BookingFilters, BookingPreview, ExpireConfirmation } from '../../features/admin/bookings/BookingDialogs'
import { defaultColumns, initialQuery, requestParams } from '../../features/admin/bookings/bookingList'
import '../../features/admin/bookings/bookings.css'

const allTime = { preset: 'ALL' }

function ExpireResult({ result, onDismiss }) {
  return (
    <div className="bk-result" role="status">
      <CheckCircle2 size={18} />
      <div>
        <strong>Kết quả quét đơn quá hạn</strong>
        <p>Quá hạn phản hồi {result.providerExpiredCount ?? 0} · Quá hạn đặt cọc {result.depositExpiredCount ?? 0}
          {' · '}Tổng đóng {result.totalExpiredCount ?? 0} · Lỗi xử lý {result.totalErrors ?? 0}</p>
      </div>
      <button onClick={onDismiss} aria-label="Đóng kết quả"><X size={17} /></button>
    </div>
  )
}

function Bookings({ params }) {
  const [query, setQuery] = useState(() => initialQuery(params))
  const [term, setTerm] = useState('')
  const [visible, setVisible] = useState(defaultColumns)
  const [result, setResult] = useState(null)
  const [panel, setPanel] = useState(null)
  const [expiring, setExpiring] = useState(false)
  const [expired, setExpired] = useState(null)
  const [view, setView] = useState(null)
  const current = result?.query === query ? result : null
  const data = current?.data

  useEffect(() => {
    let active = true
    getAdminBookings(requestParams(query)).then(({ pageData }) => {
      if (!active) return
      if (query.page >= pageData.totalPages && query.page > 0) {
        setQuery({ ...query, page: pageData.totalPages - 1 })
        return
      }
      setResult({ query, data: pageData, loadedAt: new Date() })
    }).catch(error => {
      if (active) setResult({ query, error: error?.response?.data?.message || 'Không thể tải danh sách đơn đặt lịch.' })
    })
    return () => { active = false }
  }, [query])

  // Số liệu tổng quan chỉ khớp với danh sách chưa lọc theo mã, ngày hoặc đối soát.
  const filtered = !!(query.bookingCode || query.from || query.to || query.settlementStatus !== 'ALL')
  const summary = useAdminDashboard(allTime, !filtered)
  const statuses = !filtered && !summary.isError && summary.data?.bookingsByStatus
  const counts = statuses
    ? { ...statuses, ALL: Object.values(statuses).reduce((sum, n) => sum + Number(n), 0) }
    : {}
  if (data) counts[query.status] = data.totalElements

  const change = useCallback(patch => {
    setPanel(null)
    setQuery(prev => ({ ...prev, page: 0, ...patch }))
  }, [])
  useEffect(() => {
    const bookingCode = term.trim()
    if (panel || query.bookingCode === bookingCode) return
    const timer = setTimeout(() => change({ bookingCode }), 400)
    return () => clearTimeout(timer)
  }, [term, query.bookingCode, panel, change])

  const close = () => setPanel(null)

  async function expire() {
    close()
    setExpiring(true)
    try {
      const response = await triggerAdminExpireOverdueBookings()
      setExpired(response.data)
      toast.success(response.message || 'Đã hoàn tất quét đơn quá hạn.')
      setQuery(prev => ({ ...prev }))
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Không thể chạy tác vụ quét đơn quá hạn.')
    } finally {
      setExpiring(false)
    }
  }

  function preview(index) {
    if (index < 0 || index >= data.items.length) {
      const previous = index < 0
      setQuery({ ...query, page: query.page + (previous ? -1 : 1) })
      index = previous ? query.size - 1 : 0
    }
    setPanel({ index })
  }

  function reset() {
    setTerm('')
    change({ ...initialQuery(new URLSearchParams()), size: query.size })
  }

  return (
    <DashboardLayout show={key => setView({ key })}>
      <div className="bk-page">
        <AdminPageHeading title="Quản lý đơn hàng" updatedAt={current?.loadedAt}>
          <button className="ov-btn bk-scan" disabled={expiring} onClick={() => setPanel('expire')}
            aria-label="Quét đơn quá hạn" title="Quét đơn quá hạn" aria-haspopup="dialog">
            <TimerOff size={17} /><span>{expiring ? 'Đang quét…' : 'Quét đơn quá hạn'}</span>
          </button>
        </AdminPageHeading>
        <div className="bk-list">
          <BookingToolbar query={query} counts={counts} change={change} term={term} setTerm={setTerm}
            openFilters={() => setPanel('filters')} visible={visible} setVisible={setVisible} />
          {expired && <ExpireResult result={expired} onDismiss={() => setExpired(null)} />}
          {!current ? (
            <div className="ov-empty" role="status">Đang tải đơn hàng…</div>
          ) : current.error ? (
            <div className="ov-empty" role="alert">
              {current.error}<button className="ov-link" onClick={() => change({ page: query.page })}>Thử lại</button>
            </div>
          ) : !data.items.length ? (
            <div className="ov-empty" role="status">
              {filtered || query.status !== 'ALL' ? <>Không tìm thấy đơn phù hợp.
                <button className="ov-link" onClick={reset}>Xóa bộ lọc và từ khóa</button></> : 'Chưa có đơn đặt lịch.'}
            </div>
          ) : (
            <BookingList data={data} visible={visible} query={query} change={change} preview={preview} />
          )}
        </div>
        {panel === 'filters' && <BookingFilters query={query} apply={change} onClose={close} />}
        {panel === 'expire' && <ExpireConfirmation onClose={close} onConfirm={expire} />}
        {data?.items[panel?.index] && (
          <BookingPreview data={data} index={panel.index} move={preview} onClose={close} />
        )}
      </div>
      {view && <DashboardDrawer view={view} range={allTime} onClose={() => setView(null)} />}
    </DashboardLayout>
  )
}

export function AdminBookingsPage() {
  const [params] = useSearchParams()
  return <Bookings key={params.toString()} params={params} />
}

export default AdminBookingsPage
