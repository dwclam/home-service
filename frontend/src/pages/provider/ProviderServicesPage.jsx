import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CircleAlert, Plus, Search, SearchX, Trash2, Wrench, X } from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getActiveCategories,
  getMyServicesPage,
  createProviderService,
  updateProviderService,
  publishProviderService,
  archiveProviderService,
  deleteProviderService,
} from '../../features/catalog/api'
import { SERVICE_STATUS, SERVICE_STATUS_CONFIG } from '../../constants/status'
import { Button } from '../../components/ui/Button'
import { ServiceFormModal } from '../../features/catalog/components/ServiceFormModal'
import { ProviderPageHeading } from '../../features/provider/components/ProviderPageHeading'
import { ProviderPagination } from '../../features/provider/components/ProviderPagination'
import { ServiceTable } from '../../features/provider/services/ServiceTable'
import '../../features/provider/services/services.css'

const PAGE_SIZE = 6
const STATUS_TABS = ['ALL', SERVICE_STATUS.PUBLISHED, SERVICE_STATUS.DRAFT, SERVICE_STATUS.ARCHIVED]
const feedback = { id: 'provider-service-action', position: 'top-center' }

function ServiceToolbar({ status, onStatusChange, keyword, onSearch }) {
  return (
    <div className="psv-toolbar">
      <div className="psv-tabs" role="group" aria-label="Trạng thái gói dịch vụ">
        {STATUS_TABS.map(key => (
          <button key={key} aria-pressed={status === key} onClick={() => onStatusChange(key)}>
            {key === 'ALL' ? 'Tất cả' : SERVICE_STATUS_CONFIG[key].label}
          </button>
        ))}
      </div>
      <div className="psv-search">
        <Search size={17} />
        <input
          aria-label="Tìm theo tên gói hoặc danh mục trên trang này"
          placeholder="Tìm tên gói, danh mục trên trang này"
          value={keyword}
          onChange={event => onSearch(event.target.value)}
        />
        {keyword && (
          <button aria-label="Xóa từ khóa" onClick={() => onSearch('')}><X size={15} /></button>
        )}
      </div>
    </div>
  )
}

