import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, SearchX } from 'lucide-react'
import toast from 'react-hot-toast'
import { getAdminCategories, toggleAdminCategoryActive } from '../../features/admin/categoryApi'
import { buildCategoryTree, categoryFilter } from '../../features/admin/categories/categoryTree'
import { CategoryTable, CategoryToolbar } from '../../features/admin/categories/CategoryTable'
import { CategoryEditor, CategoryBlockedDialog } from '../../features/admin/categories/CategoryDialogs'
import { AdminPageHeading, DashboardLayout } from '../../features/admin/dashboard/DashboardNav'
import { DashboardDrawer } from '../../features/admin/dashboard/DashboardDrawer'
import { allTime } from '../../features/admin/payments/paymentList'
import '../../features/admin/bookings/bookings.css'
import '../../features/admin/categories/categories.css'

const notice = { position: 'top-center', id: 'category-action' }

export function AdminCategoriesPage() {
  const [categories, setCategories] = useState([])
  const [loadState, setLoadState] = useState('loading')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('ALL')
  const [expanded, setExpanded] = useState(new Set())
  const [editor, setEditor] = useState(null)
  const [blocked, setBlocked] = useState(null)
  const [toggling, setToggling] = useState(false)
  const [view, setView] = useState(null)
  const pendingFocus = useRef(null)

  useEffect(() => {
    if (loadState !== 'loading') return
    let ignore = false
    getAdminCategories().then(data => {
      if (ignore) return
      setCategories(data)
      setLoadState('ready')
    }).catch(() => {
      if (!ignore) setLoadState('error')
    })
    return () => { ignore = true }
  }, [loadState])

  const tree = useMemo(() => buildCategoryTree(categories), [categories])
  const matches = categoryFilter(status, search)
  const filtered = Boolean(matches)
  const rows = tree.rows.filter(({ category, ancestors }) =>
    filtered ? matches(category) : ancestors.every(parent => expanded.has(parent.id)))

  useEffect(() => {
    if (loadState !== 'ready' || pendingFocus.current === null) return
    document.getElementById('category-' + pendingFocus.current)?.focus()
    pendingFocus.current = null
  }, [loadState, expanded])

  function resetFilters() {
    setSearch('')
    setStatus('ALL')
  }

  function toggleBranch(id) {
    const next = new Set(expanded)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setExpanded(next)
  }

  function reveal(category, expandSelf = false) {
    resetFilters()
    const parentId = expandSelf ? category.id : category.parentId
    const parent = tree.rows.find(row => row.category.id === parentId)
    if (parent) {
      setExpanded(new Set([...expanded, ...parent.ancestors.map(item => item.id), parentId]))
    }
    pendingFocus.current = category.id
  }

  function saved(category) {
    toast.success(`Đã ${editor.category ? 'cập nhật' : 'tạo'} danh mục “${category.name}”.`, notice)
    setEditor(null)
    if (editor.category && matches?.(category)) pendingFocus.current = category.id
    else reveal(category)
    setLoadState('loading')
  }

  async function toggleActive({ category, children }) {
    setToggling(true)
    try {
      const updated = await toggleAdminCategoryActive(category.id, !category.active)
      setCategories(current => current.map(item => item.id === category.id ? updated : item))
      toast.success(`Đã ${updated.active ? 'kích hoạt' : 'tạm ẩn'} danh mục “${category.name}”.`, notice)
    } catch (error) {
      const parent = tree.byId.get(category.parentId)
      const blockers = category.active ? children.filter(child => child.active) : [parent].filter(item => item && !item.active)
      if (error.response?.data?.code === 'BUSINESS_ERROR' && blockers.length) {
        setBlocked({ category, blockers })
      } else {
        toast.error(error.response?.data?.message || 'Không thể thay đổi trạng thái danh mục.', notice)
      }
    } finally {
      setToggling(false)
    }
  }

  const counts = loadState === 'ready'
    ? [categories.length, tree.activeCount, categories.length - tree.activeCount]
    : null
  return (
    <DashboardLayout show={key => setView({ key })}>
      <div className="bk-page cat-page">
        <AdminPageHeading title="Danh mục dịch vụ"
          status={counts && `${tree.rootCount} danh mục gốc · ${categories.length - tree.rootCount} danh mục con`}>
          <button className="ov-btn ov-primary" aria-label="Thêm danh mục" aria-haspopup="dialog"
            disabled={!counts || toggling} onClick={() => setEditor({})}>
            <Plus size={16} /><span>Thêm<span className="cat-long"> danh mục</span></span>
          </button>
        </AdminPageHeading>
        <div className="bk-list">
          <CategoryToolbar counts={counts} status={status} onStatus={setStatus} search={search} onSearch={setSearch}
            filtered={filtered} onReset={resetFilters} results={rows.length} branches={tree.branches}
            expanded={expanded} onExpand={setExpanded} />
          {loadState === 'loading' ? (
            <div className="ov-empty" role="status">Đang tải danh mục…</div>
          ) : loadState === 'error' ? (
            <div className="ov-empty" role="alert">
              Không thể tải danh sách danh mục.
              <button className="ov-link" onClick={() => setLoadState('loading')}>Thử lại</button>
            </div>
          ) : rows.length ? (
            <CategoryTable rows={rows} filtered={filtered} expanded={expanded} onBranch={toggleBranch}
              busy={toggling} onEdit={setEditor} onToggle={toggleActive} />
          ) : (
            <div className="ov-empty" role="status">
              <SearchX size={28} />
              <strong>{filtered ? 'Không tìm thấy danh mục phù hợp' : 'Chưa có danh mục dịch vụ'}</strong>
              {filtered && <button className="ov-link" onClick={resetFilters}>Xóa bộ lọc và từ khóa</button>}
            </div>
          )}
        </div>
        {editor && <CategoryEditor {...editor} tree={tree} onClose={() => setEditor(null)} onSaved={saved} />}
        {blocked && <CategoryBlockedDialog {...blocked} onClose={() => setBlocked(null)}
          onReveal={target => {
            setBlocked(null)
            reveal(target, true)
          }} />}
      </div>
      {view && <DashboardDrawer view={view} range={allTime} onClose={() => setView(null)} />}
    </DashboardLayout>
  )
}

export default AdminCategoriesPage
