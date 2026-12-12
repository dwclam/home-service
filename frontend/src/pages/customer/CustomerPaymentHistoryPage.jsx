import { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  AlertCircle,
  AlertTriangle,
  Loader2,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react'

import {
  REFUND_REASON_LABELS,
  getCustomerBookingPayments,
  getCustomerPayments,
} from '../../features/payment/customerPaymentApi'
import { BookingPaymentsPanel } from '../../features/payment/components/BookingPaymentsPanel'
import {
  BOOKING_STATUS_CONFIG,
  PAYMENT_ALLOCATION_CONFIG,
  PAYMENT_KIND_LABELS,
  PAYMENT_STATUS_CONFIG,
  REFUND_STATUS_CONFIG,
} from '../../constants/status'
import { formatDateTimeVi, parseLocalDateKey } from '../../lib/date'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { DateInputVi } from '../../components/ui/DateInputVi'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'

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
    return <span className="text-amber-700 font-medium">Chưa xác định</span>
  }
  const num = Number(amount)
  if (Number.isNaN(num)) {
    return <span className="text-amber-700 font-medium">Chưa xác định</span>
  }
  if (num < 0) {
    return (
      <span className="text-amber-700 font-semibold tabular-nums">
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
  const [searchParams, setSearchParams] = useSearchParams()

  const bookingIdParam = searchParams.get('bookingId') || ''
  const kindParam = searchParams.get('kind') || ''
  const statusParam = searchParams.get('status') || ''
  const fromDateParam = searchParams.get('fromDate') || ''
  const toDateParam = searchParams.get('toDate') || ''
  const pageParam = parsePageParam(searchParams.get('page'))

  // Đồng bộ ô nhập bookingId khi URL đổi qua Back/Forward theo chuẩn React docs
  const [bookingIdInput, setBookingIdInput] = useState(bookingIdParam)
  const [prevBookingIdParam, setPrevBookingIdParam] = useState(bookingIdParam)
  const [bookingIdInputError, setBookingIdInputError] = useState('')

  if (bookingIdParam !== prevBookingIdParam) {
    setPrevBookingIdParam(bookingIdParam)
    setBookingIdInput(bookingIdParam)
    setBookingIdInputError('')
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

  const listQueryKey = `${validBookingId ?? ''}|${kindParam}|${statusParam}|${fromDateParam}|${toDateParam}|${pageParam}|${listReloadTick}`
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

  // Fetch danh sách lịch sử thanh toán phân trang (GET /v1/customer/payments) có AbortController
  useEffect(() => {
    if (isUrlBookingIdInvalid || isDateRangeInvalid) return undefined

    const controller = new AbortController()
    let isActive = true

    getCustomerPayments(
      {
        bookingId: validBookingId ?? undefined,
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

  const handleBookingIdSubmit = (event) => {
    event.preventDefault()
    const trimmed = bookingIdInput.trim()
    if (!trimmed) {
      setBookingIdInputError('')
      updateFilters({ bookingId: '', page: 0 })
      return
    }
    if (!POSITIVE_INT_RE.test(trimmed)) {
      setBookingIdInputError('Mã số đơn phải là số nguyên dương.')
      return
    }
    setBookingIdInputError('')
    updateFilters({ bookingId: trimmed, page: 0 })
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
    setBookingIdInput('')
    setBookingIdInputError('')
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
    setBookingIdInputError('')
    updateFilters({ bookingId: String(targetBookingId), page: 0 })
  }

  const hasActiveFilters = Boolean(
    bookingIdParam || kindParam || statusParam || fromDateParam || toDateParam
  )
  const displayedBookingIdError =
    bookingIdInputError ||
    (isUrlBookingIdInvalid ? 'Mã số đơn phải là số nguyên dương.' : '')

  const items = pageData.items || []

  return (
    <div className="bg-neutral-50 min-h-[calc(100vh-64px)] py-8 sm:py-10 font-sans">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink">
            Lịch sử thanh toán
          </h1>

          <div className="flex items-center gap-2.5">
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
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={isListLoading || isBookingLoading}
              leftIcon={
                <RefreshCw
                  className={`w-4 h-4 ${
                    isListLoading || isBookingLoading ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
              }
              onClick={handleRefreshAll}
            >
              Làm mới
            </Button>
          </div>
        </div>

        {/* Bộ lọc đồng bộ URL */}
        <div className="bg-white border border-neutral-200 rounded-md p-4 sm:p-5 shadow-xs space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-start">
            {/* Lọc theo ID đơn */}
            <form onSubmit={handleBookingIdSubmit} className="space-y-1">
              <label
                htmlFor="filter-booking-id"
                className="block text-xs font-medium text-neutral-600"
              >
                Lọc theo đơn
              </label>
              <div className="flex gap-1.5">
                <Input
                  id="filter-booking-id"
                  type="text"
                  inputMode="numeric"
                  value={bookingIdInput}
                  error={Boolean(displayedBookingIdError)}
                  onChange={(e) => {
                    setBookingIdInput(e.target.value)
                    if (bookingIdInputError) setBookingIdInputError('')
                  }}
                  placeholder="Nhập mã số đơn"
                  leftIcon={<Search className="w-4 h-4" aria-hidden="true" />}
                  rightIcon={
                    bookingIdInput ? (
                      <button
                        type="button"
                        onClick={() => {
                          setBookingIdInput('')
                          setBookingIdInputError('')
                          if (bookingIdParam) {
                            updateFilters({ bookingId: '', page: 0 })
                          }
                        }}
                        aria-label="Xóa lọc theo đơn"
                        className="text-neutral-400 hover:text-ink cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    ) : null
                  }
                />
                <Button type="submit" variant="secondary" size="md">
                  Lọc
                </Button>
              </div>
              {displayedBookingIdError && (
                <p className="text-xs text-red-600">{displayedBookingIdError}</p>
              )}
            </form>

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

        {/* Danh sách giao dịch phân trang */}
        <div className="bg-white border border-neutral-200 rounded-md shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-neutral-100 flex items-center justify-between gap-2 text-xs text-neutral-500">
            <span className="font-semibold text-ink text-sm">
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
                className="w-5 h-5 text-primary-500 animate-spin"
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
                ) : null
              }
            />
          ) : (
            <>
              <div className="divide-y divide-neutral-100">
                {items.map((item) => {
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
                    <div
                      key={item.id}
                      className="px-5 py-4 space-y-2.5 hover:bg-neutral-50/50 transition-colors"
                    >
                      {/* Hàng 1: Mã giao dịch, Mã đơn, Trạng thái & Hành động */}
                      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
                          <span className="font-mono text-sm font-semibold text-ink tabular-nums break-all">
                            {item.merchantReference}
                          </span>
                          <span className="text-xs font-medium text-neutral-700">
                            {PAYMENT_KIND_LABELS[item.kind] || 'Thanh toán'}
                          </span>
                          <StatusBadge
                            status={item.status}
                            configMap={PAYMENT_STATUS_CONFIG}
                          />
                          {item.allocationStatus && (
                            <StatusBadge
                              status={item.allocationStatus}
                              configMap={PAYMENT_ALLOCATION_CONFIG}
                            />
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 shrink-0 text-xs">
                          <Link
                            to={`/payments/result?paymentId=${item.id}`}
                            className="font-medium text-primary-600 hover:text-primary-700 hover:underline underline-offset-4"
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
                                className="font-semibold text-amber-700 hover:text-amber-800 hover:underline underline-offset-4 cursor-pointer"
                              >
                                Tài khoản nhận hoàn
                              </button>
                            )}
                          {!isFilteredByThisBooking && item.bookingId && (
                            <button
                              type="button"
                              onClick={() => handleFilterByBooking(item.bookingId)}
                              className="font-medium text-neutral-600 hover:text-ink hover:underline underline-offset-4 cursor-pointer"
                            >
                              Lọc theo đơn
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Hàng 2: Mã đơn, Trạng thái đơn, Tiền thu, Thời gian tạo */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-1.5 text-xs text-neutral-600">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-neutral-500">Đơn:</span>
                          <Link
                            to={`/customer/bookings/${item.bookingId}`}
                            className="font-mono font-semibold text-primary-600 hover:underline tabular-nums"
                          >
                            {item.bookingCode || `BK-${item.bookingId}`}
                          </Link>
                          <StatusBadge
                            status={item.bookingStatus}
                            configMap={BOOKING_STATUS_CONFIG}
                          />
                        </div>

                        <div>
                          <span className="text-neutral-500">Yêu cầu: </span>
                          <span className="font-medium text-ink tabular-nums">
                            {formatVndExact(item.expectedAmountVnd)}
                          </span>
                        </div>

                        <div>
                          <span className="text-neutral-500">Thực thu: </span>
                          <span
                            className={`tabular-nums ${
                              item.receivedAmountVnd === null
                                ? 'text-neutral-500'
                                : 'font-semibold text-emerald-700'
                            }`}
                          >
                            {formatVndExact(item.receivedAmountVnd)}
                          </span>
                        </div>

                        <div>
                          <span className="text-neutral-500">Tạo lúc: </span>
                          <span className="text-ink tabular-nums">
                            {formatDateTimeVi(item.createdAt)}
                          </span>
                        </div>
                      </div>

                      {/* Thông báo lỗi nếu có */}
                      {item.failureReason && (
                        <p
                          className={`text-xs ${
                            item.status === 'UNKNOWN'
                              ? 'text-amber-700'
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
                              <span className="text-amber-700 font-medium">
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
                        <div className="border-l-2 border-neutral-200 pl-3.5 pt-0.5 space-y-1.5 text-xs">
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
                                        : 'text-emerald-700'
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
      </div>
    </div>
  )
}

export default CustomerPaymentHistoryPage
