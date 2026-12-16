import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  Search,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { useAuthStore } from '../../features/auth/authStore'
import { ROLES, ROLE_LABELS } from '../../constants/roles'
import {
  getAdminUserDetail,
  getAdminUsers,
  suspendAdminUser,
  unsuspendAdminUser,
} from '../../features/admin/userApi'
import {
  suspendUserSchema,
  unsuspendUserSchema,
} from '../../features/admin/userSchemas'
import { Button } from '../../components/ui/Button'
import { DataTable } from '../../components/ui/DataTable'
import { EmptyState } from '../../components/ui/EmptyState'
import { FormField } from '../../components/ui/FormField'
import { Input } from '../../components/ui/Input'
import { Pagination } from '../../components/ui/Pagination'
import { Select } from '../../components/ui/Select'
import { StatusText } from '../../components/ui/StatusText'
import { formatDateTimeVi } from '../../lib/date'

const PAGE_SIZE = 10

const VALID_TYPES = new Set([ROLES.CUSTOMER, ROLES.PROVIDER, ROLES.ADMIN])
const VALID_STATUSES = new Set(['ACTIVE', 'PENDING_EMAIL', 'SUSPENDED'])

const ACCOUNT_STATUS_META = {
  ACTIVE: {
    label: 'Hoạt động',
    tone: 'success',
    icon: CheckCircle2,
  },
  PENDING_EMAIL: {
    label: 'Chờ xác thực email',
    tone: 'warning',
    icon: Mail,
  },
  SUSPENDED: {
    label: 'Bị khóa',
    tone: 'danger',
    icon: Ban,
  },
}

const formatDateTime = (isoString) => formatDateTimeVi(isoString)

