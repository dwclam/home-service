import { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Receipt,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Wallet,
  X,
} from 'lucide-react'

import {
  REFUND_REASON_LABELS,
  getCustomerBookingPayments,
  getCustomerPayments,
  getCustomerPaymentSummary,
} from '../../features/payment/customerPaymentApi'
import { BookingPaymentsPanel } from '../../features/payment/components/BookingPaymentsPanel'
import {
  BOOKING_STATUS_CONFIG,
  PAYMENT_DISPLAY_STATUS_CONFIG,
  PAYMENT_KIND_LABELS,
  PAYMENT_STATUS_CONFIG,
  REFUND_STATUS_CONFIG,
  getPaymentDisplayStatus,
} from '../../constants/status'
import { formatDateTimeVi, parseLocalDateKey } from '../../lib/date'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { DateInputVi } from '../../components/ui/DateInputVi'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import { StaggerItem } from '../../components/motion/MotionPrimitives'

const PAGE_SIZE = 20
const POSITIVE_INT_RE = /^[1-9]\d*$/

const KIND_FILTER_OPTIONS = [
  { value: '', label: 'Tất cả loại thanh toán' },
  { value: 'DEPOSIT', label: PAYMENT_KIND_LABELS.DEPOSIT },
  { value: 'BALANCE', label: PAYMENT_KIND_LABELS.BALANCE },
]

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'CREATED', label: PAYMENT_STATUS_CONFIG.CREATED.label },
  { value: 'PENDING', label: PAYMENT_STATUS_CONFIG.PENDING.label },
  { value: 'UNKNOWN', label: PAYMENT_STATUS_CONFIG.UNKNOWN.label },
  { value: 'SUCCEEDED', label: PAYMENT_STATUS_CONFIG.SUCCEEDED.label },
  { value: 'FAILED', label: PAYMENT_STATUS_CONFIG.FAILED.label },
  { value: 'EXPIRED', label: PAYMENT_STATUS_CONFIG.EXPIRED.label },
]

const isAbortError = (error) =>
  error?.code === 'ERR_CANCELED' ||
  error?.name === 'CanceledError' ||
  error?.name === 'AbortError'

const formatVndExact = (amount) => {
  if (amount === null || amount === undefined) return 'Chưa xác định'
  const num = Number(amount)
  if (Number.isNaN(num)) return 'Chưa xác định'
  return `${new Intl.NumberFormat('vi-VN').format(num)} đ`
}

const toCreatedFromIso = (dateStr) => {
  const dateObj = parseLocalDateKey(dateStr)
  if (!dateObj) return undefined
  return new Date(
    dateObj.getFullYear(),
    dateObj.getMonth(),
    dateObj.getDate(),
    0,
    0,
    0,
    0
  ).toISOString()
}

const toCreatedToExclusiveIso = (dateStr) => {
  const dateObj = parseLocalDateKey(dateStr)
  if (!dateObj) return undefined
  return new Date(
    dateObj.getFullYear(),
    dateObj.getMonth(),
    dateObj.getDate() + 1,
    0,
    0,
    0,
    0
  ).toISOString()
}

const parsePageParam = (rawPage) => {
  const parsed = parseInt(rawPage, 10)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
}

const renderRemainingRefund = (amount) => {
  if (amount === null || amount === undefined) {
    return <span className="text-neutral-600 font-medium">Chưa xác định</span>
  }
  const num = Number(amount)
  if (Number.isNaN(num)) {
    return <span className="text-neutral-600 font-medium">Chưa xác định</span>
  }
  if (num < 0) {
    return (
      <span className="text-red-600 font-semibold tabular-nums">
        {formatVndExact(num)} · Hoàn vượt nghĩa vụ
      </span>
    )
  }
  return (
    <span className="text-ink font-semibold tabular-nums">
      {formatVndExact(num)}
    </span>
  )
}

