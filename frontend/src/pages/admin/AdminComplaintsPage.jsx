import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, Eye } from 'lucide-react'

import { getAdminComplaints } from '../../features/admin/operationsApi'
import { useAuthStore } from '../../features/auth/authStore'
import {
  COMPLAINT_STATUS,
  COMPLAINT_STATUS_CONFIG,
  COMPLAINT_CATEGORY,
  COMPLAINT_CATEGORY_LABELS,
} from '../../constants/status'
import { DataTable } from '../../components/ui/DataTable'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { formatDateTimeVi } from '../../lib/date'

const PAGE_SIZE = 10

const STATUS_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: COMPLAINT_STATUS.OPEN, label: 'Mới tiếp nhận' },
  { key: COMPLAINT_STATUS.IN_REVIEW, label: 'Đang xử lý' },
  { key: COMPLAINT_STATUS.RESOLVED, label: 'Đã giải quyết' },
  { key: COMPLAINT_STATUS.REJECTED, label: 'Đã từ chối' },
]

export const AdminComplaintsPage = () => {
  const { account } = useAuthStore()

  const [pageData, setPageData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 1,
  })
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [assignmentScope, setAssignmentScope] = useState('ALL')
  const [keywordInput, setKeywordInput] = useState('')
  const [appliedKeyword, setAppliedKeyword] = useState('')
  const [currentPage, setCurrentPage] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  const triggerReload = () => {
    setIsLoading(true)
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    let isMounted = true
    const fetchComplaints = async () => {
      try {
        const res = await getAdminComplaints({
          status: statusFilter,
          category: categoryFilter,
          assignedAdminId:
            assignmentScope === 'MINE' ? account?.id : undefined,
          unassignedOnly: assignmentScope === 'UNASSIGNED',
          keyword: appliedKeyword,
          page: currentPage,
          size: PAGE_SIZE,
        })
        if (!isMounted) return
        setPageData(res.pageData)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted) return
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải danh sách khiếu nại.'
        )
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    fetchComplaints()
    return () => {
      isMounted = false
    }
  }, [
    statusFilter,
    categoryFilter,
    assignmentScope,
    appliedKeyword,
    currentPage,
    reloadTick,
    account?.id,
  ])

  const handleSearchSubmit = (e) => {
    e.preventDefault()
    setIsLoading(true)
    setCurrentPage(0)
    setAppliedKeyword(keywordInput.trim())
  }

  const columns = [
    {
      key: 'subject',
      title: 'Yêu cầu hỗ trợ',
      render: (row) => (
        <div className="max-w-[280px]">
          <Link
            to={`/admin/complaints/${row.id}`}
            className="font-semibold text-ink hover:text-primary-600 line-clamp-1"
          >
            {row.subject}
          </Link>
          <p className="text-xs text-neutral-500 mt-0.5">
            {COMPLAINT_CATEGORY_LABELS[row.category] || row.category}
            {row.booking?.bookingCode ? ` · ${row.booking.bookingCode}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'customer',
      title: 'Khách hàng',
      render: (row) => (
        <div>
          <p className="font-medium text-ink">
            {row.customer?.displayName || '—'}
          </p>
          <p className="text-xs text-neutral-500 tabular-nums">
            {row.customer?.phone || row.customer?.email || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'assignedAdmin',
      title: 'Phụ trách',
      render: (row) => (
        <span className="text-sm text-neutral-700">
          {row.assignedAdmin?.displayName || 'Chưa phân công'}
        </span>
      ),
    },
    {
      key: 'status',
      title: 'Trạng thái',
      render: (row) => (
        <StatusBadge
          status={row.status}
          configMap={COMPLAINT_STATUS_CONFIG}
        />
      ),
    },
    {
      key: 'updatedAt',
      title: 'Cập nhật cuối',
      render: (row) => (
        <span className="text-xs text-neutral-500 tabular-nums whitespace-nowrap">
          {formatDateTimeVi(row.lastMessageAt || row.updatedAt || row.createdAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      title: 'Thao tác',
      align: 'right',
      render: (row) => (
        <Link to={`/admin/complaints/${row.id}`}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<Eye className="w-4 h-4" />}
          >
            Xử lý
          </Button>
        </Link>
      ),
    },
  ]

  return (
    <div className="max-w-7xl mx-auto space-y-6 font-sans">
      <div className="nestify-section-enter">
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
          Quản lý khiếu nại & hỗ trợ
        </h1>
        <p className="text-sm text-neutral-500 mt-1">
          Tiếp nhận yêu cầu từ khách hàng, trao đổi trực tiếp và chốt phương án xử lý.
        </p>
      </div>

      <div className="nestify-card nestify-section-enter p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setIsLoading(true)
                  setStatusFilter(tab.key)
                  setCurrentPage(0)
                }}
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

        <form
          onSubmit={handleSearchSubmit}
          className="grid grid-cols-1 md:grid-cols-12 gap-3"
        >
          <div className="md:col-span-5">
            <Input
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
              placeholder="Tìm tiêu đề, tên khách, mã đơn..."
              leftIcon={<Search className="w-4 h-4" />}
            />
          </div>

          <div className="md:col-span-3">
            <Select
              value={categoryFilter}
              onChange={(e) => {
                setIsLoading(true)
                setCategoryFilter(e.target.value)
                setCurrentPage(0)
              }}
              aria-label="Lọc danh mục khiếu nại"
            >
              <option value="ALL">Tất cả danh mục</option>
              {Object.values(COMPLAINT_CATEGORY).map((cat) => (
                <option key={cat} value={cat}>
                  {COMPLAINT_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </Select>
          </div>

          <div className="md:col-span-2">
            <Select
              value={assignmentScope}
              onChange={(e) => {
                setIsLoading(true)
                setAssignmentScope(e.target.value)
                setCurrentPage(0)
              }}
              aria-label="Lọc phân công"
            >
              <option value="ALL">Mọi phân công</option>
              <option value="UNASSIGNED">Chưa tiếp nhận</option>
              <option value="MINE">Tôi phụ trách</option>
            </Select>
          </div>

          <div className="md:col-span-2">
            <Button type="submit" variant="secondary" size="md" fullWidth>
              Tìm kiếm
            </Button>
          </div>
        </form>
      </div>

      <div className="nestify-section-enter" style={{ animationDelay: '50ms' }}>
        <DataTable
          columns={columns}
          data={pageData.items}
          isLoading={isLoading}
          error={errorMessage}
          onRetry={triggerReload}
          emptyTitle="Chưa có khiếu nại phù hợp"
          emptyDescription="Các yêu cầu hỗ trợ hoặc khiếu nại của khách hàng sẽ xuất hiện tại đây."
          pagination={pageData}
          onPageChange={(nextPage) => {
            setIsLoading(true)
            setCurrentPage(nextPage)
          }}
        />
      </div>
    </div>
  )
}

export default AdminComplaintsPage
