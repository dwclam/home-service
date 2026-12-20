import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Inbox, RefreshCw, SearchX } from 'lucide-react'
import { AdminPageHeading, DashboardLayout } from '../../features/admin/dashboard/DashboardNav'
import { DashboardDrawer } from '../../features/admin/dashboard/DashboardDrawer'
import { allTime } from '../../features/admin/payments/paymentList'
import { PayoutToolbar } from '../../features/admin/payouts/PayoutToolbar'
import { PayoutList } from '../../features/admin/payouts/PayoutList'
import { PayoutDialog } from '../../features/admin/payouts/PayoutDialog'
import { getAdminPayouts, getAdminProviderBankAccounts } from '../../features/admin/settlementAndPayoutApi'
import '../../features/admin/bookings/bookings.css'
import '../../features/admin/payments/payments.css'
import '../../features/admin/payments/detail/paymentDetail.css'
import '../../features/admin/payouts/payouts.css'

const initialFilters = { keyword: '', status: 'ALL', page: 0, size: 8 }

export function AdminPayoutsPage() {
  const { payoutId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const banks = !payoutId && params.get('tab') === 'banks'
  const bookingId = banks ? null : params.get('bookingId')
  const [payoutFilters, setPayoutFilters] = useState(initialFilters)
  const [bankFilters, setBankFilters] = useState(initialFilters)
  const [providerId, setProviderId] = useState(null)
  const [view, setView] = useState(null)
  const filters = banks ? bankFilters : payoutFilters
  const setFilters = banks ? setBankFilters : setPayoutFilters
  const filtered = filters.keyword || filters.status !== 'ALL' || bookingId
  const item = banks ? 'tài khoản nhận tiền' : 'phiếu chi trả'
  const loadPage = banks ? getAdminProviderBankAccounts : getAdminPayouts
  const query = bookingId ? { ...filters, bookingId } : filters
  const { data, dataUpdatedAt, isFetching, isPending, error, refetch } = useQuery({
    queryKey: ['admin', banks ? 'provider-bank-accounts' : 'payouts', query],
    queryFn: ({ signal }) => loadPage(query, { signal }),
    staleTime: 0,
    gcTime: 0,
  })

  function change(patch) {
    setFilters(current => ({ ...current, page: 0, ...patch }))
  }

  function clearBooking() {
    const next = new URLSearchParams(params)
    next.delete('bookingId')
    setParams(next)
    if (filters.page !== 0) change({ page: 0 })
  }

  function reset() {
    setFilters({ ...initialFilters, size: filters.size })
    if (bookingId) clearBooking()
  }

  function switchTab(showBanks) {
    if (showBanks === banks) return
    const next = new URLSearchParams(params)
    if (showBanks) {
      next.set('tab', 'banks')
      next.delete('bookingId')
      if (bookingId) setPayoutFilters(current => ({ ...current, page: 0 }))
    } else {
      next.delete('tab')
    }
    setParams(next)
  }

  function openPayout(id) {
    navigate('/admin/payouts/' + id + location.search, { state: { fromPayoutList: true } })
  }

  function closePayout() {
    if (location.state?.fromPayoutList) navigate(-1)
    else navigate('/admin/payouts' + location.search, { replace: true })
  }

  function checkAccount(payout) {
    setBankFilters({ ...initialFilters, size: bankFilters.size, keyword: payout.providerEmail || '' })
    if (!payout.providerEmail) setProviderId(payout.providerId)
    navigate('/admin/payouts?tab=banks', { replace: true })
  }

  return (
    <DashboardLayout show={key => setView({ key })}>
      <div className="bk-page pay-page payout-page">
        <AdminPageHeading title="Chi trả đối tác" updatedAt={dataUpdatedAt || undefined}>
          <button className="ov-btn bk-scan" aria-label="Làm mới" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw size={16} className={isFetching ? 'animate-spin' : ''} />
            <span>Làm mới</span>
          </button>
        </AdminPageHeading>
        <div className="bk-list">
          <PayoutToolbar key={String(banks)} banks={banks} onSwitch={switchTab} filters={filters}
            onChange={change} bookingId={bookingId} onClearBooking={clearBooking} />
          {isPending ? (
            <div className="ov-empty" role="status">Đang tải {item}…</div>
          ) : error ? (
            <div className="ov-empty" role="alert">
              {error.response?.data?.message || 'Không thể tải danh sách ' + item + '.'}
              <button className="ov-link" disabled={isFetching} onClick={() => refetch()}>Thử lại</button>
            </div>
          ) : data.items.length ? (
            <PayoutList key={JSON.stringify([banks, query])} banks={banks} data={data} onChange={change}
              onOpen={banks ? setProviderId : openPayout} />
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
        {payoutId && (
          <PayoutDialog key={payoutId} id={payoutId} onClose={closePayout}
            onCheckAccount={checkAccount} onConflict={refetch} />
        )}
        {banks && providerId != null && (
          <PayoutDialog key={'bank-' + providerId} id={providerId} bank
            onClose={() => setProviderId(null)} onConflict={refetch} />
        )}
      </div>
      {view && <DashboardDrawer view={view} range={allTime} onClose={() => setView(null)} />}
    </DashboardLayout>
  )
}

export default AdminPayoutsPage
