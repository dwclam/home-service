import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { QueryClient, useQuery } from '@tanstack/react-query'
import { AlertCircle, ChevronLeft, ChevronRight, Headset, Loader2, Plus, Search, SearchX, SlidersHorizontal } from 'lucide-react'
import toast from 'react-hot-toast'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { COMPLAINT_CATEGORY_LABELS, COMPLAINT_STATUS_CONFIG } from '../../constants/status'
import { useAuthStore } from '../../features/auth/authStore'
import { createCustomerComplaint, getMyComplaints } from '../../features/support/api'
import { CreateComplaintForm } from '../../features/support/components/CreateComplaintForm'
import { CategoryIcon, CategoryOptions, SupportLayout, SupportSelect } from '../../features/support/components/SupportLayout'
import { subscribeChatEvents } from '../../lib/chatSocket'
import { formatDateVi, formatTimeVi } from '../../lib/date'

const initial = { status: 'ALL', category: 'ALL', keyword: '', page: 0 }
const statuses = Object.entries({ ALL: { label: 'Tất cả' }, ...COMPLAINT_STATUS_CONFIG })

function RequestRow({ item, filters }) {
  const updated = item.lastMessageAt || item.createdAt
  const date = formatDateVi(updated)
  return (
    <Link className="support-row" to={'/customer/complaints/' + item.id} state={{ filters }}>
      <CategoryIcon category={item.category} size={30} />
      <div className="ph-desc support-subject">
        <h2 className="ph-service">{item.subject}</h2>
        {item.lastMessagePreview && <p className="ph-meta truncate">{item.lastMessagePreview}</p>}
      </div>
      <div className="ph-desc support-category">
        <span>{COMPLAINT_CATEGORY_LABELS[item.category] || item.category}</span>
        {item.bookingCode && <span className="ph-meta">{item.bookingCode}</span>}
      </div>
      <StatusBadge status={item.status} configMap={COMPLAINT_STATUS_CONFIG} className="ph-state" />
      <time dateTime={updated} className="ph-desc tabular-nums">
        {date === formatDateVi(new Date()) ? 'Hôm nay' : date}
        <span className="ph-meta">{formatTimeVi(updated)}</span>
      </time>
      <ChevronRight size={17} aria-hidden="true" />
    </Link>
  )
}

function RequestList({ query, filters, onPage, onReset }) {
  const { data, error, refetch } = query
  if (error && !data) {
    return (
      <div className="ph-empty" role="alert">
        <AlertCircle />{error.response?.data?.message || 'Không thể tải yêu cầu hỗ trợ.'}
        <button className="ph-link" onClick={() => refetch()}>Thử lại</button>
      </div>
    )
  }
  if (!data) return <div className="ph-empty" role="status"><Loader2 className="animate-spin" />Đang tải yêu cầu…</div>
  const { items, page, totalPages } = data
  if (!items.length) {
    const filtered = filters.keyword || filters.category !== 'ALL' || filters.status !== 'ALL' || page > 0
    return (
      <div className="ph-empty" role="status">
        {filtered ? <SearchX /> : <Headset />}
        <p>{filtered ? 'Không tìm thấy yêu cầu phù hợp' : 'Bạn chưa gửi yêu cầu nào'}</p>
        {filtered
          ? <button className="ph-link" onClick={onReset}>Xóa bộ lọc và từ khóa</button>
          : <Link className="ph-link" to="/customer/bookings">Chọn đơn cần hỗ trợ</Link>}
      </div>
    )
  }
  return (
    <>
      {items.map(item => <RequestRow key={item.id} item={item} filters={filters} />)}
      {totalPages > 1 && (
        <footer className="ph-foot justify-end">
          <button className="ph-icon-btn ph-page-btn" disabled={page <= 0} aria-label="Trang trước" onClick={() => onPage(page - 1)}>
            <ChevronLeft size={16} />
          </button>
          <span aria-live="polite">Trang {page + 1} / {totalPages}</span>
          <button className="ph-icon-btn ph-page-btn" disabled={page + 1 >= totalPages} aria-label="Trang sau" onClick={() => onPage(page + 1)}>
            <ChevronRight size={16} />
          </button>
        </footer>
      )}
    </>
  )
}