export const ProviderServicesPage = () => {
  const [now, setNow] = useState(() => new Date())
  const [categories, setCategories] = useState([])
  const [pageData, setPageData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 1,
  })
  const [currentPage, setCurrentPage] = useState(0)
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [keyword, setKeyword] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  const [form, setForm] = useState(null)
  const [deletingService, setDeletingService] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    let isMounted = true
    const fetchCategories = async () => {
      try {
        const res = await getActiveCategories()
        if (isMounted) {
          setCategories(res.items || [])
        }
      } catch (err) {
        console.warn('Could not load categories:', err)
      }
    }
    fetchCategories()
    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    let isMounted = true

    const fetchServices = async () => {
      try {
        const res = await getMyServicesPage({
          page: currentPage,
          size: PAGE_SIZE,
          status: statusFilter,
          keyword,
        })
        if (!isMounted) return
        setPageData(res.pageData)
        setError('')
      } catch (err) {
        if (!isMounted) return
        setError(
          err?.response?.data?.message ||
            err?.message ||
            'Không thể tải danh sách dịch vụ.'
        )
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    fetchServices()

    return () => {
      isMounted = false
    }
  }, [currentPage, statusFilter, keyword, reloadTick])

  const triggerReload = (nextPage = currentPage) => {
    setIsLoading(true)
    setError('')
    setCurrentPage(nextPage)
    setReloadTick((prev) => prev + 1)
  }

  const changeFilters = (status, query) => {
    if (status === statusFilter && query === keyword && currentPage === 0) return
    setIsLoading(true)
    setStatusFilter(status)
    setKeyword(query)
    setCurrentPage(0)
  }

  const handleOpenCreate = () => setForm({ service: null })
  const handleOpenEdit = (service) => setForm({ service })

  const handleSaveService = async (formValues) => {
    const editingService = form.service
    try {
      if (editingService?.id) {
        await updateProviderService(
          editingService.id,
          formValues,
          editingService.status
        )
        toast.success('Đã cập nhật gói dịch vụ.', feedback)
      } else {
        await createProviderService(formValues)
        toast.success('Đã tạo gói dịch vụ mới.', feedback)
      }
      setForm(null)
      triggerReload(currentPage)
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          'Lưu gói dịch vụ thất bại.',
        feedback
      )
    }
  }

  const handleQuickStatusChange = async (service, nextStatus) => {
    try {
      if (nextStatus === SERVICE_STATUS.PUBLISHED) {
        await publishProviderService(service.id)
      } else if (nextStatus === SERVICE_STATUS.ARCHIVED) {
        await archiveProviderService(service.id)
      }
      toast.success(
        nextStatus === SERVICE_STATUS.PUBLISHED
          ? 'Đã đăng công khai gói dịch vụ.'
          : 'Đã lưu trữ gói dịch vụ.',
        feedback
      )
      triggerReload(currentPage)
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          'Không thể chuyển trạng thái gói dịch vụ.',
        feedback
      )
    }
  }

  const handleCloseDelete = () => {
    if (isDeleting) return
    setDeletingService(null)
  }

  const handleConfirmDelete = async () => {
    if (!deletingService?.id) return
    setIsDeleting(true)
    try {
      await deleteProviderService(deletingService.id)
      toast.success('Đã xóa gói dịch vụ.', feedback)
      const nextPage =
        pageData.items.length === 1 && currentPage > 0
          ? currentPage - 1
          : currentPage
      setDeletingService(null)
      triggerReload(nextPage)
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          'Không thể xóa gói dịch vụ.',
        feedback
      )
    } finally {
      setIsDeleting(false)
    }
  }

  const search = keyword.trim()
  const filtered = statusFilter !== 'ALL' || search

  function renderResults() {
    if (isLoading) return <div className="np-empty" role="status">Đang tải gói dịch vụ…</div>
    if (error) {
      return (
        <div className="np-empty" role="alert">
          <CircleAlert />
          {error}
          <button className="np-link" onClick={() => triggerReload()}>Thử lại</button>
        </div>
      )
    }
    if (!pageData.items.length) {
      return (
        <div className="np-empty" role="status">
          {filtered ? <SearchX /> : <Wrench />}
          <strong>{search && pageData.totalPages > 1 ? 'Không tìm thấy gói trên trang này'
            : filtered ? 'Không có gói dịch vụ phù hợp' : 'Chưa có gói dịch vụ nào'}</strong>
          {filtered ? (
            <button className="np-link" onClick={() => changeFilters('ALL', '')}>Đặt lại bộ lọc</button>
          ) : (
            <button className="np-link" onClick={handleOpenCreate}>Tạo gói dịch vụ</button>
          )}
        </div>
      )
    }
    return (
      <ServiceTable
        items={pageData.items}
        onEdit={handleOpenEdit}
        onStatusChange={handleQuickStatusChange}
        onDelete={setDeletingService}
      />
    )
  }

  return (
    <main className="np-main psv-page">
      <ProviderPageHeading title="Gói dịch vụ" now={now}>
        <button className="np-button bg-[#1163ed] text-white border-transparent hover:bg-[#0753cd]"
          aria-label="Thêm gói dịch vụ" onClick={handleOpenCreate}>
          <Plus size={17} /><span>Thêm gói dịch vụ</span>
        </button>
      </ProviderPageHeading>

      <section className="np-box" aria-label="Danh sách gói dịch vụ">
        <ServiceToolbar
          status={statusFilter}
          keyword={keyword}
          onStatusChange={status => changeFilters(status, keyword)}
          onSearch={query => changeFilters(statusFilter, query)}
        />
        <div className="psv-body" style={{ '--page-size': PAGE_SIZE }} aria-busy={isLoading}>
          {renderResults()}
        </div>
        {!isLoading && !error && (
          <ProviderPagination
            data={pageData}
            search={search}
            unit="gói dịch vụ"
            label="Phân trang gói dịch vụ"
            onPageChange={triggerReload}
          />
        )}
      </section>

      {form && (
        <ServiceFormModal
          onClose={() => setForm(null)}
          onSubmitService={handleSaveService}
          initialData={form.service}
          categories={categories}
        />
      )}

      {deletingService &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px]"
            onClick={handleCloseDelete}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-service-modal-title"
              className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl bg-white border border-neutral-200 shadow-2xl font-sans"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-red-50 border border-red-100 flex items-center justify-center text-red-600 shrink-0">
                    <AlertTriangle className="w-4.5 h-4.5" />
                  </div>
                  <h3
                    id="delete-service-modal-title"
                    className="text-[16px] font-semibold text-ink"
                  >
                    Xóa gói dịch vụ
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleCloseDelete}
                  disabled={isDeleting}
                  className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 cursor-pointer disabled:opacity-50"
                  aria-label="Đóng hộp thoại"
                >
                  <X className="w-4.5 h-4.5" />
                </button>
              </div>

              <div className="px-6 py-5 space-y-3 text-sm text-neutral-600 [overflow-wrap:anywhere]">
                <p>
                  Bạn có chắc chắn muốn xóa vĩnh viễn gói dịch vụ{' '}
                  <span className="font-semibold text-ink">
                    &ldquo;{deletingService.title}&rdquo;
                  </span>{' '}
                  không?
                </p>
                <p className="text-xs text-neutral-500 bg-neutral-50 border border-neutral-200 rounded-xl px-3.5 py-2.5">
                  Hành động này không thể hoàn tác. Nếu gói dịch vụ đã từng phát
                  sinh đơn đặt lịch, hệ thống sẽ giữ lại để bảo toàn lịch sử đơn
                  hàng và bạn nên dùng chức năng{' '}
                  <span className="font-semibold text-neutral-700">Lưu trữ</span>
                  .
                </p>
              </div>

              <div className="px-6 py-4 bg-neutral-50/70 border-t border-neutral-200 flex items-center justify-end gap-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleCloseDelete}
                  disabled={isDeleting}
                >
                  Hủy
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  isLoading={isDeleting}
                  onClick={handleConfirmDelete}
                  leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                >
                  Xóa vĩnh viễn
                </Button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </main>
  )
}

export default ProviderServicesPage
