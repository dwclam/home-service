import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { Inbox, RefreshCw, SearchX } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  getAdminGatewayEvents, getAdminPayments, reprocessAdminGatewayEvent,
} from '../../features/admin/paymentReconciliationApi'
import { AdminPageHeading, DashboardLayout } from '../../features/admin/dashboard/DashboardNav'
import { DashboardDrawer } from '../../features/admin/dashboard/DashboardDrawer'
import { PaymentToolbar } from '../../features/admin/payments/PaymentToolbar'
import { PaymentList } from '../../features/admin/payments/PaymentList'
import { PaymentPreview } from '../../features/admin/payments/PaymentPreview'
import { allTime, buildListParams, canReprocess, initialFilters } from '../../features/admin/payments/paymentList'
import '../../features/admin/bookings/bookings.css'
import '../../features/admin/payments/payments.css'

export function AdminPaymentsPage() {
  const { search, state } = useLocation()
  const saved = state?.paymentList
  const [params, setParams] = useSearchParams()
  const events = params.get('tab') === 'events'
  // Các link cũ có cả hai cờ từng lọc ra đúng nhóm còn phải hoàn.
  const pendingRefund = params.get('pendingRefundObligation') === 'true'
  const quickFilter = pendingRefund ? 'pendingRefundObligation'
    : params.get('needsAttention') === 'true' ? 'needsAttention' : null
  const [payments, setPayments] = useState(saved?.payments ?? initialFilters)
  const [gateway, setGateway] = useState(saved?.gateway ?? initialFilters)
  const detailState = { paymentList: { list: 'payments', search, events, payments, gateway } }
  const filters = events ? gateway : payments
  const setFilters = events ? setGateway : setPayments
  const [result, setResult] = useState(null)
  const [reloadTick, setReloadTick] = useState(0)
  const [view, setView] = useState(null)
  const [preview, setPreview] = useState(null)
  const [reprocessing, setReprocessing] = useState(false)
  const listAbortRef = useRef(null)

  useEffect(() => {
    if (!pendingRefund || !params.has('needsAttention')) return
    const next = new URLSearchParams(params)
    next.delete('needsAttention')
    setParams(next, { replace: true })
  }, [pendingRefund, params, setParams])

  const query = useMemo(() => buildListParams(filters, events, quickFilter), [filters, events, quickFilter])
  const current = result?.query === query && result.reloadTick === reloadTick ? result : null
  const filtered = Boolean(filters.keyword || filters.status !== 'ALL' || filters.kind !== 'ALL' ||
    filters.range.preset !== 'ALL' || (events ? filters.orphanOnly : quickFilter))

  useEffect(() => {
    const controller = new AbortController()
    listAbortRef.current = controller
    const { signal } = controller
    const load = events ? getAdminGatewayEvents : getAdminPayments
    load(query, { signal })
      .then(data => {
        if (signal.aborted) return
        // Lần xử lý lại có thể đưa sự kiện cuối trang ra khỏi bộ lọc.
        if (query.page > 0 && query.page >= data.totalPages) {
          setFilters(prev => ({ ...prev, page: Math.max(0, data.totalPages - 1) }))
          return
        }
        setResult({ query, reloadTick, data, loadedAt: new Date() })
      })
      .catch(error => {
        if (signal.aborted || error?.code === 'ERR_CANCELED') return
        const fallback = events ? 'Không thể tải sự kiện VNPay.' : 'Không thể tải giao dịch thanh toán.'
        setResult({ query, reloadTick, error: error.response?.data?.message || fallback })
      })
    return () => controller.abort()
  }, [events, query, reloadTick, setFilters])

  function refresh() {
    setReloadTick(tick => tick + 1)
  }

  function switchTab(showEvents) {
    if (showEvents === events) return
    const next = new URLSearchParams(params)
    if (showEvents) next.set('tab', 'events')
    else next.delete('tab')
    setParams(next, { replace: true })
  }

  function change(patch) {
    setFilters(prev => ({ ...prev, page: 0, ...patch }))
  }

  function setQuickFilter(key) {
    const next = new URLSearchParams(params)
    next.delete('needsAttention')
    next.delete('pendingRefundObligation')
    if (key) next.set(key, 'true')
    setPayments(prev => prev.page ? { ...prev, page: 0 } : prev)
    setParams(next, { replace: true, flushSync: true })
  }

  function reset() {
    setFilters({ ...initialFilters, size: filters.size })
    if (!events && quickFilter) setQuickFilter(null)
  }

  function viewEvents(payment) {
    setPreview(null)
    setGateway({ ...initialFilters, size: gateway.size, keyword: payment.merchantReference })
    switchTab(true)
  }

  async function reprocess(event) {
    if (reprocessing || !canReprocess(event)) return
    setReprocessing(true)
    try {
      const { data: updated, message } = await reprocessAdminGatewayEvent(event.id)
      listAbortRef.current?.abort()
      setPreview(updated || null)
      if (updated?.processingStatus === 'NEEDS_REVIEW') {
        toast.error(updated.processingError || 'Sự kiện vẫn cần kiểm tra tiếp sau khi xử lý lại.')
      } else {
        toast.success(message)
      }
      refresh()
    } catch (error) {
      const message = error.response?.data?.message || 'Không thể xử lý lại sự kiện cổng thanh toán.'
      if (error.response?.status === 409) {
        toast.error(message)
        setPreview(null)
        refresh()
      } else {
        return message
      }
    } finally {
      setReprocessing(false)
    }
  }

  const itemName = events ? 'sự kiện' : 'giao dịch'
  return (
    <DashboardLayout show={key => setView({ key })}>
      <div className="bk-page pay-page">
        <AdminPageHeading title="Giao dịch" updatedAt={current?.loadedAt}>
          <button className="ov-btn bk-scan" aria-label="Làm mới" onClick={refresh} disabled={!current}>
            <RefreshCw className={!current ? 'animate-spin' : ''} size={16} />
            <span>Làm mới</span>
          </button>
        </AdminPageHeading>
        <div className="bk-list">
          <PaymentToolbar key={events ? 'events' : 'payments'} events={events} filters={filters}
            onChange={change} onSwitch={switchTab} quickFilter={quickFilter}
            onQuickFilter={setQuickFilter} filtered={filtered} onReset={reset} />
          {!current ? (
            <div className="ov-empty" role="status">Đang tải {itemName}…</div>
          ) : current.error ? (
            <div className="ov-empty" role="alert">
              {current.error}
              <button className="ov-link" onClick={refresh}>Thử lại</button>
            </div>
          ) : current.data.items.length ? (
            <PaymentList data={current.data} events={events} onPreview={setPreview} onChange={change} detailState={detailState} />
          ) : (
            <div className="ov-empty" role="status">
              {filtered ? <SearchX size={30} /> : <Inbox size={30} />}
              <strong>{filtered ? 'Không tìm thấy ' + itemName + ' phù hợp' : 'Chưa có ' + itemName + ' nào'}</strong>
              {filtered && <button className="ov-link" onClick={reset}>Xóa bộ lọc và từ khóa</button>}
            </div>
          )}
        </div>
        {preview && (
          <PaymentPreview row={preview} events={events} detailState={detailState} onClose={() => setPreview(null)}
            onViewEvents={viewEvents} onReprocess={reprocess} busy={reprocessing} />
        )}
      </div>
      {view && <DashboardDrawer view={view} range={allTime} onClose={() => setView(null)} />}
    </DashboardLayout>
  )
}

export default AdminPaymentsPage