function CustomerSupport() {
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const bookingId = /^[1-9][0-9]*$/.test(params.get('bookingId')) ? params.get('bookingId') : ''
  const creating = Boolean(bookingId) || params.has('new')
  const [filters, setFilters] = useState(() => location.state?.filters || initial)
  const [search, setSearch] = useState(filters.keyword)
  const [client] = useState(() => new QueryClient())

  useEffect(() => {
    const keyword = search.trim()
    if (keyword === filters.keyword) return
    const timer = setTimeout(() => setFilters(prev => ({ ...prev, keyword, page: 0 })), 300)
    return () => clearTimeout(timer)
  }, [search, filters.keyword])

  const query = useQuery({
    queryKey: ['customer-complaints', filters],
    queryFn: async ({ signal }) => (await getMyComplaints({ ...filters, size: 4 }, signal)).pageData,
    enabled: !creating,
    retry: false,
    gcTime: 0,
  }, client)
  const { refetch } = query
  useEffect(() => {
    if (creating) return
    return subscribeChatEvents({
      onNotification: event => { if (event?.notification?.entityType === 'COMPLAINT') refetch() },
      onMessage: event => { if (event?.conversationType === 'SUPPORT') refetch() },
      onReconnect: () => refetch(),
    })
  }, [creating, refetch])

  function select(change) {
    setFilters(prev => ({ ...prev, page: 0, ...change }))
  }

  async function submit(values) {
    try {
      const { data, message } = await createCustomerComplaint(values)
      toast.success(message)
      if (data?.id) navigate('/customer/complaints/' + data.id, { replace: true })
      else setParams({}, { replace: true })
    } catch (error) {
      toast.error(error.response?.data?.message || 'Không thể gửi yêu cầu hỗ trợ.')
    }
  }

  if (creating) {
    return <CreateComplaintForm key={bookingId} defaultBookingId={bookingId} defaultCategory={filters.category}
      onClose={() => setParams({}, { replace: true })} onSubmitComplaint={submit} />
  }

  return (
    <SupportLayout title="Hỗ trợ và khiếu nại">
      <section className="ph-sheet" aria-label="Yêu cầu của tôi">
        <div className="support-toolbar">
          <div className="support-tabs" role="group" aria-label="Trạng thái yêu cầu">
            {statuses.map(([key, { label }]) => (
              <button key={key} aria-pressed={filters.status === key} onClick={() => select({ status: key })}>{label}</button>
            ))}
          </div>
          <SupportSelect className="support-mobile" aria-label="Trạng thái yêu cầu" value={filters.status}
            onChange={event => select({ status: event.target.value })}>
            {statuses.map(([key, { label }]) => <option key={key} value={key}>{key === 'ALL' ? 'Tất cả yêu cầu' : label}</option>)}
          </SupportSelect>
          <button className="ph-btn ph-primary" onClick={() => setParams({ new: '1' })}><Plus size={17} />Gửi yêu cầu</button>
        </div>
        <div className="ph-tools">
          <label className="ph-search">
            <Search size={18} className="shrink-0" />
            <input type="search" aria-label="Tìm tiêu đề, mã đơn hoặc tin nhắn" placeholder="Tìm tiêu đề, mã đơn, tin nhắn"
              maxLength={200} value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <SupportSelect icon={<SlidersHorizontal size={16} />} aria-label="Danh mục hỗ trợ" value={filters.category}
            onChange={event => select({ category: event.target.value })}>
            <option value="ALL">Tất cả danh mục</option>
            <CategoryOptions />
          </SupportSelect>
          <span className="ph-meta ml-auto" role="status">{query.data && query.data.totalElements + ' yêu cầu'}</span>
        </div>
        {query.isRefetchError && <p className="p-3 text-center" role="alert">Không thể cập nhật yêu cầu. <button className="ph-link" onClick={() => refetch()}>Thử lại</button></p>}
        <RequestList query={query} filters={filters} onPage={page => select({ page })}
          onReset={() => { setSearch(''); setFilters(initial) }} />
      </section>
    </SupportLayout>
  )
}

export function CustomerComplaintsPage() {
  const accountId = useAuthStore(state => state.account?.id)
  return <CustomerSupport key={accountId} />
}

export default CustomerComplaintsPage
