import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { Columns2, RefreshCw, SearchX, TableProperties } from 'lucide-react'
import { AdminPageHeading, DashboardLayout } from '../../features/admin/dashboard/DashboardNav'
import { DashboardDrawer } from '../../features/admin/dashboard/DashboardDrawer'
import { ToolbarSearch } from '../../features/admin/bookings/BookingToolbar'
import {
  ComplaintFilters, ComplaintPager, ComplaintQueue, ComplaintTable,
} from '../../features/admin/complaints/ComplaintList'
import { useComplaintList } from '../../features/admin/complaints/useComplaintList'
import { AdminComplaintDetailPage } from './AdminComplaintDetailPage'
import '../../features/admin/bookings/bookings.css'
import '../../features/admin/complaints/complaints.css'

const allTime = { preset: 'ALL' }
const initialQuery = { status: 'ALL', category: 'ALL', scope: 'ALL', keyword: '', page: 0 }
const listPath = '/admin/complaints'

function ListPlaceholder({ result, retry, reset }) {
  if (!result) return <div className="cp-empty" role="status">Đang tải yêu cầu…</div>
  if (result.error) return (
    <div className="cp-empty" role="alert">
      {result.error}
      <button className="ov-link" onClick={retry}>Thử lại</button>
    </div>
  )
  return (
    <div className="cp-empty">
      <SearchX size={32} /><b>Không có yêu cầu phù hợp</b>
      <button className="ov-link" onClick={reset}>Xóa bộ lọc và từ khóa</button>
    </div>
  )
}

export function AdminComplaintsPage() {
  const { account } = useOutletContext()
  const { complaintId } = useParams()
  const navigate = useNavigate()
  const root = useRef(null)
  const [compact, setCompact] = useState(null)
  const [tableMode, setTableMode] = useState(false)
  const [view, setView] = useState(null)
  const [query, setQuery] = useState(initialQuery)
  const [term, setTerm] = useState('')
  const [drafts, setDrafts] = useState({})
  const [revision, setRevision] = useState(0)
  const { result, updateLastMessage } = useComplaintList(query, account.id, setQuery)
  const data = result?.pageData
  const hasRows = !!data?.items.length
  const table = !compact && tableMode && !complaintId
  const focus = compact && !!complaintId
  const activeId = complaintId || (!compact && !table && hasRows ? String(data.items[0].id) : null)

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < 740))
    observer.observe(root.current)
    return () => observer.disconnect()
  }, [])

  function back() {
    if (complaintId) navigate(listPath, { replace: true })
  }

  function change(patch) {
    back()
    setQuery(prev => ({ ...prev, page: 0, ...patch }))
  }

  function reset() {
    setTerm('')
    change(initialQuery)
  }

  useEffect(() => {
    const keyword = term.trim()
    if (keyword === query.keyword) return
    const timer = setTimeout(() => {
      if (complaintId) navigate(listPath, { replace: true })
      setQuery(prev => ({ ...prev, keyword, page: 0 }))
    }, 350)
    return () => clearTimeout(timer)
  }, [term, query.keyword, complaintId, navigate])

  function refresh() {
    setQuery(prev => ({ ...prev }))
    setRevision(n => n + 1)
  }

  function onUpdated(item) {
    // Giữ cuộc trao đổi vừa thao tác ngay cả khi nó rời khỏi tab hiện tại.
    if (!complaintId) navigate(listPath + '/' + item.id, { replace: true })
    setQuery(prev => ({
      ...prev,
      status: prev.status === 'ALL' ? 'ALL' : item.status,
      scope: prev.scope === 'UNASSIGNED' ? 'MINE' : prev.scope,
      page: prev.status === 'ALL' && prev.scope !== 'UNASSIGNED' ? prev.page : 0,
    }))
  }

  return (
    <DashboardLayout show={key => setView({ key })}>
      <div className="bk-page cp-page" ref={root}>
        <AdminPageHeading title="Khiếu nại &amp; hỗ trợ" updatedAt={result?.loadedAt}>
          <div className="cp-layout" role="group" aria-label="Chế độ xem">
            <button title="Dạng hộp thư" aria-label="Dạng hộp thư" aria-pressed={!table} onClick={() => setTableMode(false)}>
              <Columns2 size={17} />
            </button>
            <button title="Dạng bảng" aria-label="Dạng bảng" aria-pressed={table} onClick={() => {
              setTableMode(true)
              back()
            }}><TableProperties size={18} /></button>
          </div>
          <button className="ov-btn bk-scan" aria-label="Làm mới" title="Làm mới danh sách và trao đổi"
            onClick={refresh} disabled={!result}>
            <RefreshCw size={16} /><span>Làm mới</span>
          </button>
        </AdminPageHeading>
        <div className="bk-list cp-frame">
          {!focus && <ComplaintFilters query={query} change={change} compact={compact} />}
          <div className="cp-split" data-detail={!!activeId}>
            {!focus && (
              <section className="cp-queue" aria-label="Danh sách khiếu nại">
                <div className="bk-toolbar cp-find">
                  <ToolbarSearch value={term} setValue={setTerm} placeholder="Tìm tiêu đề, mã đơn"
                    onSearch={keyword => change({ keyword })} />
                </div>
                {!hasRows ? (
                  <ListPlaceholder result={result} retry={refresh} reset={reset} />
                ) : table ? (
                  <ComplaintTable items={data.items} accountId={account.id} choose={id => navigate(listPath + '/' + id)} />
                ) : (
                  <ComplaintQueue items={data.items} activeId={activeId} />
                )}
                {hasRows && <ComplaintPager data={data} move={page => change({ page })} />}
              </section>
            )}
            {activeId && (
              <AdminComplaintDetailPage key={activeId + '-' + revision} id={activeId}
                accountId={account.id} back={back} showBack={focus || tableMode || !data?.items.some(r => String(r.id) === activeId)}
                draft={drafts[activeId] || ''} setDraft={body => setDrafts(prev => ({ ...prev, [activeId]: body }))}
                onUpdated={onUpdated} onMessage={updateLastMessage} />
            )}
          </div>
        </div>
        {view && <DashboardDrawer view={view} range={allTime} onClose={() => setView(null)} />}
      </div>
    </DashboardLayout>
  )
}

export default AdminComplaintsPage
