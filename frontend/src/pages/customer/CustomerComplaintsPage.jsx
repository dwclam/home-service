import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Clock,
  CreditCard,
  HelpCircle,
  Image as ImageIcon,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getMyComplaints,
  createCustomerComplaint,
} from '../../features/support/api'
import { subscribeChatEvents } from '../../lib/chatSocket'
import {
  COMPLAINT_STATUS,
  COMPLAINT_STATUS_CONFIG,
  COMPLAINT_CATEGORY,
  COMPLAINT_CATEGORY_LABELS,
} from '../../constants/status'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { Select } from '../../components/ui/Select'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import { CreateComplaintModal } from '../../features/support/components/CreateComplaintModal'
import {
  SlidingTabs,
  SpotlightCard,
  StaggerItem,
} from '../../components/motion/MotionPrimitives'
import { formatDateTimeVi } from '../../lib/date'

const PAGE_SIZE = 10

const STATUS_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: COMPLAINT_STATUS.OPEN, label: 'Mới tiếp nhận' },
  { key: COMPLAINT_STATUS.IN_REVIEW, label: 'Đang xử lý' },
  { key: COMPLAINT_STATUS.RESOLVED, label: 'Đã giải quyết' },
  { key: COMPLAINT_STATUS.REJECTED, label: 'Đã từ chối' },
]

const STATUS_LEFT_BORDER = {
  [COMPLAINT_STATUS.OPEN]: '!border-l-4 !border-l-amber-500',
  [COMPLAINT_STATUS.IN_REVIEW]: '!border-l-4 !border-l-sky-500',
  [COMPLAINT_STATUS.RESOLVED]: '!border-l-4 !border-l-emerald-500',
  [COMPLAINT_STATUS.REJECTED]: '!border-l-4 !border-l-red-500',
}

const QUICK_HELP_TOPICS = [
  {
    category: COMPLAINT_CATEGORY.SERVICE,
    title: 'Chất lượng dịch vụ',
    description: 'Thợ đến muộn, làm chưa đạt hoặc cần hỗ trợ đơn đang thực hiện',
    icon: Wrench,
    iconWrap: 'bg-primary-50 text-primary-600 border-primary-100',
  },
  {
    category: COMPLAINT_CATEGORY.PAYMENT,
    title: 'Thanh toán & Hoàn tiền',
    description: 'Chưa nhận tiền hoàn cọc, giao dịch VNPay lỗi hoặc sai số tiền',
    icon: CreditCard,
    iconWrap: 'bg-emerald-50 text-emerald-600 border-emerald-100',
  },
  {
    category: COMPLAINT_CATEGORY.OTHER,
    title: 'Tài khoản & Hỗ trợ khác',
    description: 'Sự cố đăng nhập, thông tin cá nhân hoặc góp ý cho Nestify',
    icon: HelpCircle,
    iconWrap: 'bg-indigo-50 text-indigo-600 border-indigo-100',
  },
]