export const AdminUsersPage = () => {
  const currentAccount = useAuthStore((state) => state.account)
  const [searchParams, setSearchParams] = useSearchParams()

  const activeKeyword = searchParams.get('keyword') || ''
  const rawType = searchParams.get('type') || ''
  const rawStatus = searchParams.get('status') || ''
  const activeType = VALID_TYPES.has(rawType) ? rawType : ''
  const activeStatus = VALID_STATUSES.has(rawStatus) ? rawStatus : ''
  const parsedPage = Number.parseInt(searchParams.get('page') || '0', 10)
  const currentPage =
    Number.isNaN(parsedPage) || parsedPage < 0 ? 0 : parsedPage

  const [keywordInput, setKeywordInput] = useState(activeKeyword)
  const [prevActiveKeyword, setPrevActiveKeyword] = useState(activeKeyword)
  if (activeKeyword !== prevActiveKeyword) {
    setPrevActiveKeyword(activeKeyword)
    setKeywordInput(activeKeyword)
  }
  const [reloadTick, setReloadTick] = useState(0)

  const [pageData, setPageData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 1,
  })
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  // Modal Chi tiết tài khoản
  const [detailTarget, setDetailTarget] = useState(null)
  const [detailData, setDetailData] = useState(null)
  const [isDetailLoading, setIsDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')

  // Modal Khóa & Mở khóa tài khoản
  const [suspendTarget, setSuspendTarget] = useState(null)
  const [unsuspendTarget, setUnsuspendTarget] = useState(null)

  const suspendForm = useForm({
    resolver: zodResolver(suspendUserSchema),
    mode: 'onTouched',
    defaultValues: { reason: '' },
  })

  const unsuspendForm = useForm({
    resolver: zodResolver(unsuspendUserSchema),
    mode: 'onTouched',
    defaultValues: { reason: '' },
  })

  const isSuspending = suspendForm.formState.isSubmitting
  const isUnsuspending = unsuspendForm.formState.isSubmitting

  useEffect(() => {
    let isMounted = true

    const fetchUsers = async () => {
      try {
        const res = await getAdminUsers({
          type: activeType || undefined,
          status: activeStatus || undefined,
          keyword: activeKeyword || undefined,
          page: currentPage,
          size: PAGE_SIZE,
        })
        if (!isMounted) return
        setPageData({
          items: Array.isArray(res?.items) ? res.items : [],
          page: res?.page ?? currentPage,
          size: res?.size ?? PAGE_SIZE,
          totalElements: res?.totalElements ?? 0,
          totalPages: Math.max(1, res?.totalPages ?? 1),
        })
        setErrorMessage('')
      } catch (error) {
        if (!isMounted) return
        const message =
          error?.response?.data?.message ||
          'Không thể tải danh sách người dùng.'
        setErrorMessage(message)
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    fetchUsers()

    return () => {
      isMounted = false
    }
  }, [activeType, activeStatus, activeKeyword, currentPage, reloadTick])

  // Xử lý đóng Modal trên cùng bằng phím Escape
  useEffect(() => {
    if (!detailTarget && !suspendTarget && !unsuspendTarget) return

    const handleKeyDown = (event) => {
      if (event.key !== 'Escape') return
      if (suspendTarget) {
        if (!isSuspending) setSuspendTarget(null)
        return
      }
      if (unsuspendTarget) {
        if (!isUnsuspending) setUnsuspendTarget(null)
        return
      }
      if (detailTarget) {
        setDetailTarget(null)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [
    detailTarget,
    suspendTarget,
    unsuspendTarget,
    isSuspending,
    isUnsuspending,
  ])

  const updateUrlFilters = (updates) => {
    const next = new URLSearchParams(searchParams)
    Object.entries(updates).forEach(([key, value]) => {
      if (
        value === '' ||
        value === null ||
        value === undefined ||
        (key === 'page' && Number(value) === 0)
      ) {
        next.delete(key)
      } else {
        next.set(key, String(value))
      }
    })
    setIsLoading(true)
    setErrorMessage('')
    setSearchParams(next)
  }

  const triggerReload = () => {
    setIsLoading(true)
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  const handleSearchSubmit = (event) => {
    event.preventDefault()
    updateUrlFilters({
      keyword: keywordInput.trim(),
      page: 0,
    })
  }

  const handleClearKeyword = () => {
    setKeywordInput('')
    if (activeKeyword) {
      updateUrlFilters({ keyword: '', page: 0 })
    }
  }

  const handleTypeChange = (event) => {
    updateUrlFilters({ type: event.target.value, page: 0 })
  }

  const handleStatusChange = (event) => {
    updateUrlFilters({ status: event.target.value, page: 0 })
  }

  const handleResetFilters = () => {
    setKeywordInput('')
    setIsLoading(true)
    setErrorMessage('')
    setSearchParams({})
  }

  const handlePageChange = (nextPage) => {
    updateUrlFilters({ page: nextPage })
  }

  const canSuspendUser = (user) =>
    Boolean(user) &&
    user.status === 'ACTIVE' &&
    user.accountType !== ROLES.ADMIN &&
    String(user.id) !== String(currentAccount?.id)

  const canUnsuspendUser = (user) =>
    Boolean(user) && user.status === 'SUSPENDED'

  const loadDetailById = async (userId) => {
    setIsDetailLoading(true)
    setDetailError('')
    try {
      const detail = await getAdminUserDetail(userId)
      setDetailData(detail)
    } catch (error) {
      const message =
        error?.response?.data?.message ||
        'Không thể tải chi tiết tài khoản.'
      setDetailError(message)
      toast.error(message)
    } finally {
      setIsDetailLoading(false)
    }
  }

  const handleOpenDetail = (user) => {
    setDetailTarget(user)
    setDetailData(null)
    setDetailError('')
    loadDetailById(user.id)
  }

  const handleOpenSuspendModal = (user) => {
    suspendForm.reset({ reason: '' })
    setSuspendTarget(user)
  }

  const handleOpenUnsuspendModal = (user) => {
    unsuspendForm.reset({ reason: '' })
    setUnsuspendTarget(user)
  }

  const handleConfirmSuspend = async (values) => {
    if (!suspendTarget) return
    try {
      const updated = await suspendAdminUser(suspendTarget.id, values)
      toast.success('Đã khóa tài khoản thành công.')
      setSuspendTarget(null)
      if (detailTarget && String(detailTarget.id) === String(updated.id)) {
        setDetailData(updated)
      }
      triggerReload()
    } catch (error) {
      const errorData = error?.response?.data
      const fieldErrors = errorData?.fieldErrors
      if (fieldErrors?.reason) {
        suspendForm.setError('reason', {
          type: 'server',
          message: String(fieldErrors.reason),
        })
      }
      toast.error(
        errorData?.message ||
          fieldErrors?.reason ||
          'Không thể khóa tài khoản lúc này.'
      )
    }
  }

  const handleConfirmUnsuspend = async (values) => {
    if (!unsuspendTarget) return
    try {
      const updated = await unsuspendAdminUser(unsuspendTarget.id, values)
      toast.success('Đã mở khóa tài khoản thành công.')
      setUnsuspendTarget(null)
      if (detailTarget && String(detailTarget.id) === String(updated.id)) {
        setDetailData(updated)
      }
      triggerReload()
    } catch (error) {
      const errorData = error?.response?.data
      const fieldErrors = errorData?.fieldErrors
      if (fieldErrors?.reason) {
        unsuspendForm.setError('reason', {
          type: 'server',
          message: String(fieldErrors.reason),
        })
      }
      toast.error(
        errorData?.message ||
          fieldErrors?.reason ||
          'Không thể mở khóa tài khoản lúc này.'
      )
    }
  }

  const hasActiveFilters = Boolean(activeKeyword || activeType || activeStatus)

  const columns = [
    {
      key: 'user',
      title: 'Người dùng',
      headerClassName: 'whitespace-nowrap',
      render: (row) => (
        <div className="min-w-0 max-w-[260px]">
          <p className="font-semibold text-ink truncate">
            {row.displayName || '—'}
          </p>
          <p className="text-xs text-neutral-500 truncate">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'accountType',
      title: 'Vai trò',
      headerClassName: 'whitespace-nowrap',
      className: 'whitespace-nowrap',
      render: (row) => (
        <span className="text-xs font-medium text-neutral-700 whitespace-nowrap">
          {ROLE_LABELS[row.accountType] || 'Không xác định'}
        </span>
      ),
    },
    {
      key: 'status',
      title: 'Trạng thái',
      headerClassName: 'whitespace-nowrap',
      className: 'whitespace-nowrap',
      render: (row) => {
        const meta = ACCOUNT_STATUS_META[row.status] || {
          label: 'Chưa xác định',
          tone: 'neutral',
          icon: Clock,
        }
        return (
          <StatusText
            icon={meta.icon}
            label={meta.label}
            tone={meta.tone}
          />
        )
      },
    },
    {
      key: 'createdAt',
      title: 'Ngày tạo',
      headerClassName: 'whitespace-nowrap',
      className: 'tabular-nums whitespace-nowrap text-xs text-neutral-600',
      render: (row) => formatDateTime(row.createdAt),
    },
    {
      key: 'actions',
      title: 'Thao tác',
      align: 'right',
      headerClassName: 'whitespace-nowrap',
      className: 'whitespace-nowrap',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => handleOpenDetail(row)}
            className="whitespace-nowrap"
          >
            Chi tiết
          </Button>
          {canSuspendUser(row) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleOpenSuspendModal(row)}
              className="whitespace-nowrap text-neutral-700 hover:bg-red-50 hover:text-red-600"
            >
              Khóa
            </Button>
          )}
          {canUnsuspendUser(row) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleOpenUnsuspendModal(row)}
              className="whitespace-nowrap text-neutral-700 hover:bg-neutral-100 hover:text-ink"
            >
              Mở khóa
            </Button>
          )}
        </div>
      ),
    },
  ]

  const detailStatusMeta = detailData
    ? ACCOUNT_STATUS_META[detailData.status] || {
        label: 'Chưa xác định',
        tone: 'neutral',
        icon: Clock,
      }
    : null

  return (
    <>
      <div className="max-w-7xl mx-auto space-y-6 font-sans">
        <div className="nestify-section-enter">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-ink">
            Quản lý người dùng
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Tra cứu tài khoản khách hàng, nhà cung cấp và quản trị trạng thái hoạt động.
          </p>
        </div>

        {/* Thanh tìm kiếm & lọc */}
        <div className="nestify-card nestify-section-enter p-5">
          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            <form
              onSubmit={handleSearchSubmit}
              className="flex-1 flex items-center gap-2 min-w-0"
            >
              <div className="flex-1 min-w-0">
                <Input
                  aria-label="Tìm theo email hoặc tên hiển thị"
                  placeholder="Tìm theo email hoặc tên hiển thị..."
                  value={keywordInput}
                  onChange={(e) => setKeywordInput(e.target.value)}
                  leftIcon={<Search className="w-4 h-4 text-primary-500/75" aria-hidden="true" />}
                  rightIcon={
                    keywordInput ? (
                      <button
                        type="button"
                        onClick={handleClearKeyword}
                        aria-label="Xóa từ khóa tìm kiếm"
                        className="p-0.5 text-neutral-400 hover:text-ink rounded cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    ) : null
                  }
                />
              </div>
              <Button type="submit" variant="primary" size="md">
                Tìm
              </Button>
            </form>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
              <div className="w-full sm:w-44">
                <Select
                  aria-label="Lọc theo vai trò"
                  value={activeType}
                  onChange={handleTypeChange}
                >
                  <option value="">Tất cả vai trò</option>
                  <option value={ROLES.CUSTOMER}>
                    {ROLE_LABELS[ROLES.CUSTOMER]}
                  </option>
                  <option value={ROLES.PROVIDER}>
                    {ROLE_LABELS[ROLES.PROVIDER]}
                  </option>
                  <option value={ROLES.ADMIN}>
                    {ROLE_LABELS[ROLES.ADMIN]}
                  </option>
                </Select>
              </div>

              <div className="w-full sm:w-48">
                <Select
                  aria-label="Lọc theo trạng thái"
                  value={activeStatus}
                  onChange={handleStatusChange}
                >
                  <option value="">Tất cả trạng thái</option>
                  <option value="ACTIVE">Hoạt động</option>
                  <option value="PENDING_EMAIL">Chờ xác thực email</option>
                  <option value="SUSPENDED">Bị khóa</option>
                </Select>
              </div>

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  onClick={handleResetFilters}
                >
                  Đặt lại
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Bảng danh sách người dùng (Desktop) */}
        <div className="hidden md:block">
          <DataTable
            columns={columns}
            data={pageData.items}
            rowKey="id"
            isLoading={isLoading}
            error={errorMessage}
            onRetry={triggerReload}
            emptyTitle={
              hasActiveFilters
                ? 'Không tìm thấy người dùng phù hợp'
                : 'Chưa có người dùng nào'
            }
            emptyAction={
              hasActiveFilters ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleResetFilters}
                >
                  Xóa bộ lọc
                </Button>
              ) : null
            }
            pagination={pageData}
            onPageChange={handlePageChange}
          />
        </div>

        {/* Danh sách người dùng dạng thẻ (Mobile) */}
        <div className="md:hidden space-y-3">
          {isLoading ? (
            <div className="bg-white border border-neutral-200 rounded-lg py-16 px-4 flex flex-col items-center justify-center">
              <Loader2 className="w-7 h-7 text-primary-500 animate-spin mb-2.5" />
              <p className="text-sm text-neutral-500 font-medium">
                Đang tải dữ liệu...
              </p>
            </div>
          ) : errorMessage ? (
            <div className="bg-white border border-neutral-200 rounded-lg py-10 px-4 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
              <p className="text-sm text-neutral-600">{errorMessage}</p>
              <Button variant="secondary" size="sm" onClick={triggerReload}>
                Thử lại
              </Button>
            </div>
          ) : !pageData.items || pageData.items.length === 0 ? (
            <div className="bg-white border border-neutral-200 rounded-lg">
              <EmptyState
                title={
                  hasActiveFilters
                    ? 'Không tìm thấy người dùng phù hợp'
                    : 'Chưa có người dùng nào'
                }
                action={
                  hasActiveFilters ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleResetFilters}
                    >
                      Xóa bộ lọc
                    </Button>
                  ) : null
                }
              />
            </div>
          ) : (
            <>
              {pageData.items.map((row) => {
                const meta = ACCOUNT_STATUS_META[row.status] || {
                  label: 'Chưa xác định',
                  tone: 'neutral',
                  icon: Clock,
                }
                return (
                  <article
                    key={row.id}
                    className="bg-white border border-neutral-200 rounded-lg p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-ink text-sm truncate">
                          {row.displayName || '—'}
                        </p>
                        <p className="text-xs text-neutral-500 truncate mt-0.5">
                          {row.email}
                        </p>
                      </div>
                      <StatusText
                        icon={meta.icon}
                        label={meta.label}
                        tone={meta.tone}
                        className="shrink-0"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 border-t border-neutral-100 pt-2.5">
                      <span>{ROLE_LABELS[row.accountType] || 'Không xác định'}</span>
                      <span className="tabular-nums">
                        {formatDateTime(row.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 flex-wrap">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenDetail(row)}
                        className="whitespace-nowrap"
                      >
                        Chi tiết
                      </Button>
                      {canSuspendUser(row) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleOpenSuspendModal(row)}
                          className="whitespace-nowrap text-neutral-700 hover:bg-red-50 hover:text-red-600"
                        >
                          Khóa
                        </Button>
                      )}
                      {canUnsuspendUser(row) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleOpenUnsuspendModal(row)}
                          className="whitespace-nowrap text-neutral-700 hover:bg-neutral-100 hover:text-ink"
                        >
                          Mở khóa
                        </Button>
                      )}
                    </div>
                  </article>
                )
              })}

              <div className="bg-white border border-neutral-200 rounded-lg px-4 pb-4 overflow-hidden">
                <Pagination
                  page={pageData.page ?? 0}
                  size={pageData.size ?? PAGE_SIZE}
                  totalElements={pageData.totalElements ?? pageData.items.length}
                  totalPages={pageData.totalPages ?? 1}
                  onPageChange={handlePageChange}
                />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Modal Chi tiết tài khoản (đặt ngoài space-y-*) */}
      {detailTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 font-sans overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-detail-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setDetailTarget(null)
            }
          }}
        >
          <div className="bg-white rounded-lg border border-neutral-200 shadow-xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden overscroll-contain">
            <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-100 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <h2
                  id="user-detail-modal-title"
                  className="font-display text-lg font-bold text-ink truncate"
                >
                  Chi tiết tài khoản
                </h2>
                {detailStatusMeta && (
                  <StatusText
                    icon={detailStatusMeta.icon}
                    label={detailStatusMeta.label}
                    tone={detailStatusMeta.tone}
                    className="shrink-0"
                  />
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                aria-label="Đóng hộp thoại"
                className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 hover:text-ink transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto overscroll-contain flex-1 space-y-5">
              {isDetailLoading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-sm text-neutral-500">
                  <Loader2
                    className="w-5 h-5 animate-spin text-primary-500"
                    aria-hidden="true"
                  />
                  <span>Đang tải thông tin tài khoản...</span>
                </div>
              ) : detailError ? (
                <div className="py-8 text-center space-y-3">
                  <p className="text-sm text-neutral-600">{detailError}</p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => loadDetailById(detailTarget.id)}
                  >
                    Thử tải lại
                  </Button>
                </div>
              ) : detailData ? (
                <>
                  <dl className="divide-y divide-neutral-100 text-sm">
                    <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                      <dt className="text-neutral-500">Họ tên hiển thị</dt>
                      <dd className="font-medium text-ink sm:text-right">
                        {detailData.displayName || '—'}
                      </dd>
                    </div>
                    <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                      <dt className="text-neutral-500">Email</dt>
                      <dd className="font-medium text-ink break-all sm:text-right">
                        {detailData.email}
                      </dd>
                    </div>
                    <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                      <dt className="text-neutral-500">Số điện thoại</dt>
                      <dd className="font-medium text-ink tabular-nums sm:text-right">
                        {detailData.phone || '—'}
                      </dd>
                    </div>
                    <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                      <dt className="text-neutral-500">Vai trò</dt>
                      <dd className="font-medium text-ink sm:text-right">
                        {ROLE_LABELS[detailData.accountType] || 'Không xác định'}
                      </dd>
                    </div>
                    <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                      <dt className="text-neutral-500">Trạng thái</dt>
                      <dd>
                        {detailStatusMeta && (
                          <StatusText
                            icon={detailStatusMeta.icon}
                            label={detailStatusMeta.label}
                            tone={detailStatusMeta.tone}
                          />
                        )}
                      </dd>
                    </div>
                    <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                      <dt className="text-neutral-500">Xác thực email</dt>
                      <dd className="text-ink tabular-nums sm:text-right">
                        {detailData.emailVerifiedAt
                          ? formatDateTime(detailData.emailVerifiedAt)
                          : 'Chưa xác thực'}
                      </dd>
                    </div>
                    {detailData.accountType === ROLES.PROVIDER && (
                      <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                        <dt className="text-neutral-500">Đổi mật khẩu lần đầu</dt>
                        <dd className="text-ink sm:text-right">
                          {detailData.mustChangePassword
                            ? 'Chưa đổi mật khẩu tạm'
                            : 'Đã hoàn tất'}
                        </dd>
                      </div>
                    )}
                    <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                      <dt className="text-neutral-500">Đăng nhập gần nhất</dt>
                      <dd className="text-ink tabular-nums sm:text-right">
                        {detailData.lastLoginAt
                          ? formatDateTime(detailData.lastLoginAt)
                          : 'Chưa đăng nhập'}
                      </dd>
                    </div>
                    <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                      <dt className="text-neutral-500">Ngày tạo</dt>
                      <dd className="text-ink tabular-nums sm:text-right">
                        {formatDateTime(detailData.createdAt)}
                      </dd>
                    </div>
                    <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                      <dt className="text-neutral-500">Cập nhật lần cuối</dt>
                      <dd className="text-ink tabular-nums sm:text-right">
                        {formatDateTime(detailData.updatedAt)}
                      </dd>
                    </div>
                  </dl>

                  {detailData.status === 'SUSPENDED' && (
                    <div className="border-t border-neutral-100 pt-4 space-y-2 text-sm">
                      <h3 className="font-semibold text-red-600">
                        Thông tin khóa tài khoản
                      </h3>
                      <dl className="space-y-1.5">
                        <div className="flex flex-col sm:flex-row sm:justify-between gap-1">
                          <dt className="text-neutral-500">Thời điểm khóa</dt>
                          <dd className="text-ink tabular-nums">
                            {formatDateTime(detailData.suspendedAt)}
                          </dd>
                        </div>
                        <div className="space-y-1">
                          <dt className="text-neutral-500">Lý do khóa</dt>
                          <dd className="text-ink whitespace-pre-line leading-relaxed">
                            {detailData.suspensionReason || '—'}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  )}
                </>
              ) : null}
            </div>

            {detailData && !isDetailLoading && (
              <div className="px-6 py-4 border-t border-neutral-100 flex flex-wrap items-center justify-end gap-3 shrink-0">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setDetailTarget(null)}
                >
                  Đóng
                </Button>
                {canSuspendUser(detailData) && (
                  <Button
                    type="button"
                    variant="danger"
                    onClick={() => handleOpenSuspendModal(detailData)}
                  >
                    Khóa tài khoản
                  </Button>
                )}
                {canUnsuspendUser(detailData) && (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => handleOpenUnsuspendModal(detailData)}
                  >
                    Mở khóa tài khoản
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Khóa tài khoản */}
      {suspendTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 font-sans overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="suspend-user-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget && !isSuspending) {
              setSuspendTarget(null)
            }
          }}
        >
          <div className="bg-white rounded-lg border border-neutral-200 shadow-xl w-full max-w-md overflow-hidden overscroll-contain">
            <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-100">
              <h2
                id="suspend-user-modal-title"
                className="font-display text-base font-bold text-ink"
              >
                Khóa tài khoản
              </h2>
              <button
                type="button"
                disabled={isSuspending}
                onClick={() => setSuspendTarget(null)}
                aria-label="Đóng hộp thoại"
                className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 hover:text-ink transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={suspendForm.handleSubmit(handleConfirmSuspend)}
              className="p-6 space-y-4"
              noValidate
            >
              <div className="space-y-1.5 text-sm text-neutral-600">
                <p>
                  Khóa tài khoản{' '}
                  <strong className="text-ink">
                    {suspendTarget.displayName || suspendTarget.email}
                  </strong>{' '}
                  ({suspendTarget.email}).
                </p>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  Tài khoản bị khóa sẽ bị thu hồi toàn bộ phiên làm mới và không thể đăng nhập lại cho tới khi được mở khóa.
                </p>
              </div>

              <FormField
                label="Lý do khóa tài khoản"
                htmlFor="suspendReason"
                required
                error={suspendForm.formState.errors.reason?.message}
              >
                <textarea
                  {...suspendForm.register('reason')}
                  id="suspendReason"
                  rows={3}
                  disabled={isSuspending}
                  placeholder="Nhập lý do khóa tài khoản..."
                  className={`w-full rounded-md border px-3.5 py-2.5 text-sm font-sans text-ink bg-white outline-none transition-colors placeholder:text-neutral-400 disabled:bg-neutral-50 disabled:text-neutral-400 ${
                    suspendForm.formState.errors.reason
                      ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
                      : 'border-neutral-200 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20'
                  }`}
                />
              </FormField>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-100">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isSuspending}
                  onClick={() => setSuspendTarget(null)}
                >
                  Hủy
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  isLoading={isSuspending}
                >
                  Xác nhận khóa
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Mở khóa tài khoản */}
      {unsuspendTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 font-sans overscroll-contain"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unsuspend-user-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget && !isUnsuspending) {
              setUnsuspendTarget(null)
            }
          }}
        >
          <div className="bg-white rounded-lg border border-neutral-200 shadow-xl w-full max-w-md overflow-hidden overscroll-contain">
            <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-100">
              <h2
                id="unsuspend-user-modal-title"
                className="font-display text-base font-bold text-ink"
              >
                Mở khóa tài khoản
              </h2>
              <button
                type="button"
                disabled={isUnsuspending}
                onClick={() => setUnsuspendTarget(null)}
                aria-label="Đóng hộp thoại"
                className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 hover:text-ink transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={unsuspendForm.handleSubmit(handleConfirmUnsuspend)}
              className="p-6 space-y-4"
              noValidate
            >
              <p className="text-sm text-neutral-600">
                Mở khóa tài khoản{' '}
                <strong className="text-ink">
                  {unsuspendTarget.displayName || unsuspendTarget.email}
                </strong>{' '}
                ({unsuspendTarget.email}).
              </p>

              <FormField
                label="Ghi chú / lý do mở khóa (tùy chọn)"
                htmlFor="unsuspendReason"
                error={unsuspendForm.formState.errors.reason?.message}
              >
                <textarea
                  {...unsuspendForm.register('reason')}
                  id="unsuspendReason"
                  rows={3}
                  disabled={isUnsuspending}
                  placeholder="Nhập ghi chú mở khóa (nếu có)..."
                  className={`w-full rounded-md border px-3.5 py-2.5 text-sm font-sans text-ink bg-white outline-none transition-colors placeholder:text-neutral-400 disabled:bg-neutral-50 disabled:text-neutral-400 ${
                    unsuspendForm.formState.errors.reason
                      ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
                      : 'border-neutral-200 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20'
                  }`}
                />
              </FormField>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-100">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isUnsuspending}
                  onClick={() => setUnsuspendTarget(null)}
                >
                  Hủy
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={isUnsuspending}
                >
                  Xác nhận mở khóa
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}

export default AdminUsersPage
