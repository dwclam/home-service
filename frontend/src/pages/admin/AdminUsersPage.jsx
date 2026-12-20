import { useCallback, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Inbox, RefreshCw, SearchX } from 'lucide-react'
import { AdminPageHeading, DashboardLayout } from '../../features/admin/dashboard/DashboardNav'
import { DashboardDrawer } from '../../features/admin/dashboard/DashboardDrawer'
import { allTime } from '../../features/admin/payments/paymentList'
import { getAdminUsers } from '../../features/admin/userApi'
import { readUserFilters } from '../../features/admin/users/userAccounts'
import { UserToolbar } from '../../features/admin/users/UserToolbar'
import { UserList } from '../../features/admin/users/UserList'
import { UserDialog } from '../../features/admin/users/UserDialog'
import { useAuthStore } from '../../features/auth/authStore'
import '../../features/admin/bookings/bookings.css'
import '../../features/admin/payments/detail/paymentDetail.css'
import '../../features/admin/users/users.css'

export function AdminUsersPage() {
  const currentId = useAuthStore(state => state.account?.id)
  const [params, setParams] = useSearchParams()
  const [selection, setSelection] = useState(null)
  const [view, setView] = useState(null)
  const filters = readUserFilters(params)
  const filtered = filters.type || filters.status || filters.keyword
  const { data, dataUpdatedAt, isPending, isFetching, error, refetch } = useQuery({
    queryKey: ['admin', 'users', filters],
    queryFn: ({ signal }) => getAdminUsers(filters, { signal }),
    staleTime: 0,
    gcTime: 0,
  })

  const change = useCallback((patch, replace = false) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries({ page: 0, ...patch })) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (next.toString() !== params.toString()) setParams(next, { replace })
  }, [params, setParams])

  function reset() {
    change({ keyword: '', type: '', status: '' })
  }

  return (
    <DashboardLayout show={key => setView({ key })}>
      <div className="bk-page usr-page">
        <AdminPageHeading title="Người dùng" updatedAt={dataUpdatedAt || undefined}>
          <button className="ov-btn bk-scan" aria-label="Làm mới" disabled={isFetching} onClick={() => refetch()}>
            <RefreshCw size={16} className={isFetching ? 'animate-spin' : ''} /><span>Làm mới</span>
          </button>
        </AdminPageHeading>
        <div className="bk-list">
          <UserToolbar filters={filters} onChange={change} onReset={reset} />
          {isPending ? (
            <div className="ov-empty" role="status">Đang tải danh sách người dùng…</div>
          ) : error ? (
            <div className="ov-empty" role="alert">
              {error.response?.data?.message || 'Không thể tải danh sách người dùng.'}
              <button className="ov-link" onClick={() => refetch()} disabled={isFetching}>Thử lại</button>
            </div>
          ) : data.items.length ? (
            <UserList data={data} currentId={currentId} selectedId={selection?.user.id}
              onOpen={setSelection} onChange={change} />
          ) : (
            <div className="ov-empty" role="status">
              {filtered ? <SearchX size={28} /> : <Inbox size={28} />}
              <strong>{filtered || filters.page ? 'Không tìm thấy tài khoản phù hợp' : 'Chưa có người dùng'}</strong>
              {filters.page > 0 ? (
                <button className="ov-link" onClick={() => change({ page: 0 })}>Về trang đầu</button>
              ) : filtered && <button className="ov-link" onClick={reset}>Xóa bộ lọc và từ khóa</button>}
            </div>
          )}
        </div>
        {selection && <UserDialog key={selection.user.id} {...selection} currentId={currentId}
          onClose={() => setSelection(null)} />}
      </div>
      {view && <DashboardDrawer view={view} range={allTime} onClose={() => setView(null)} />}
    </DashboardLayout>
  )
}

export default AdminUsersPage
