import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Search,
  RefreshCw,
  Calendar,
  ArrowRight,
  Landmark,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { getAdminRefunds } from '../../features/admin/refundApi'
import { getAdminPayments } from '../../features/admin/paymentReconciliationApi'
import {
  REFUND_STATUS_CONFIG,
  REFUND_FAILURE_CODE_LABELS,
} from '../../constants/status'
import { DataTable } from '../../components/ui/DataTable'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { formatDateTimeVi } from '../../lib/date'

const PAGE_SIZE = 20

const STATUS_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'PENDING', label: REFUND_STATUS_CONFIG.PENDING.label },
  { key: 'UNKNOWN', label: REFUND_STATUS_CONFIG.UNKNOWN.label },
  { key: 'SUCCEEDED', label: REFUND_STATUS_CONFIG.SUCCEEDED.label },
  { key: 'FAILED', label: REFUND_STATUS_CONFIG.FAILED.label },
]

const DEFAULT_FILTERS = {
  keyword: '',
  bookingId: '',
  paymentTransactionId: '',
  requestedFrom: '',
  requestedTo: '',
}

const formatVnd = (amount) =>
  amount === null || amount === undefined
    ? '—'
    : `${new Intl.NumberFormat('vi-VN').format(Number(amount))} đ`

export const AdminRefundsPage = () => {
  const [statusTab, setStatusTab] = useState('ALL')
  const [draft, setDraft] = useState(DEFAULT_FILTERS)
  const [applied, setApplied] = useState(DEFAULT_FILTERS)
  const [page, setPage] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)

  const [refundsData, setRefundsData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  })
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [pendingObligations, setPendingObligations] = useState([])

  const abortRef = useRef(null)
  const pendingAbortRef = useRef(null)

  const triggerReload = () => {
    setIsLoading(true)
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    pendingAbortRef.current?.abort()
    const controller = new AbortController()
    pendingAbortRef.current = controller

    let isMounted = true
    getAdminPayments(
      { pendingRefundObligation: true, page: 0, size: 50 },
      { signal: controller.signal }
    )
      .then((res) => {
        if (!isMounted || controller.signal.aborted) return
        const awaitingCreation = (res.items || []).filter(
          (item) => !item.hasPendingRefund
        )
        setPendingObligations(awaitingCreation)
      })
      .catch(() => {
        // Không làm ảnh hưởng danh sách lệnh hoàn chính nếu request phụ lỗi
      })

    return () => {
      isMounted = false
      controller.abort()
    }
  }, [reloadTick])

  useEffect(() => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    let isMounted = true
    const fetchRefunds = async () => {
      setIsLoading(true)
      try {
        const data = await getAdminRefunds(
          {
            status: statusTab,
            ...applied,
            page,
            size: PAGE_SIZE,
          },
          { signal: controller.signal }
        )
        if (!isMounted || controller.signal.aborted) return
        setRefundsData(data)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted || controller.signal.aborted || error?.code === 'ERR_CANCELED') {
          return
        }
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải danh sách lệnh hoàn tiền.'
        )
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setIsLoading(false)
        }
      }
    }

    fetchRefunds()
    return () => {
      isMounted = false
      controller.abort()
    }
  }, [statusTab, applied, page, reloadTick])

  const handleApplyFilters = (e) => {
    e.preventDefault()
    if (
      draft.requestedFrom &&
      draft.requestedTo &&
      draft.requestedFrom > draft.requestedTo
    ) {
      toast.error('Ngày bắt đầu không được lớn hơn ngày kết thúc.')
      return
    }
    if (draft.bookingId.trim() && !/^\d+$/.test(draft.bookingId.trim())) {
      toast.error('Mã số đơn hàng phải là số nguyên dương.')
      return
    }
    if (
      draft.paymentTransactionId.trim() &&
      !/^\d+$/.test(draft.paymentTransactionId.trim())
    ) {
      toast.error('Mã số giao dịch thu phải là số nguyên dương.')
      return
    }
    setPage(0)
    setApplied({ ...draft })
  }

  const handleResetFilters = () => {
    setDraft({ ...DEFAULT_FILTERS })
    setApplied({ ...DEFAULT_FILTERS })
    setPage(0)
  }

  const hasActiveFilters =
    Boolean(applied.keyword.trim()) ||
    Boolean(applied.bookingId.trim()) ||
    Boolean(applied.paymentTransactionId.trim()) ||
    Boolean(applied.requestedFrom) ||
    Boolean(applied.requestedTo)

  const columns = [
    {
      key: 'reference',
      title: 'Lệnh hoàn & Liên kết',
      render: (row) => (
        <div className="space-y-1 min-w-[200px]">
          <Link
            to={`/admin/refunds/${row.id}`}
            className="font-mono text-xs font-semibold text-primary-600 hover:underline break-all block"
          >
            {row.merchantRefundReference}
          </Link>
          {row.externalRefundId && (
            <p className="font-mono text-[11px] text-neutral-500 break-all">
              Mã chuyển: {row.externalRefundId}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <Link
              to={`/admin/bookings/${row.bookingId}`}
              className="font-medium text-ink hover:text-primary-600 hover:underline tabular-nums"
            >
              {row.bookingCode}
            </Link>
            <span className="text-neutral-300">·</span>
            <Link
              to={`/admin/payments/${row.paymentTransactionId}`}
              className="text-neutral-600 hover:text-primary-600 hover:underline"
            >
              Giao dịch thu
            </Link>
          </div>
        </div>
      ),
    },
    {
      key: 'customer',
      title: 'Khách hàng',
      render: (row) => (
        <div className="min-w-[140px]">
          <p className="font-medium text-ink text-sm">
            {row.customerDisplayName || '—'}
          </p>
          {row.customerEmail && (
            <p className="text-xs text-neutral-500 break-all">
              {row.customerEmail}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'bank',
      title: 'Tài khoản nhận hoàn',
      render: (row) =>
        row.bankNameSnapshot ? (
          <div className="text-xs min-w-[160px]">
            <p className="font-medium text-ink">{row.bankNameSnapshot}</p>
            <p className="font-mono text-neutral-600 mt-0.5">
              {row.maskedAccountNumberSnapshot || '—'}
            </p>
            {row.accountHolderNameSnapshot && (
              <p className="text-neutral-500 mt-0.5">
                {row.accountHolderNameSnapshot}
              </p>
            )}
          </div>
        ) : (
          <span className="text-xs text-neutral-400">—</span>
        ),
    },
    {
      key: 'amount',
      title: 'Số tiền',
      align: 'right',
      render: (row) => (
        <div className="space-y-0.5 tabular-nums min-w-[130px]">
          <p className="text-xs text-neutral-500">
            Yêu cầu:{' '}
            <span className="font-semibold text-ink">
              {formatVnd(row.amountVnd)}
            </span>
          </p>
          <p className="text-xs text-neutral-500">
            Thực hoàn:{' '}
            <span
              className={
                row.settledAmountVnd == null
                  ? 'text-neutral-400'
                  : 'font-semibold text-emerald-700'
              }
            >
              {formatVnd(row.settledAmountVnd)}
            </span>
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      title: 'Trạng thái',
      render: (row) => (
        <div className="space-y-1 min-w-[145px]">
          <StatusBadge status={row.status} configMap={REFUND_STATUS_CONFIG} />
          {row.failureCode && (
            <p className="text-[11px] text-red-600">
              {REFUND_FAILURE_CODE_LABELS[row.failureCode] || row.failureCode}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'requestedAt',
      title: 'Thời gian',
      render: (row) => (
        <div className="text-xs text-neutral-600 tabular-nums whitespace-nowrap space-y-0.5">
          <p>Tạo: {formatDateTimeVi(row.requestedAt)}</p>
          {row.settledAt && (
            <p className="text-neutral-500">
              Xong: {formatDateTimeVi(row.settledAt)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      title: 'Thao tác',
      align: 'right',
      render: (row) => (
        <Link to={`/admin/refunds/${row.id}`}>
          <Button variant="ghost" size="sm">
            Chi tiết
          </Button>
        </Link>
      ),
    },
  ]

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="font-display text-2xl font-bold text-ink">
          Hoàn tiền khách hàng
        </h1>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/admin/payments?pendingRefundObligation=true">
            <Button
              type="button"
              variant="secondary"
              size="md"
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              Giao dịch còn nợ hoàn
            </Button>
          </Link>
          <Button
            type="button"
            variant="secondary"
            size="md"
            leftIcon={<RefreshCw className="w-4 h-4" />}
            onClick={triggerReload}
            disabled={isLoading}
          >
            Làm mới
          </Button>
        </div>
      </div>

      {/* Giao dịch đang chờ lập lệnh hoàn tiền (để Admin thấy ngay đơn khách vừa gửi STK) */}
      {pendingObligations.length > 0 && (
        <section className="bg-white border border-amber-200 rounded-md overflow-hidden">
          <div className="px-5 py-3.5 bg-amber-50/70 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-amber-700 shrink-0" />
              <h2 className="text-sm font-semibold text-ink">
                Giao dịch chờ lập lệnh hoàn tiền ({pendingObligations.length})
              </h2>
            </div>
            <Link
              to="/admin/payments?pendingRefundObligation=true"
              className="text-xs font-medium text-primary-600 hover:underline"
            >
              Xem tất cả giao dịch còn nợ hoàn →
            </Link>
          </div>
          <div className="divide-y divide-neutral-100">
            {pendingObligations.map((item) => {
              const remainingVnd =
                (item.refundDueVnd ?? 0) - (item.refundedAmountVnd ?? 0)
              return (
                <div
                  key={item.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <Link
                        to={`/admin/bookings/${item.bookingId}`}
                        className="font-mono text-xs font-semibold text-primary-600 hover:underline tabular-nums"
                      >
                        {item.bookingCode}
                      </Link>
                      <span className="text-xs font-medium text-ink">
                        {item.customerDisplayName || item.customerEmail || 'Khách hàng'}
                      </span>
                      <span className="text-xs font-semibold text-red-600 tabular-nums">
                        Còn phải hoàn: {formatVnd(remainingVnd)}
                      </span>
                    </div>
                    <p
                      className={`text-xs font-medium ${
                        item.refundBankAccountSubmitted
                          ? 'text-emerald-700'
                          : 'text-neutral-500'
                      }`}
                    >
                      {item.refundBankAccountSubmitted
                        ? 'Khách đã gửi tài khoản nhận hoàn — sẵn sàng xem STK và lập lệnh'
                        : 'Chờ khách hàng nhập số tài khoản nhận hoàn'}
                    </p>
                  </div>

                  <Link
                    to={`/admin/payments/${item.id}`}
                    className="shrink-0"
                  >
                    <Button
                      type="button"
                      variant={
                        item.refundBankAccountSubmitted ? 'primary' : 'secondary'
                      }
                      size="sm"
                      rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                    >
                      {item.refundBankAccountSubmitted
                        ? 'Xem STK & Tạo lệnh hoàn'
                        : 'Xem giao dịch'}
                    </Button>
                  </Link>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* Filter Tabs trạng thái */}
      <div className="flex flex-wrap items-center gap-2">
        {STATUS_TABS.map((tab) => {
          const isActive = statusTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setStatusTab(tab.key)
                setPage(0)
              }}
              className={`h-9 px-3.5 rounded-md text-xs font-medium transition-colors duration-150 shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-primary-500 text-white'
                  : 'bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-50 hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* Bộ lọc chi tiết */}
      <form
        onSubmit={handleApplyFilters}
        className="bg-white border border-neutral-200 rounded-md p-4 space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <label
              htmlFor="refund-keyword"
              className="block text-xs font-medium text-neutral-600 mb-1"
            >
              Tìm kiếm
            </label>
            <Input
              id="refund-keyword"
              value={draft.keyword}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, keyword: e.target.value }))
              }
              placeholder="Mã lệnh hoàn, mã chuyển khoản, mã giao dịch hoặc mã đơn..."
              leftIcon={<Search className="w-4 h-4" />}
            />
          </div>

          <div>
            <label
              htmlFor="refund-booking-id"
              className="block text-xs font-medium text-neutral-600 mb-1"
            >
              Mã số đơn hàng
            </label>
            <Input
              id="refund-booking-id"
              type="text"
              inputMode="numeric"
              value={draft.bookingId}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, bookingId: e.target.value }))
              }
              placeholder="Nhập số mã đơn..."
            />
          </div>

          <div>
            <label
              htmlFor="refund-payment-id"
              className="block text-xs font-medium text-neutral-600 mb-1"
            >
              Mã số giao dịch thu
            </label>
            <Input
              id="refund-payment-id"
              type="text"
              inputMode="numeric"
              value={draft.paymentTransactionId}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  paymentTransactionId: e.target.value,
                }))
              }
              placeholder="Nhập số mã giao dịch..."
            />
          </div>

          <div>
            <label
              htmlFor="refund-requested-from"
              className="block text-xs font-medium text-neutral-600 mb-1"
            >
              Lập lệnh từ ngày
            </label>
            <Input
              id="refund-requested-from"
              type="date"
              max={draft.requestedTo || undefined}
              value={draft.requestedFrom}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, requestedFrom: e.target.value }))
              }
              leftIcon={<Calendar className="w-4 h-4" />}
            />
          </div>

          <div>
            <label
              htmlFor="refund-requested-to"
              className="block text-xs font-medium text-neutral-600 mb-1"
            >
              Lập lệnh đến ngày
            </label>
            <Input
              id="refund-requested-to"
              type="date"
              min={draft.requestedFrom || undefined}
              value={draft.requestedTo}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, requestedTo: e.target.value }))
              }
              leftIcon={<Calendar className="w-4 h-4" />}
            />
          </div>

          <div className="md:col-span-2 flex items-end justify-end gap-2">
            {hasActiveFilters && (
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={handleResetFilters}
              >
                Đặt lại
              </Button>
            )}
            <Button type="submit" variant="primary" size="md">
              Áp dụng bộ lọc
            </Button>
          </div>
        </div>
      </form>

      <DataTable
        columns={columns}
        data={refundsData.items}
        rowKey="id"
        isLoading={isLoading}
        error={errorMessage}
        onRetry={triggerReload}
        emptyTitle="Chưa có lệnh hoàn tiền nào"
        emptyDescription="Các lệnh hoàn tiền được lập từ giao dịch còn nợ hoàn sẽ hiển thị tại đây."
        pagination={
          refundsData.totalElements > 0
            ? {
                page: refundsData.page,
                size: refundsData.size,
                totalElements: refundsData.totalElements,
                totalPages: Math.max(1, refundsData.totalPages),
              }
            : null
        }
        onPageChange={(nextPage) => setPage(nextPage)}
      />
    </div>
  )
}

export default AdminRefundsPage