export const CustomerPaymentHistoryPage = () => {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const bookingIdParam = searchParams.get('bookingId') || ''
  const keywordParam = searchParams.get('keyword') || ''
  const kindParam = searchParams.get('kind') || ''
  const statusParam = searchParams.get('status') || ''
  const fromDateParam = searchParams.get('fromDate') || ''
  const toDateParam = searchParams.get('toDate') || ''
  const pageParam = parsePageParam(searchParams.get('page'))

  // Đồng bộ ô tìm kiếm (mã đơn BK-..., dịch vụ, mã giao dịch) khi URL đổi qua Back/Forward
  const [searchInput, setSearchInput] = useState(keywordParam)
  const [prevKeywordParam, setPrevKeywordParam] = useState(keywordParam)

  if (keywordParam !== prevKeywordParam) {
    setPrevKeywordParam(keywordParam)
    setSearchInput(keywordParam)
  }

  const trimmedUrlBookingId = bookingIdParam.trim()
  const isUrlBookingIdInvalid =
    Boolean(trimmedUrlBookingId) && !POSITIVE_INT_RE.test(trimmedUrlBookingId)
  const validBookingId =
    trimmedUrlBookingId && !isUrlBookingIdInvalid
      ? Number(trimmedUrlBookingId)
      : null

  const isDateRangeInvalid = Boolean(
    fromDateParam && toDateParam && fromDateParam > toDateParam
  )

  const [listReloadTick, setListReloadTick] = useState(0)
  const [bookingReloadTick, setBookingReloadTick] = useState(0)
  const [summaryData, setSummaryData] = useState(null)
  const hasSecondaryFilterParams = Boolean(
    kindParam || statusParam || fromDateParam || toDateParam
  )
  const [showSecondaryFilters, setShowSecondaryFilters] = useState(
    () => hasSecondaryFilterParams
  )

  const [pageData, setPageData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  })
  const [loadedListKey, setLoadedListKey] = useState('')
  const [listError, setListError] = useState('')

  const [bookingHistory, setBookingHistory] = useState(null)
  const [loadedBookingKey, setLoadedBookingKey] = useState('')
  const [bookingError, setBookingError] = useState('')

  const listQueryKey = `${validBookingId ?? ''}|${keywordParam}|${kindParam}|${statusParam}|${fromDateParam}|${toDateParam}|${pageParam}|${listReloadTick}`
  const bookingQueryKey = validBookingId
    ? `${validBookingId}|${bookingReloadTick}`
    : ''

  const isListLoading =
    !isUrlBookingIdInvalid &&
    !isDateRangeInvalid &&
    loadedListKey !== listQueryKey

  const isBookingLoading =
    Boolean(validBookingId) && loadedBookingKey !== bookingQueryKey

  const updateFilters = (updates) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      Object.entries(updates).forEach(([key, value]) => {
        if (value === '' || value === null || value === undefined) {
          next.delete(key)
        } else {
          next.set(key, String(value))
        }
      })
      return next
    })
  }

  // Fetch thống kê tổng quan thanh toán (3 KPI card) chỉ đọc
  useEffect(() => {
    const controller = new AbortController()
    let isActive = true

    getCustomerPaymentSummary(controller.signal)
      .then((res) => {
        if (isActive) {
          setSummaryData(res)
        }
      })
      .catch((error) => {
        if (!isActive || isAbortError(error)) return
        setSummaryData(null)
      })

    return () => {
      isActive = false
      controller.abort()
    }
  }, [listReloadTick])

  // Fetch danh sách lịch sử thanh toán phân trang (GET /v1/customer/payments) có AbortController
  useEffect(() => {
    if (isUrlBookingIdInvalid || isDateRangeInvalid) return undefined

    const controller = new AbortController()
    let isActive = true

    getCustomerPayments(
      {
        bookingId: validBookingId ?? undefined,
        keyword: keywordParam.trim() || undefined,
        kind: kindParam || undefined,
        status: statusParam || undefined,
        createdFrom: toCreatedFromIso(fromDateParam),
        createdTo: toCreatedToExclusiveIso(toDateParam),
        page: pageParam,
        size: PAGE_SIZE,
      },
      controller.signal
    )
      .then((res) => {
        if (!isActive) return
        setPageData(res)
        setListError('')
        setLoadedListKey(listQueryKey)
      })
      .catch((error) => {
        if (!isActive || isAbortError(error)) return
        setListError(
          error?.response?.data?.message ||
            'Không thể tải lịch sử thanh toán lúc này.'
        )
        setLoadedListKey(listQueryKey)
      })

    return () => {
      isActive = false
      controller.abort()
    }
  }, [
    validBookingId,
    keywordParam,
    isUrlBookingIdInvalid,
    isDateRangeInvalid,
    kindParam,
    statusParam,
    fromDateParam,
    toDateParam,
    pageParam,
    listQueryKey,
  ])

  // Fetch tổng hợp theo đơn khi đang lọc theo 1 bookingId nguyên dương hợp lệ
  useEffect(() => {
    if (!validBookingId) return undefined

    const controller = new AbortController()
    let isActive = true

    getCustomerBookingPayments(validBookingId, controller.signal)
      .then((detail) => {
        if (!isActive) return
        setBookingHistory(detail)
        setBookingError('')
        setLoadedBookingKey(bookingQueryKey)
      })
      .catch((error) => {
        if (!isActive || isAbortError(error)) return
        setBookingHistory(null)
        setBookingError(
          error?.response?.data?.message ||
            'Không thể tải tổng hợp thanh toán của đơn đặt lịch này.'
        )
        setLoadedBookingKey(bookingQueryKey)
      })

    return () => {
      isActive = false
      controller.abort()
    }
  }, [validBookingId, bookingQueryKey])

  const handleSearchSubmit = (event) => {
    event.preventDefault()
    const trimmed = searchInput.trim()
    updateFilters({
      keyword: trimmed,
      bookingId: '',
      page: 0,
    })
  }

  const handleFromDateChange = (nextFromDate) => {
    if (nextFromDate && toDateParam && nextFromDate > toDateParam) {
      toast.error('Ngày bắt đầu không được sau ngày kết thúc.')
      return
    }
    updateFilters({ fromDate: nextFromDate, page: 0 })
  }

  const handleToDateChange = (nextToDate) => {
    if (fromDateParam && nextToDate && fromDateParam > nextToDate) {
      toast.error('Ngày bắt đầu không được sau ngày kết thúc.')
      return
    }
    updateFilters({ toDate: nextToDate, page: 0 })
  }

  const handleResetFilters = () => {
    setSearchInput('')
    setShowSecondaryFilters(false)
    setSearchParams({})
  }

  // Làm mới CHỈ gọi lại API GET, tuyệt đối không gọi POST /sync
  const handleRefreshAll = () => {
    setListReloadTick((prev) => prev + 1)
    if (validBookingId) {
      setBookingReloadTick((prev) => prev + 1)
    }
  }

  const handleRefreshBookingPanel = () => {
    if (!validBookingId) return
    setBookingReloadTick((prev) => prev + 1)
  }

  const handleFilterByBooking = (targetBookingId) => {
    updateFilters({ bookingId: String(targetBookingId), keyword: '', page: 0 })
  }

  const hasActiveFilters = Boolean(
    bookingIdParam ||
      keywordParam ||
      kindParam ||
      statusParam ||
      fromDateParam ||
      toDateParam
  )
  const activeSecondaryCount = [
    kindParam,
    statusParam,
    fromDateParam,
    toDateParam,
  ].filter(Boolean).length
  const isFiltersPanelOpen = showSecondaryFilters || hasSecondaryFilterParams
  const displayedBookingIdError = isUrlBookingIdInvalid
    ? 'Mã số đơn phải là số nguyên dương.'
    : ''

  const pendingAttentionCount =
    (summaryData?.pendingPaymentCount ?? 0) +
    (summaryData?.pendingRefundCount ?? 0)

  const items = pageData.items || []

  return (
    <div className="flex-1 py-10 font-sans">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Header */}
        <div className="nestify-section-enter flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-ink">
              Lịch sử thanh toán
            </h1>
            <p className="mt-1 text-sm text-neutral-600">
              Tra cứu toàn bộ biên lai đặt cọc 30%, thanh toán 70% và yêu cầu hoàn tiền.
            </p>
          </div>

          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}
              onClick={handleResetFilters}
            >
              Đặt lại bộ lọc
            </Button>
          )}
        </div>

        {/* 3 KPI Summary Cards (Stripe Customer Portal / Shopee Billing pattern) */}
        <div className="nestify-section-enter grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="nestify-card p-5 flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-medium text-neutral-500">
                Tổng đã thanh toán
              </p>
              <p className="font-display text-2xl font-bold text-ink tabular-nums">
                {summaryData ? formatVndExact(summaryData.totalPaidVnd) : '—'}
              </p>
              <p className="text-[11px] text-neutral-500">
                Gồm đặt cọc 30% &amp; thanh toán 70% thành công
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600 border border-primary-100">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>

          <div className="nestify-card p-5 flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-medium text-neutral-500">
                Tổng đã được hoàn
              </p>
              <p className="font-display text-2xl font-bold text-emerald-700 tabular-nums">
                {summaryData ? formatVndExact(summaryData.totalRefundedVnd) : '—'}
              </p>
              <p className="text-[11px] text-neutral-500">
                Các khoản hoàn tiền đã chuyển khoản thành công
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if ((summaryData?.pendingPaymentCount ?? 0) > 0) {
                updateFilters({
                  status: statusParam === 'PENDING' ? '' : 'PENDING',
                  bookingId: '',
                  page: 0,
                })
                setShowSecondaryFilters(true)
              }
            }}
            disabled={!summaryData || summaryData.pendingPaymentCount === 0}
            className={`nestify-card p-5 flex items-start justify-between gap-3 text-left transition-colors ${
              pendingAttentionCount > 0
                ? 'border-amber-200 bg-amber-50/40 hover:border-amber-300 cursor-pointer'
                : 'cursor-default'
            }`}
          >
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-medium text-neutral-500">
                Đang chờ xác nhận / Cần chú ý
              </p>
              <p
                className={`font-display text-2xl font-bold tabular-nums ${
                  pendingAttentionCount > 0 ? 'text-amber-700' : 'text-ink'
                }`}
              >
                {summaryData ? `${pendingAttentionCount} mục` : '—'}
              </p>
              <p className="text-[11px] text-neutral-500">
                {!summaryData
                  ? 'Đang tổng hợp dữ liệu...'
                  : pendingAttentionCount === 0
                    ? 'Tất cả giao dịch đều đã rõ ràng'
                    : [
                        summaryData.pendingPaymentCount > 0
                          ? `${summaryData.pendingPaymentCount} giao dịch chờ xác minh`
                          : null,
                        summaryData.pendingRefundCount > 0
                          ? `${summaryData.pendingRefundCount} yêu cầu hoàn tiền đang xử lý`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
              </p>
            </div>
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                pendingAttentionCount > 0
                  ? 'bg-amber-100/80 text-amber-700 border-amber-200'
                  : 'bg-neutral-50 text-neutral-500 border-neutral-200'
              }`}
            >
              <Clock className="h-5 w-5" aria-hidden="true" />
            </div>
          </button>
        </div>

        {/* Bộ lọc đồng bộ URL */}
        <div className="nestify-card nestify-section-enter p-5 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-end gap-3">
            {/* Tìm theo mã đơn BK-..., tên dịch vụ hoặc mã giao dịch */}
            <form
              onSubmit={handleSearchSubmit}
              className="flex-1 min-w-0 space-y-1"
            >
              <label
                htmlFor="filter-payment-search"
                className="block text-xs font-semibold text-neutral-600"
              >
                Tìm kiếm giao dịch
              </label>
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <Input
                    id="filter-payment-search"
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Nhập mã đơn (VD: BK-2026...), tên dịch vụ hoặc mã giao dịch..."
                    leftIcon={<Search className="w-4 h-4 text-primary-500/75" aria-hidden="true" />}
                    rightIcon={
                      searchInput ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchInput('')
                            if (keywordParam) {
                              updateFilters({ keyword: '', page: 0 })
                            }
                          }}
                          aria-label="Xóa từ khóa tìm kiếm"
                          className="text-neutral-400 hover:text-ink cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      ) : null
                    }
                  />
                </div>
                <Button type="submit" variant="secondary" size="md">
                  Tìm kiếm
                </Button>
              </div>
            </form>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant={isFiltersPanelOpen ? 'primary' : 'secondary'}
                size="md"
                aria-expanded={isFiltersPanelOpen}
                aria-controls="payment-secondary-filters"
                leftIcon={
                  <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                }
                onClick={() => setShowSecondaryFilters((prev) => !prev)}
              >
                {activeSecondaryCount > 0
                  ? `Bộ lọc (${activeSecondaryCount})`
                  : 'Bộ lọc'}
              </Button>
            </div>
          </div>

          {validBookingId && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-200 bg-[#f4f8ff] px-3 py-1 font-medium text-primary-800">
                <span>
                  Đang xem riêng đơn{' '}
                  <strong className="font-mono">
                    {bookingHistory?.bookingCode || `#${validBookingId}`}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => updateFilters({ bookingId: '', page: 0 })}
                  aria-label="Bỏ lọc theo đơn"
                  className="ml-0.5 text-primary-600 hover:text-primary-900 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            </div>
          )}

          {displayedBookingIdError && (
            <p className="text-xs text-red-600">{displayedBookingIdError}</p>
          )}

          {isFiltersPanelOpen && (
            <div
              id="payment-secondary-filters"
              className="nestify-panel-switch grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-[#edf3fc]"
            >
              {/* Loại thanh toán */}
              <div className="space-y-1">
                <label
                  htmlFor="filter-payment-kind"
                  className="block text-xs font-medium text-neutral-600"
                >
                  Loại thanh toán
                </label>
                <Select
                  id="filter-payment-kind"
                  value={kindParam}
                  onChange={(e) =>
                    updateFilters({ kind: e.target.value, page: 0 })
                  }
                >
                  {KIND_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              {/* Trạng thái giao dịch */}
              <div className="space-y-1">
                <label
                  htmlFor="filter-payment-status"
                  className="block text-xs font-medium text-neutral-600"
                >
                  Trạng thái giao dịch
                </label>
                <Select
                  id="filter-payment-status"
                  value={statusParam}
                  onChange={(e) =>
                    updateFilters({ status: e.target.value, page: 0 })
                  }
                >
                  {STATUS_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              {/* Từ ngày */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="filter-from-date"
                    className="block text-xs font-medium text-neutral-600"
                  >
                    Từ ngày
                  </label>
                  {fromDateParam && (
                    <button
                      type="button"
                      onClick={() => updateFilters({ fromDate: '', page: 0 })}
                      className="text-xs text-neutral-500 hover:text-ink cursor-pointer"
                    >
                      Xóa
                    </button>
                  )}
                </div>
                <DateInputVi
                  id="filter-from-date"
                  value={fromDateParam}
                  hasError={isDateRangeInvalid}
                  onChange={handleFromDateChange}
                />
              </div>

              {/* Đến ngày */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="filter-to-date"
                    className="block text-xs font-medium text-neutral-600"
                  >
                    Đến ngày
                  </label>
                  {toDateParam && (
                    <button
                      type="button"
                      onClick={() => updateFilters({ toDate: '', page: 0 })}
                      className="text-xs text-neutral-500 hover:text-ink cursor-pointer"
                    >
                      Xóa
                    </button>
                  )}
                </div>
                <DateInputVi
                  id="filter-to-date"
                  value={toDateParam}
                  hasError={isDateRangeInvalid}
                  onChange={handleToDateChange}
                />
              </div>
            </div>
          )}

          {isDateRangeInvalid && (
            <p className="text-xs text-red-600">
              Ngày bắt đầu không được sau ngày kết thúc.
            </p>
          )}
        </div>

        {/* Khối tổng hợp toàn bộ giao dịch & hoàn tiền theo đơn khi đang lọc theo 1 bookingId */}
        {validBookingId && (
          <BookingPaymentsPanel
            data={
              bookingHistory &&
              Number(bookingHistory.bookingId) === validBookingId
                ? bookingHistory
                : null
            }
            isLoading={isBookingLoading}
            error={bookingError}
            onRefresh={handleRefreshBookingPanel}
            showBookingHeader
          />
        )}

        {/* Danh sách giao dịch phân trang (ẩn khi đã hiện BookingPaymentsPanel trọn vẹn cho bookingId mà không có lọc phụ) */}
        {(!validBookingId || hasSecondaryFilterParams) && (
          <div className="nestify-card nestify-section-enter overflow-hidden" style={{ animationDelay: '60ms' }}>
            <div className="px-6 py-4 border-b border-[#edf3fc] flex items-center justify-between gap-2 text-xs text-neutral-500">
              <span className="font-bold text-ink text-sm">
                Danh sách giao dịch
              </span>
              {!isListLoading && !listError && !isUrlBookingIdInvalid && !isDateRangeInvalid && (
                <span className="tabular-nums">
                  Tổng cộng{' '}
                  <strong className="text-ink">{pageData.totalElements}</strong>{' '}
                  giao dịch
                </span>
              )}
            </div>

            {isUrlBookingIdInvalid || isDateRangeInvalid ? (
              <div className="p-8 text-center text-sm text-neutral-500">
                Vui lòng điều chỉnh điều kiện lọc hợp lệ để tra cứu giao dịch.
              </div>
            ) : isListLoading ? (
              <div className="flex items-center justify-center gap-2 py-14 text-sm text-neutral-500">
                <Loader2
                  className="w-5 h-5 text-primary-600 animate-spin"
                  aria-hidden="true"
                />
                <span>Đang tải danh sách giao dịch...</span>
              </div>
            ) : listError ? (
              <div className="p-10 text-center space-y-3">
                <AlertCircle
                  className="w-7 h-7 text-red-500 mx-auto"
                  aria-hidden="true"
                />
                <p className="text-sm text-neutral-700">{listError}</p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleRefreshAll}
                >
                  Thử lại
                </Button>
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                icon={Receipt}
                title={
                  hasActiveFilters
                    ? 'Không tìm thấy giao dịch phù hợp với bộ lọc hiện tại'
                    : 'Chưa có giao dịch thanh toán nào'
                }
                action={
                  hasActiveFilters ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleResetFilters}
                    >
                      Đặt lại bộ lọc
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => navigate('/customer/bookings')}
                    >
                      Xem đơn đặt của tôi
                    </Button>
                  )
                }
              />
            ) : (
            <>
              <div className="divide-y divide-[#edf3fc]">
                {items.map((item, index) => {
                  const refunds = Array.isArray(item.refunds) ? item.refunds : []
                  const hasRefundInfo =
                    item.refundDueVnd === null ||
                    item.refundDueVnd > 0 ||
                    item.refundedAmountVnd > 0 ||
                    (item.remainingRefundVnd != null &&
                      item.remainingRefundVnd !== 0)
                  const isFilteredByThisBooking =
                    validBookingId != null &&
                    Number(item.bookingId) === validBookingId

                  return (
                    <StaggerItem key={item.id} index={index} stepMs={30}>
                      <div className="px-6 py-4 space-y-2 border-l-2 border-l-transparent hover:border-l-primary-500 hover:bg-[#f8fbff] transition-[background-color,border-color] duration-150">
                        {/* Hàng 1: Loại thanh toán, Tên dịch vụ, Mã đơn, Trạng thái & Số tiền nổi bật */}
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-w-0">
                              <span className="text-sm font-semibold text-ink">
                                {PAYMENT_KIND_LABELS[item.kind] || 'Thanh toán'}
                              </span>
                              <span className="text-neutral-300" aria-hidden="true">
                                ·
                              </span>
                              <Link
                                to={`/customer/bookings/${item.bookingId}`}
                                className="font-mono text-xs font-semibold text-primary-700 hover:text-primary-800 hover:underline tabular-nums"
                              >
                                {item.bookingCode || `BK-${item.bookingId}`}
                              </Link>
                              <StatusBadge
                                status={getPaymentDisplayStatus(
                                  item.status,
                                  item.allocationStatus
                                )}
                                configMap={PAYMENT_DISPLAY_STATUS_CONFIG}
                              />
                              <StatusBadge
                                status={item.bookingStatus}
                                configMap={BOOKING_STATUS_CONFIG}
                              />
                            </div>
                            {item.serviceTitle && (
                              <p className="text-xs font-medium text-neutral-700 truncate">
                                {item.serviceTitle}
                              </p>
                            )}
                          </div>

                          <div className="shrink-0 sm:text-right">
                            <span className="text-sm font-bold text-ink tabular-nums whitespace-nowrap">
                              {formatVndExact(
                                item.receivedAmountVnd !== null &&
                                  item.receivedAmountVnd !== undefined
                                  ? item.receivedAmountVnd
                                  : item.expectedAmountVnd
                              )}
                            </span>
                          </div>
                        </div>

                        {/* Hàng 2: Mã tham chiếu kỹ thuật, chi tiết số tiền, thời gian & hành động */}
                        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 text-xs text-neutral-600">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
                            <span className="font-mono text-neutral-500 tabular-nums break-all">
                              {item.merchantReference}
                            </span>
                            <span className="tabular-nums text-neutral-500">
                              {formatDateTimeVi(item.createdAt)}
                            </span>
                            <span>
                              Yêu cầu:{' '}
                              <span className="font-medium text-ink tabular-nums">
                                {formatVndExact(item.expectedAmountVnd)}
                              </span>
                            </span>
                            <span>
                              Thực thu:{' '}
                              <span
                                className={`tabular-nums ${
                                  item.receivedAmountVnd === null
                                    ? 'text-neutral-600'
                                    : 'font-semibold text-ink'
                                }`}
                              >
                                {formatVndExact(item.receivedAmountVnd)}
                              </span>
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 shrink-0">
                            <Link
                              to={`/payments/result?paymentId=${item.id}`}
                              className="font-medium text-primary-600 hover:text-primary-700 hover:underline underline-offset-4 whitespace-nowrap"
                            >
                              Chi tiết
                            </Link>
                            {!isFilteredByThisBooking &&
                              item.bookingId &&
                              item.remainingRefundVnd > 0 &&
                              !item.hasPendingRefund && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleFilterByBooking(item.bookingId)
                                    window.scrollTo({ top: 0, behavior: 'smooth' })
                                  }}
                                  className="font-semibold text-ink hover:text-primary-600 hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                                >
                                  Tài khoản nhận hoàn
                                </button>
                              )}
                            {!isFilteredByThisBooking && item.bookingId && (
                              <button
                                type="button"
                                onClick={() => handleFilterByBooking(item.bookingId)}
                                className="font-medium text-neutral-600 hover:text-ink hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                              >
                                Lọc theo đơn
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Thông báo lỗi nếu có */}
                        {item.failureReason && (
                          <p
                            className={`text-xs ${
                              item.status === 'UNKNOWN'
                                ? 'text-neutral-700'
                                : 'text-red-600'
                            }`}
                          >
                            {item.failureReason}
                          </p>
                        )}

                        {/* Nghĩa vụ hoàn / Đã hoàn / Còn lại */}
                        {hasRefundInfo && (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600">
                            <span>
                              Nghĩa vụ hoàn:{' '}
                              {item.refundDueVnd === null ? (
                                <span className="text-neutral-600 font-medium">
                                  Chưa xác định
                                </span>
                              ) : (
                                <strong className="text-ink tabular-nums">
                                  {formatVndExact(item.refundDueVnd)}
                                </strong>
                              )}
                            </span>
                            <span>
                              Đã hoàn:{' '}
                              <strong className="text-ink tabular-nums">
                                {formatVndExact(item.refundedAmountVnd)}
                              </strong>
                            </span>
                            <span>
                              Còn lại:{' '}
                              {renderRemainingRefund(item.remainingRefundVnd)}
                            </span>
                            {item.refundReason && (
                              <span className="text-neutral-500">
                                Lý do:{' '}
                                <span className="text-neutral-700">
                                  {REFUND_REASON_LABELS[item.refundReason] ||
                                    'Cần đối soát hoàn tiền'}
                                </span>
                              </span>
                            )}
                          </div>
                        )}

                        {/* Danh sách lần hoàn con hoặc cờ hoàn tiền đang chờ */}
                        {(refunds.length > 0 || item.hasPendingRefund) && (
                          <div className="border-t border-neutral-100 pt-2 space-y-1.5 text-xs">
                            {item.hasPendingRefund && refunds.length === 0 && (
                              <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                                <AlertTriangle
                                  className="w-3.5 h-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>Đang có yêu cầu hoàn tiền chờ xử lý</span>
                              </span>
                            )}

                            {refunds.map((refund) => (
                              <div key={refund.id} className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                  <span className="font-mono font-medium text-ink tabular-nums">
                                    {refund.merchantRefundReference}
                                  </span>
                                  <StatusBadge
                                    status={refund.status}
                                    configMap={REFUND_STATUS_CONFIG}
                                  />
                                </div>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-neutral-600">
                                  <span>
                                    Yêu cầu hoàn:{' '}
                                    <strong className="text-ink tabular-nums">
                                      {formatVndExact(refund.amountVnd)}
                                    </strong>
                                  </span>
                                  <span>
                                    Thực hoàn:{' '}
                                    <strong
                                      className={`tabular-nums ${
                                        refund.settledAmountVnd === null
                                          ? 'text-neutral-500 font-normal'
                                          : 'text-ink'
                                      }`}
                                    >
                                      {formatVndExact(refund.settledAmountVnd)}
                                    </strong>
                                  </span>
                                  <span className="tabular-nums">
                                    Yêu cầu lúc:{' '}
                                    {formatDateTimeVi(refund.requestedAt)}
                                  </span>
                                  <span className="tabular-nums">
                                    Hoàn thành:{' '}
                                    {refund.settledAt
                                      ? formatDateTimeVi(refund.settledAt)
                                      : '—'}
                                  </span>
                                </div>
                                {(refund.bankNameSnapshot ||
                                  refund.maskedAccountNumberSnapshot ||
                                  refund.accountHolderNameSnapshot ||
                                  refund.externalRefundId) && (
                                  <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-neutral-600">
                                    {(refund.bankNameSnapshot ||
                                      refund.maskedAccountNumberSnapshot ||
                                      refund.accountHolderNameSnapshot) && (
                                      <span>
                                        Tài khoản nhận:{' '}
                                        <strong className="text-ink font-medium">
                                          {[
                                            refund.bankNameSnapshot,
                                            refund.maskedAccountNumberSnapshot,
                                            refund.accountHolderNameSnapshot,
                                          ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                        </strong>
                                      </span>
                                    )}
                                    {refund.externalRefundId && (
                                      <span>
                                        Mã chuyển khoản:{' '}
                                        <span className="font-mono font-medium text-ink tabular-nums">
                                          {refund.externalRefundId}
                                        </span>
                                      </span>
                                    )}
                                  </div>
                                )}
                                {refund.failureReason && (
                                  <p
                                    className={
                                      refund.status === 'UNKNOWN'
                                        ? 'text-amber-700'
                                        : 'text-red-600'
                                    }
                                  >
                                    {refund.failureReason}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </StaggerItem>
                  )
                })}
              </div>

              {pageData.totalPages > 1 && (
                <div className="px-5 pb-4">
                  <Pagination
                    page={pageData.page}
                    size={pageData.size}
                    totalElements={pageData.totalElements}
                    totalPages={pageData.totalPages}
                    onPageChange={(nextPage) =>
                      updateFilters({ page: nextPage })
                    }
                  />
                </div>
              )}
            </>
          )}
        </div>
        )}
      </div>
    </div>
  )
}

export default CustomerPaymentHistoryPage