export const CustomerComplaintsPage = () => {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const bookingIdFromQuery = searchParams.get('bookingId') || ''

  const [pageData, setPageData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 1,
  })
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [keyword, setKeyword] = useState('')
  const [currentPage, setCurrentPage] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [createModalState, setCreateModalState] = useState(() => ({
    open: Boolean(bookingIdFromQuery),
    category: COMPLAINT_CATEGORY.SERVICE,
    subject: '',
  }))

  const openCreateModal = ({
    category = COMPLAINT_CATEGORY.SERVICE,
    subject = '',
  } = {}) => {
    setCreateModalState({ open: true, category, subject })
  }

  const closeCreateModal = () => {
    setCreateModalState((prev) => ({ ...prev, open: false }))
    if (bookingIdFromQuery) {
      setSearchParams({}, { replace: true })
    }
  }

  const loadComplaints = () => {
    setIsLoading(true)
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    let isMounted = true
    const fetchComplaints = async () => {
      try {
        const res = await getMyComplaints({
          status: statusFilter,
          category: categoryFilter,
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
            'Không thể tải danh sách yêu cầu hỗ trợ.'
        )
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    fetchComplaints()
    return () => {
      isMounted = false
    }
  }, [statusFilter, categoryFilter, currentPage, reloadTick])

  // Tự làm mới danh sách khi có phản hồi / cập nhật khiếu nại realtime qua STOMP
  useEffect(() => {
    return subscribeChatEvents({
      onNotification: (event) => {
        if (event?.notification?.entityType === 'COMPLAINT') {
          setReloadTick((prev) => prev + 1)
        }
      },
      onMessage: (event) => {
        if (event?.conversationType === 'SUPPORT') {
          setReloadTick((prev) => prev + 1)
        }
      },
    })
  }, [])

  const handleCreateComplaint = async (values) => {
    try {
      const res = await createCustomerComplaint(values)
      toast.success(res.message)
      closeCreateModal()
      if (res.data?.id) {
        navigate(`/customer/complaints/${res.data.id}`)
      } else {
        loadComplaints()
      }
    } catch (error) {
      toast.error(
        error?.response?.data?.message || 'Không thể gửi yêu cầu hỗ trợ.'
      )
    }
  }

  const complaints = useMemo(() => {
    const items = pageData.items || []
    const q = keyword.trim().toLowerCase()
    if (!q) return items
    return items.filter((item) => {
      const haystack = [
        item.subject,
        item.bookingCode,
        item.lastMessagePreview,
        COMPLAINT_CATEGORY_LABELS[item.category],
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [pageData.items, keyword])

  return (
    <div className="flex-1 py-8 font-sans">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 space-y-5">
        {/* Header + nút Tạo yêu cầu */}
        <div className="nestify-section-enter flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-ink">
              Trung tâm Hỗ trợ &amp; Khiếu nại
            </h1>
            <p className="mt-1 text-sm text-neutral-600">
              Chọn nhanh vấn đề bạn đang gặp hoặc theo dõi trực tiếp các yêu cầu đã gửi.
            </p>
          </div>

          <Button
            type="button"
            variant="primary"
            size="md"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => openCreateModal()}
            className="shrink-0"
          >
            Tạo yêu cầu mới
          </Button>
        </div>

        {/* Cam kết SLA & Bảo vệ quyền lợi khách hàng */}
        <div className="nestify-section-enter flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-[#dce7f5] bg-[#f8fbff] px-4 py-2.5 text-xs text-neutral-700">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <Clock className="h-3.5 w-3.5 text-primary-600 shrink-0" aria-hidden="true" />
            Phản hồi trong 2–4 giờ làm việc
          </span>
          <span className="hidden sm:inline text-neutral-300" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
            Đơn gắn khiếu nại được tự động tạm giữ đối soát để bảo vệ tiền cọc &amp; quyền lợi của bạn
          </span>
        </div>

        {/* 3 thẻ chọn nhanh vấn đề hay gặp (Grab / Shopee style) */}
        <div className="nestify-section-enter grid grid-cols-1 sm:grid-cols-3 gap-3">
          {QUICK_HELP_TOPICS.map((topic) => {
            const Icon = topic.icon
            return (
              <button
                key={topic.category}
                type="button"
                onClick={() => openCreateModal({ category: topic.category })}
                className="group flex items-start gap-3 rounded-xl border border-[#e1ebf7] bg-white p-3.5 text-left shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-md cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25"
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${topic.iconWrap}`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-sm font-bold text-ink group-hover:text-primary-700 transition-colors">
                      {topic.title}
                    </span>
                    <ArrowRight
                      className="h-3.5 w-3.5 shrink-0 text-neutral-400 transition-transform group-hover:translate-x-0.5 group-hover:text-primary-600"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="text-xs text-neutral-500 leading-relaxed line-clamp-2">
                    {topic.description}
                  </p>
                </div>
              </button>
            )
          })}
        </div>

        {/* Bộ lọc trạng thái + tìm kiếm + danh mục (2 hàng cân đối, không bị cuộn ngang) */}
        <div className="nestify-card nestify-section-enter px-4 pt-2 pb-3.5 sm:px-5 space-y-3">
          <div className="flex items-center justify-between gap-3 border-b border-[#edf3fc]">
            <SlidingTabs
              items={STATUS_TABS}
              value={statusFilter}
              onChange={(key) => {
                setStatusFilter(key)
                setCurrentPage(0)
              }}
              variant="underline"
              ariaLabel="Lọc trạng thái khiếu nại"
              className="border-b-0 flex-1 min-w-0"
            />
            {!isLoading && (
              <span className="hidden sm:inline-block shrink-0 pb-2 text-xs text-neutral-500 tabular-nums">
                <strong className="font-semibold text-ink">
                  {keyword.trim() ? complaints.length : pageData.totalElements}
                </strong>{' '}
                yêu cầu
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Tìm theo mã đơn (BK-...), tiêu đề hoặc nội dung trao đổi..."
                className="h-9 w-full rounded-lg border border-[#dce7f5] bg-[#f8fbff] pl-9 pr-8 text-xs sm:text-sm text-ink outline-none transition-colors placeholder:text-neutral-400 focus:border-primary-500 focus:bg-white focus:ring-2 focus:ring-primary-500/15"
              />
              {keyword && (
                <button
                  type="button"
                  onClick={() => setKeyword('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="sm:w-56 shrink-0">
              <Select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value)
                  setCurrentPage(0)
                }}
                aria-label="Lọc danh mục hỗ trợ"
                className="h-9 text-xs"
              >
                <option value="ALL">Tất cả danh mục</option>
                {Object.values(COMPLAINT_CATEGORY).map((cat) => (
                  <option key={cat} value={cat}>
                    {COMPLAINT_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>

        {/* Danh sách yêu cầu */}
        {errorMessage ? (
          <div className="nestify-card nestify-section-enter p-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
            <p className="text-sm text-neutral-700">{errorMessage}</p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={loadComplaints}
            >
              Thử lại
            </Button>
          </div>
        ) : isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="nestify-card h-28 animate-pulse"
              />
            ))}
          </div>
        ) : complaints.length === 0 ? (
          <div className="nestify-card nestify-section-enter">
            <EmptyState
              title={
                keyword.trim()
                  ? 'Không tìm thấy yêu cầu phù hợp'
                  : 'Chưa có yêu cầu hỗ trợ nào'
              }
              description={
                keyword.trim()
                  ? 'Thử nhập từ khóa khác hoặc xóa ô tìm kiếm để xem toàn bộ yêu cầu của bạn.'
                  : 'Khi cần hỗ trợ về đơn đặt lịch, hoàn tiền hoặc dịch vụ, hãy chọn một nhóm vấn đề phía trên.'
              }
              action={
                keyword.trim() ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setKeyword('')}
                  >
                    Xóa tìm kiếm
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    leftIcon={<Plus className="w-4 h-4" />}
                    onClick={() => openCreateModal()}
                  >
                    Tạo yêu cầu hỗ trợ
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <div
            key={`${statusFilter}-${categoryFilter}-${currentPage}`}
            className="space-y-3"
          >
            {complaints.map((item, index) => {
              const leftBorder =
                STATUS_LEFT_BORDER[item.status] || 'border-l-primary-500'
              const photoCount = Array.isArray(item.attachmentUrls)
                ? item.attachmentUrls.length
                : 0

              return (
                <StaggerItem key={item.id} index={index}>
                  <SpotlightCard
                    as={Link}
                    to={`/customer/complaints/${item.id}`}
                    className={`group block ${leftBorder} p-4 sm:px-5 sm:py-4 transition-all hover:border-primary-300`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center rounded-md border border-[#dce7f5] bg-[#f4f8ff] px-2 py-0.5 text-[11px] font-semibold text-primary-700">
                            {COMPLAINT_CATEGORY_LABELS[item.category] ||
                              item.category}
                          </span>
                          {item.bookingCode && (
                            <span className="inline-flex items-center rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-ink tabular-nums">
                              {item.bookingCode}
                            </span>
                          )}
                          <StatusBadge
                            status={item.status}
                            configMap={COMPLAINT_STATUS_CONFIG}
                          />
                          {photoCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500">
                              <ImageIcon className="h-3 w-3 text-neutral-400" />
                              {photoCount} ảnh
                            </span>
                          )}
                        </div>

                        <h2 className="text-[15px] font-bold text-ink group-hover:text-primary-700 transition-colors line-clamp-1">
                          {item.subject}
                        </h2>

                        {item.lastMessagePreview && (
                          <p className="text-xs text-neutral-600 truncate flex items-center gap-1.5">
                            <MessageSquare className="w-3.5 h-3.5 text-primary-500/75 shrink-0" />
                            <span className="truncate">
                              {item.lastMessagePreview}
                            </span>
                          </p>
                        )}
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 text-xs text-neutral-500 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#edf3fc]">
                        <div className="sm:text-right space-y-0.5">
                          <p className="inline-flex items-center gap-1 tabular-nums">
                            <Calendar className="w-3.5 h-3.5 text-primary-500/75" />
                            <span>
                              {formatDateTimeVi(
                                item.lastMessageAt || item.createdAt
                              )}
                            </span>
                          </p>
                          {item.assignedAdminName && (
                            <p className="text-[11px] text-neutral-500">
                              Phụ trách:{' '}
                              <span className="font-medium text-ink">
                                {item.assignedAdminName}
                              </span>
                            </p>
                          )}
                        </div>

                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 group-hover:text-primary-700">
                          <span>Xem &amp; trao đổi</span>
                          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </div>
                  </SpotlightCard>
                </StaggerItem>
              )
            })}

            {!keyword.trim() && pageData.totalPages > 1 && (
              <div className="nestify-card overflow-hidden">
                <Pagination
                  page={pageData.page}
                  size={pageData.size}
                  totalElements={pageData.totalElements}
                  totalPages={pageData.totalPages}
                  onPageChange={(nextPage) => setCurrentPage(nextPage)}
                />
              </div>
            )}
          </div>
        )}
      </div>

      <CreateComplaintModal
        isOpen={createModalState.open}
        defaultBookingId={bookingIdFromQuery}
        defaultCategory={createModalState.category}
        defaultSubject={createModalState.subject}
        onClose={closeCreateModal}
        onSubmitComplaint={handleCreateComplaint}
      />
    </div>
  )
}

export default CustomerComplaintsPage
