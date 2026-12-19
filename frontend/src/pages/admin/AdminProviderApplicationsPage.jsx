import { useEffect, useRef, useState } from 'react'
import { CircleCheck, Inbox, MailWarning, RefreshCw, X } from 'lucide-react'
import { useOutletContext } from 'react-router-dom'
import { AdminPageHeading, DashboardLayout } from '../../features/admin/dashboard/DashboardNav'
import { DashboardDrawer } from '../../features/admin/dashboard/DashboardDrawer'
import { getProviderApplications } from '../../features/admin/providerApplicationApi'
import { notifyNavBadgesRefresh } from '../../features/notifications/useNavBadges'
import { ApplicationList, ApplicationTabs } from '../../features/admin/providerApplications/ApplicationList'
import { ApplicationProfile } from '../../features/admin/providerApplications/ApplicationProfile'
import { PAGE_SIZE } from '../../features/admin/providerApplications/applications'
import '../../features/admin/bookings/bookings.css'
import '../../features/admin/providerApplications/applications.css'

const allTime = { preset: 'ALL' }

export function AdminProviderApplicationsPage() {
  const { pending } = useOutletContext()
  const [query, setQuery] = useState({ status: 'PENDING_REVIEW', page: 0 })
  const [result, setResult] = useState(null)
  const [selection, setSelection] = useState({ index: 0 })
  const [notice, setNotice] = useState(null)
  const [view, setView] = useState(null)
  const panel = useRef(null)
  const { status, page } = query
  const current = result?.query === query ? result : null
  const data = current?.data
  const rows = data?.items ?? []

  // Liên kết từ thông báo mở đúng ID, kể cả khi hồ sơ đã xử lý nằm ở trang khác.
  const index = selection.id != null
    ? rows.findIndex(row => row.id === selection.id)
    : Math.min(selection.index, rows.length - 1)
  const selectedId = selection.id ?? rows[index]?.id

  useEffect(() => {
    let active = true
    getProviderApplications({ ...query, size: PAGE_SIZE }).then(response => {
      if (!active) return
      if (query.page > 0 && query.page >= response.totalPages) {
        setQuery({ ...query, page: Math.max(0, response.totalPages - 1) })
        setSelection({ index: PAGE_SIZE - 1 })
        return
      }
      setResult({ query, data: response, loadedAt: new Date() })
    }).catch(err => {
      if (active) setResult({ query, error: err.response?.data?.message || 'Không thể tải danh sách hồ sơ.' })
    })
    return () => { active = false }
  }, [query])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 5600)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (selection.focus && selectedId != null) {
      panel.current.querySelector('.pa-entry[aria-current]')?.focus()
    }
  }, [selection, selectedId])

  function show(nextStatus, nextPage, nextSelection = { index: 0 }) {
    if (nextStatus !== status || nextPage !== page) setQuery({ status: nextStatus, page: nextPage })
    setSelection(nextSelection)
    setNotice(null)
    if (panel.current.offsetWidth < 740) window.scrollTo({ top: 0, behavior: 'instant' })
  }

  function refresh() {
    setNotice(null)
    setSelection({ index: Math.max(index, 0), expanded: selection.expanded })
    setQuery({ ...query })
  }

  function move(delta, fromIndex = index, focus = false) {
    if (fromIndex < 0) return
    const position = page * PAGE_SIZE + fromIndex + delta
    if (position < 0 || position >= data.totalElements) return
    show(status, Math.floor(position / PAGE_SIZE), { index: position % PAGE_SIZE, expanded: !focus, focus })
  }

  function onKeyDown(event) {
    if (event.target.closest('select, textarea, dialog') || event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === 'Escape' && selection.expanded) {
      show(status, page, { index: Math.max(index, 0) })
    }
  }

  function onSuccess(decision, item, action) {
    notifyNavBadgesRefresh()
    if (!panel.current) return
    const rejected = decision.status === 'REJECTED'
    const reissuing = action === 'reissue'
    if (!rejected && decision.credentialsEmailStatus !== 'SENT') {
      const failed = decision.credentialsEmailStatus === 'FAILED'
      setNotice({
        warning: true,
        message: failed
          ? 'Hồ sơ đã duyệt nhưng gửi mật khẩu tạm thất bại. Bạn có thể cấp lại mật khẩu.'
          : 'Hồ sơ đã duyệt nhưng chưa xác nhận được việc gửi mật khẩu tạm.',
      })
      // Duyệt thành công và gửi mật khẩu là hai kết quả độc lập.
      setQuery({ status: 'APPROVED', page: reissuing ? page : 0 })
      setSelection({ id: item.id, expanded: true })
      return
    }
    setQuery({ ...query })
    if (reissuing) {
      setSelection({ id: item.id, expanded: true })
      setNotice({ message: 'Đã cấp lại và gửi mật khẩu tạm cho đối tác.' })
      return
    }
    setSelection({ index: Math.max(index, 0) })
    setNotice({
      id: item.id, status: decision.status,
      message: (rejected ? 'Đã từ chối ' : 'Đã duyệt ') + item.businessName + '.',
    })
    if (panel.current.offsetWidth < 740) window.scrollTo({ top: 0, behavior: 'instant' })
  }

  return (
    <DashboardLayout show={key => setView({ key })}>
      <div className="bk-page pa-page" ref={panel} onKeyDown={onKeyDown}
        data-expanded={!!rows.length && !!selection.expanded} style={{ '--pa-size': PAGE_SIZE }}>
        <AdminPageHeading title="Duyệt đối tác" updatedAt={current?.loadedAt}>
          <button className="ov-btn bk-scan" onClick={refresh} disabled={!current} aria-label="Làm mới" title="Làm mới danh sách">
            <RefreshCw className={!current ? 'pa-spin' : ''} size={16} /><span>Làm mới</span>
          </button>
        </AdminPageHeading>
        <div className="bk-list">
          <ApplicationTabs status={status} total={data?.totalElements} pending={pending?.applications}
            change={key => show(key, 0)} />
          {!current ? (
            <div className="ov-empty pa-empty" role="status">Đang tải danh sách hồ sơ…</div>
          ) : current.error ? (
            <div className="ov-empty pa-empty" role="alert">
              {current.error}<button className="ov-link" onClick={refresh}>Thử lại</button>
            </div>
          ) : !rows.length ? (
            <div className="ov-empty pa-empty" role="status">
              <Inbox /><b>{status === 'PENDING_REVIEW' ? 'Đã xử lý hết hồ sơ chờ duyệt' : 'Không có hồ sơ trong mục này'}</b>
            </div>
          ) : (
            <div className="pa-split">
              <ApplicationList data={data} selectedId={selectedId}
                select={index => show(status, page, { index, expanded: true })}
                move={move}
                changePage={next => show(status, next)} />
              <ApplicationProfile key={selectedId} id={selectedId} status={status}
                position={index < 0 ? null : page * PAGE_SIZE + index + 1} total={data.totalElements}
                back={() => show(status, page, { index: Math.max(index, 0) })}
                move={move} refresh={refresh} onSuccess={onSuccess} />
            </div>
          )}
        </div>
      </div>
      {notice && (
        <div role={notice.warning ? 'alert' : 'status'} className="pa-toast">
          {notice.warning ? <MailWarning size={19} /> : <CircleCheck size={19} />}
          <span>{notice.message}</span>
          {notice.id != null && (
            <button onClick={() => show(notice.status, 0, { id: notice.id, expanded: true })}>Xem hồ sơ</button>
          )}
          <button aria-label="Ẩn thông báo" onClick={() => setNotice(null)}><X size={17} /></button>
        </div>
      )}
      {view && <DashboardDrawer view={view} range={allTime} onClose={() => setView(null)} />}
    </DashboardLayout>
  )
}

export default AdminProviderApplicationsPage
