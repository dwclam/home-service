import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Plus,
  Search,
  Edit3,
  Archive,
  Send,
  Clock,
  Image as ImageIcon,
  Trash2,
  AlertTriangle,
  X,
} from 'lucide-react'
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
import { DataTable } from '../../components/ui/DataTable'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { ServiceFormModal } from '../../features/catalog/components/ServiceFormModal'

const STATUS_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: SERVICE_STATUS.PUBLISHED, label: 'Đang công khai' },
  { key: SERVICE_STATUS.DRAFT, label: 'Bản nháp' },
  { key: SERVICE_STATUS.ARCHIVED, label: 'Đã lưu trữ' },
]

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

export const ProviderServicesPage = () => {
  const [categories, setCategories] = useState([])
  const [pageData, setPageData] = useState({
    items: [],
    page: 0,
    size: 6,
    totalElements: 0,
    totalPages: 1,
  })
  const [currentPage, setCurrentPage] = useState(0)
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [keyword, setKeyword] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingService, setEditingService] = useState(null)
  const [deletingService, setDeletingService] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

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
          size: 6,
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

  const handleStatusTabChange = (nextStatus) => {
    setIsLoading(true)
    setStatusFilter(nextStatus)
    setCurrentPage(0)
  }

  const handleKeywordChange = (e) => {
    setIsLoading(true)
    setKeyword(e.target.value)
    setCurrentPage(0)
  }

  const handleOpenCreate = () => {
    setEditingService(null)
    setModalOpen(true)
  }

  const handleOpenEdit = (service) => {
    setEditingService(service)
    setModalOpen(true)
  }

  const handleSaveService = async (formValues) => {
    try {
      if (editingService?.id) {
        await updateProviderService(
          editingService.id,
          formValues,
          editingService.status
        )
        toast.success('Đã cập nhật gói dịch vụ.')
      } else {
        await createProviderService(formValues)
        toast.success('Đã tạo gói dịch vụ mới.')
      }
      setModalOpen(false)
      setEditingService(null)
      triggerReload(currentPage)
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          'Lưu gói dịch vụ thất bại.'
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
          : 'Đã lưu trữ gói dịch vụ.'
      )
      triggerReload(currentPage)
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
          err?.message ||
          'Không thể chuyển trạng thái gói dịch vụ.'
      )
    }
  }

  const handleOpenDelete = (service) => {
    setDeletingService(service)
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
      toast.success('Đã xóa gói dịch vụ.')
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
          'Không thể xóa gói dịch vụ.'
      )
    } finally {
      setIsDeleting(false)
    }
  }

  const columns = [
    {
      key: 'title',
      title: 'Gói dịch vụ',
      render: (row) => {
        const coverImg = row.thumbnailUrl || row.images?.[0]?.imageUrl
        return (
          <div className="flex items-center gap-3 max-w-md">
            {coverImg ? (
              <img
                src={coverImg}
                alt={row.title}
                className="w-11 h-11 rounded-xl object-cover border border-[#dce7f5] shrink-0 bg-white"
              />
            ) : (
              <div className="nestify-icon-tile w-11 h-11 flex items-center justify-center shrink-0">
                <ImageIcon className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="font-semibold text-ink line-clamp-1">{row.title}</p>
              <p className="text-xs font-medium text-primary-600 line-clamp-1 mt-0.5">
                {row.categoryName || 'Danh mục dịch vụ'}
              </p>
            </div>
          </div>
        )
      },
    },
    {
      key: 'basePriceVnd',
      title: 'Giá niêm yết',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-ink tabular-nums whitespace-nowrap">
          {formatVnd(row.basePriceVnd)}
        </span>
      ),
    },
    {
      key: 'durationMinutes',
      title: 'Thời lượng',
      align: 'center',
      render: (row) => (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 tabular-nums">
          <Clock className="w-3.5 h-3.5 text-primary-500/75" />
          {row.durationMinutes} phút
        </span>
      ),
    },
    {
      key: 'status',
      title: 'Trạng thái',
      render: (row) => (
        <StatusBadge status={row.status} configMap={SERVICE_STATUS_CONFIG} />
      ),
    },
    {
      key: 'actions',
      title: 'Thao tác',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          {row.status !== SERVICE_STATUS.PUBLISHED && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                handleQuickStatusChange(row, SERVICE_STATUS.PUBLISHED)
              }
              leftIcon={<Send className="w-3.5 h-3.5 text-primary-600" />}
            >
              Công khai
            </Button>
          )}

          {row.status !== SERVICE_STATUS.ARCHIVED && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                handleQuickStatusChange(row, SERVICE_STATUS.ARCHIVED)
              }
              leftIcon={<Archive className="w-3.5 h-3.5 text-neutral-500" />}
            >
              Lưu trữ
            </Button>
          )}

          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleOpenEdit(row)}
            leftIcon={<Edit3 className="w-3.5 h-3.5" />}
          >
            Sửa
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleOpenDelete(row)}
            className="!text-red-600 !border-red-200 hover:!bg-red-50 hover:!border-red-300 active:!bg-red-100"
            leftIcon={<Trash2 className="w-3.5 h-3.5" />}
          >
            Xóa
          </Button>
        </div>
      ),
    },
  ]

  return (
    <div className="max-w-7xl mx-auto space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 nestify-section-enter">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
            Gói dịch vụ
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            Tạo mới, chỉnh giá, cập nhật ảnh minh họa và bật công khai các gói dịch vụ của cơ sở.
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          onClick={handleOpenCreate}
          leftIcon={<Plus className="w-4 h-4" />}
        >
          Thêm gói dịch vụ
        </Button>
      </div>

      <div className="nestify-card nestify-section-enter p-4 sm:p-5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleStatusTabChange(tab.key)}
                className={`h-9 px-3.5 rounded-xl text-xs font-semibold transition-colors duration-150 shrink-0 cursor-pointer ${
                  active
                    ? 'bg-primary-600 text-white shadow-[0_6px_14px_-6px_rgba(17,99,237,0.45)]'
                    : 'bg-white border border-[#dce7f5] text-neutral-600 hover:bg-[#f4f8ff] hover:text-primary-700'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        <div className="w-full md:w-72">
          <Input
            placeholder="Tìm theo tên gói hoặc danh mục..."
            value={keyword}
            onChange={handleKeywordChange}
            leftIcon={<Search className="w-4 h-4" />}
          />
        </div>
      </div>

      <div className="nestify-section-enter" style={{ animationDelay: '50ms' }}>
        <DataTable
          columns={columns}
          data={pageData.items}
          isLoading={isLoading}
          error={error}
          onRetry={() => triggerReload(currentPage)}
          emptyTitle="Chưa có gói dịch vụ nào"
          emptyAction={
            <Button
              variant="primary"
              size="sm"
              onClick={handleOpenCreate}
              leftIcon={<Plus className="w-4 h-4" />}
            >
              Tạo gói dịch vụ
            </Button>
          }
          pagination={pageData}
          onPageChange={(nextPage) => triggerReload(nextPage)}
        />
      </div>

      <ServiceFormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false)
          setEditingService(null)
        }}
        onSubmitService={handleSaveService}
        initialData={editingService}
        categories={categories}
      />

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
              className="w-full max-w-md rounded-2xl bg-white border border-neutral-200 shadow-2xl overflow-hidden font-sans"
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

              <div className="px-6 py-5 space-y-3 text-sm text-neutral-600">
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
    </div>
  )
}

export default ProviderServicesPage
