import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Search,
  RefreshCw,
  Calendar,
  Eye,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getAdminPayments,
  getAdminGatewayEvents,
  reprocessAdminGatewayEvent,
} from '../../features/admin/paymentReconciliationApi'
import {
  BOOKING_STATUS_CONFIG,
  PAYMENT_STATUS_CONFIG,
  PAYMENT_KIND_LABELS,
  PAYMENT_ALLOCATION_CONFIG,
  REFUND_REASON_LABELS,
  GATEWAY_EVENT_TYPE_LABELS,
  GATEWAY_EVENT_STATUS_CONFIG,
} from '../../constants/status'
import { DataTable } from '../../components/ui/DataTable'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { GatewayEventPayloadModal } from '../../features/admin/components/GatewayEventPayloadModal'
import { formatDateTimeVi } from '../../lib/date'

const PAGE_SIZE = 20

const MAIN_TABS = [
  { key: 'payments', label: 'Giao dịch thanh toán' },
  { key: 'events', label: 'Sự kiện từ cổng thanh toán' },
]

const KIND_OPTIONS = [
  { value: 'ALL', label: 'Tất cả loại khoản thu' },
  { value: 'DEPOSIT', label: PAYMENT_KIND_LABELS.DEPOSIT },
  { value: 'BALANCE', label: PAYMENT_KIND_LABELS.BALANCE },
]

const PAYMENT_STATUS_OPTIONS = [
  { value: 'ALL', label: 'Tất cả trạng thái' },
  { value: 'CREATED', label: PAYMENT_STATUS_CONFIG.CREATED.label },
  { value: 'PENDING', label: PAYMENT_STATUS_CONFIG.PENDING.label },
  { value: 'UNKNOWN', label: PAYMENT_STATUS_CONFIG.UNKNOWN.label },
  { value: 'SUCCEEDED', label: PAYMENT_STATUS_CONFIG.SUCCEEDED.label },
  { value: 'FAILED', label: PAYMENT_STATUS_CONFIG.FAILED.label },
  { value: 'EXPIRED', label: PAYMENT_STATUS_CONFIG.EXPIRED.label },
]

const ALLOCATION_OPTIONS = [
  { value: 'ALL', label: 'Tất cả trạng thái ghi nhận' },
  { value: 'UNRESOLVED', label: PAYMENT_ALLOCATION_CONFIG.UNRESOLVED.label },
  { value: 'APPLIED', label: PAYMENT_ALLOCATION_CONFIG.APPLIED.label },
  { value: 'RETURN_REQUIRED', label: PAYMENT_ALLOCATION_CONFIG.RETURN_REQUIRED.label },
]

const REFUND_REASON_OPTIONS = [
  { value: 'ALL', label: 'Tất cả lý do hoàn' },
  { value: 'CANCEL_POLICY', label: REFUND_REASON_LABELS.CANCEL_POLICY },
  { value: 'DUPLICATE', label: REFUND_REASON_LABELS.DUPLICATE },
  { value: 'AMOUNT_MISMATCH', label: REFUND_REASON_LABELS.AMOUNT_MISMATCH },
  { value: 'LATE_AFTER_EXPIRY', label: REFUND_REASON_LABELS.LATE_AFTER_EXPIRY },
  { value: 'INVALID_PHASE', label: REFUND_REASON_LABELS.INVALID_PHASE },
]

const EVENT_STATUS_OPTIONS = [
  { value: 'ALL', label: 'Tất cả trạng thái xử lý' },
  { value: 'NEEDS_REVIEW', label: GATEWAY_EVENT_STATUS_CONFIG.NEEDS_REVIEW.label },
  { value: 'RECEIVED', label: GATEWAY_EVENT_STATUS_CONFIG.RECEIVED.label },
  { value: 'APPLIED', label: GATEWAY_EVENT_STATUS_CONFIG.APPLIED.label },
]

const EVENT_TYPE_OPTIONS = [
  { value: 'ALL', label: 'Tất cả loại sự kiện' },
  { value: 'PAYMENT', label: GATEWAY_EVENT_TYPE_LABELS.PAYMENT },
  { value: 'REFUND', label: GATEWAY_EVENT_TYPE_LABELS.REFUND },
]

const formatVndOrUnknown = (amount) =>
  amount === null || amount === undefined
    ? '—'
    : `${new Intl.NumberFormat('vi-VN').format(Number(amount))} đ`

const DEFAULT_PAYMENT_FILTERS = {
  keyword: '',
  kind: 'ALL',
  status: 'ALL',
  allocationStatus: 'ALL',
  refundReason: 'ALL',
  needsAttention: false,
  pendingRefundObligation: false,
  createdFrom: '',
  createdTo: '',
}

const DEFAULT_EVENT_FILTERS = {
  keyword: '',
  processingStatus: 'ALL',
  eventType: 'ALL',
  paymentTransactionId: '',
  orphanOnly: false,
  receivedFrom: '',
  receivedTo: '',
}

export const AdminPaymentsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialTab = searchParams.get('tab') === 'events' ? 'events' : 'payments'
  const initialNeedsAttention = searchParams.get('needsAttention') === 'true'
  const initialPendingRefund =
    searchParams.get('pendingRefundObligation') === 'true'

  const [activeTab, setActiveTab] = useState(initialTab)

  // Bộ lọc tab Giao dịch thanh toán
  const [paymentDraft, setPaymentDraft] = useState(() => ({
    ...DEFAULT_PAYMENT_FILTERS,
    needsAttention: initialNeedsAttention,
    pendingRefundObligation: initialPendingRefund,
  }))
  const [paymentApplied, setPaymentApplied] = useState(() => ({
    ...DEFAULT_PAYMENT_FILTERS,
    needsAttention: initialNeedsAttention,
    pendingRefundObligation: initialPendingRefund,
  }))
  const [paymentPage, setPaymentPage] = useState(0)
  const [paymentsData, setPaymentsData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  })
  const [paymentsLoading, setPaymentsLoading] = useState(true)
  const [paymentsError, setPaymentsError] = useState('')

  // Bộ lọc tab Sự kiện cổng thanh toán
  const [eventDraft, setEventDraft] = useState(DEFAULT_EVENT_FILTERS)
  const [eventApplied, setEventApplied] = useState(DEFAULT_EVENT_FILTERS)
  const [eventPage, setEventPage] = useState(0)
  const [eventsData, setEventsData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 0,
  })
  const [eventsLoading, setEventsLoading] = useState(false)
  const [eventsError, setEventsError] = useState('')

  const [reloadTick, setReloadTick] = useState(0)
  const [selectedPayloadEvent, setSelectedPayloadEvent] = useState(null)
  const [reprocessingEventId, setReprocessingEventId] = useState(null)

  const listAbortRef = useRef(null)

  const triggerReload = () => {
    if (activeTab === 'payments') {
      setPaymentsLoading(true)
      setPaymentsError('')
    } else {
      setEventsLoading(true)
      setEventsError('')
    }
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    if (activeTab !== 'payments') return undefined

    listAbortRef.current?.abort()
    const controller = new AbortController()
    listAbortRef.current = controller

    let isMounted = true
    const fetchPayments = async () => {
      setPaymentsLoading(true)
      try {
        const data = await getAdminPayments(
          {
            ...paymentApplied,
            page: paymentPage,
            size: PAGE_SIZE,
          },
          { signal: controller.signal }
        )
        if (!isMounted || controller.signal.aborted) return
        setPaymentsData(data)
        setPaymentsError('')
      } catch (error) {
        if (!isMounted || controller.signal.aborted || error?.code === 'ERR_CANCELED') {
          return
        }
        setPaymentsError(
          error?.response?.data?.message ||
            'Không thể tải danh sách giao dịch thanh toán.'
        )
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setPaymentsLoading(false)
        }
      }
    }

    fetchPayments()
    return () => {
      isMounted = false
      controller.abort()
    }
  }, [activeTab, paymentApplied, paymentPage, reloadTick])

  useEffect(() => {
    if (activeTab !== 'events') return undefined

    listAbortRef.current?.abort()
    const controller = new AbortController()
    listAbortRef.current = controller

    let isMounted = true
    const fetchEvents = async () => {
      setEventsLoading(true)
      try {
        const data = await getAdminGatewayEvents(
          {
            ...eventApplied,
            page: eventPage,
            size: PAGE_SIZE,
          },
          { signal: controller.signal }
        )
        if (!isMounted || controller.signal.aborted) return
        setEventsData(data)
        setEventsError('')
      } catch (error) {
        if (!isMounted || controller.signal.aborted || error?.code === 'ERR_CANCELED') {
          return
        }
        setEventsError(
          error?.response?.data?.message ||
            'Không thể tải danh sách sự kiện từ cổng thanh toán.'
        )
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setEventsLoading(false)
        }
      }
    }

    fetchEvents()
    return () => {
      isMounted = false
      controller.abort()
    }
  }, [activeTab, eventApplied, eventPage, reloadTick])

  const handleSwitchTab = (tabKey) => {
    if (tabKey === activeTab) return
    listAbortRef.current?.abort()
    setActiveTab(tabKey)
    const nextParams = new URLSearchParams(searchParams)
    if (tabKey === 'events') {
      nextParams.set('tab', 'events')
      nextParams.delete('needsAttention')
      nextParams.delete('pendingRefundObligation')
    } else {
      nextParams.delete('tab')
    }
    setSearchParams(nextParams, { replace: true })
  }

  const handleApplyPaymentFilters = (e) => {
    e.preventDefault()
    if (
      paymentDraft.createdFrom &&
      paymentDraft.createdTo &&
      paymentDraft.createdFrom > paymentDraft.createdTo
    ) {
      toast.error('Ngày bắt đầu không được lớn hơn ngày kết thúc.')
      return
    }
    setPaymentPage(0)
    setPaymentApplied({ ...paymentDraft })
  }

  const handleResetPaymentFilters = () => {
    setPaymentDraft({ ...DEFAULT_PAYMENT_FILTERS })
    setPaymentApplied({ ...DEFAULT_PAYMENT_FILTERS })
    setPaymentPage(0)
    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete('needsAttention')
    nextParams.delete('pendingRefundObligation')
    setSearchParams(nextParams, { replace: true })
  }

  const handleToggleNeedsAttention = () => {
    const nextValue = !paymentApplied.needsAttention
    setPaymentDraft((prev) => ({ ...prev, needsAttention: nextValue }))
    setPaymentApplied((prev) => ({ ...prev, needsAttention: nextValue }))
    setPaymentPage(0)
    const nextParams = new URLSearchParams(searchParams)
    if (nextValue) {
      nextParams.set('needsAttention', 'true')
    } else {
      nextParams.delete('needsAttention')
    }
    setSearchParams(nextParams, { replace: true })
  }

  const handleTogglePendingRefund = () => {
    const nextValue = !paymentApplied.pendingRefundObligation
    setPaymentDraft((prev) => ({ ...prev, pendingRefundObligation: nextValue }))
    setPaymentApplied((prev) => ({ ...prev, pendingRefundObligation: nextValue }))
    setPaymentPage(0)
    const nextParams = new URLSearchParams(searchParams)
    if (nextValue) {
      nextParams.set('pendingRefundObligation', 'true')
    } else {
      nextParams.delete('pendingRefundObligation')
    }
    setSearchParams(nextParams, { replace: true })
  }

  const handleApplyEventFilters = (e) => {
    e.preventDefault()
    if (
      eventDraft.receivedFrom &&
      eventDraft.receivedTo &&
      eventDraft.receivedFrom > eventDraft.receivedTo
    ) {
      toast.error('Ngày bắt đầu không được lớn hơn ngày kết thúc.')
      return
    }
    if (
      eventDraft.paymentTransactionId &&
      !/^\d+$/.test(eventDraft.paymentTransactionId.trim())
    ) {
      toast.error('Mã giao dịch phải là số nguyên dương.')
      return
    }
    setEventPage(0)
    setEventApplied({ ...eventDraft })
  }

  const handleResetEventFilters = () => {
    setEventDraft({ ...DEFAULT_EVENT_FILTERS })
    setEventApplied({ ...DEFAULT_EVENT_FILTERS })
    setEventPage(0)
  }

  const handleReprocessEvent = async (eventRow) => {
    if (!eventRow?.id || reprocessingEventId !== null) return
    setReprocessingEventId(eventRow.id)
    try {
      const res = await reprocessAdminGatewayEvent(eventRow.id)
      // Hủy GET cũ trước khi cập nhật bằng kết quả POST mới nhất
      listAbortRef.current?.abort()
      const updated = res.data
      if (updated) {
        setEventsData((prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item.id === updated.id ? updated : item
          ),
        }))
      }
      if (updated?.processingStatus === 'NEEDS_REVIEW') {
        toast.error(
          updated.processingError ||
            'Sự kiện vẫn cần kiểm tra tiếp sau khi xử lý lại.'
        )
      } else {
        toast.success(res.message)
      }
      setReloadTick((prev) => prev + 1)
    } catch (error) {
      const apiErr = error?.response?.data
      toast.error(
        apiErr?.message || 'Không thể xử lý lại sự kiện cổng thanh toán.'
      )
      if (error?.response?.status === 409) {
        setReloadTick((prev) => prev + 1)
      }
    } finally {
      setReprocessingEventId(null)
    }
  }

  const hasActivePaymentFilters =
    Boolean(paymentApplied.keyword.trim()) ||
    paymentApplied.kind !== 'ALL' ||
    paymentApplied.status !== 'ALL' ||
    paymentApplied.allocationStatus !== 'ALL' ||
    paymentApplied.refundReason !== 'ALL' ||
    paymentApplied.needsAttention ||
    paymentApplied.pendingRefundObligation ||
    Boolean(paymentApplied.createdFrom) ||
    Boolean(paymentApplied.createdTo)

  const hasActiveEventFilters =
    Boolean(eventApplied.keyword.trim()) ||
    eventApplied.processingStatus !== 'ALL' ||
    eventApplied.eventType !== 'ALL' ||
    Boolean(eventApplied.paymentTransactionId.trim()) ||
    eventApplied.orphanOnly ||
    Boolean(eventApplied.receivedFrom) ||
    Boolean(eventApplied.receivedTo)

  const paymentColumns = [
    {
      key: 'reference',
      title: 'Giao dịch & Đơn hàng',
      render: (row) => (
        <div className="space-y-1 min-w-[200px]">
          <Link
            to={`/admin/payments/${row.id}`}
            className="font-mono text-xs font-semibold text-primary-600 hover:underline break-all block"
          >
            {row.merchantReference}
          </Link>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <Link
              to={`/admin/bookings/${row.bookingId}`}
              className="font-medium text-ink hover:text-primary-600 hover:underline tabular-nums"
            >
              {row.bookingCode}
            </Link>
            <span className="text-neutral-300">·</span>
            <span className="text-neutral-600">
              {PAYMENT_KIND_LABELS[row.kind] || row.kind}
            </span>
          </div>
          <StatusBadge
            status={row.bookingStatus}
            configMap={BOOKING_STATUS_CONFIG}
          />
        </div>
      ),
    },
    {
      key: 'customer',
      title: 'Khách hàng',
      render: (row) => (
        <div className="min-w-[150px]">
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
      key: 'amounts',
      title: 'Số tiền',
      align: 'right',
      render: (row) => (
        <div className="space-y-0.5 tabular-nums min-w-[140px]">
          <p className="text-xs text-neutral-500">
            Yêu cầu:{' '}
            <span className="font-semibold text-ink">
              {formatVndOrUnknown(row.expectedAmountVnd)}
            </span>
          </p>
          <p className="text-xs text-neutral-500">
            Thực thu:{' '}
            <span
              className={
                row.receivedAmountVnd === null || row.receivedAmountVnd === undefined
                  ? 'text-neutral-400'
                  : 'font-semibold text-emerald-700'
              }
            >
              {formatVndOrUnknown(row.receivedAmountVnd)}
            </span>
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      title: 'Trạng thái & Ghi nhận đơn',
      render: (row) => (
        <div className="space-y-1.5 min-w-[155px]">
          <div>
            <StatusBadge
              status={row.status}
              configMap={PAYMENT_STATUS_CONFIG}
            />
          </div>
          <div>
            {row.allocationStatus ? (
              <StatusBadge
                status={row.allocationStatus}
                configMap={PAYMENT_ALLOCATION_CONFIG}
              />
            ) : (
              <span className="text-xs text-neutral-400">Chưa ghi nhận</span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'refund',
      title: 'Nghĩa vụ hoàn',
      align: 'right',
      render: (row) => (
        <div className="space-y-0.5 tabular-nums min-w-[155px]">
          <p className="text-xs text-neutral-500">
            Phải hoàn:{' '}
            <span
              className={
                row.refundDueVnd > 0
                  ? 'font-semibold text-red-600'
                  : 'text-neutral-700'
              }
            >
              {formatVndOrUnknown(row.refundDueVnd)}
            </span>
          </p>
          <p className="text-xs text-neutral-500">
            Đã hoàn:{' '}
            <span className="font-medium text-ink">
              {formatVndOrUnknown(row.refundedAmountVnd)}
            </span>
          </p>
          {row.hasPendingRefund && (
            <p className="text-[11px] font-medium text-amber-700">
              Có lệnh hoàn đang chờ
            </p>
          )}
          {!row.hasPendingRefund &&
            row.refundDueVnd != null &&
            row.refundDueVnd > (row.refundedAmountVnd ?? 0) && (
              <p
                className={`text-[11px] font-medium ${
                  row.refundBankAccountSubmitted
                    ? 'text-emerald-700'
                    : 'text-neutral-500'
                }`}
              >
                {row.refundBankAccountSubmitted
                  ? 'Đã có tài khoản nhận hoàn'
                  : 'Chờ khách gửi tài khoản'}
              </p>
            )}
          {row.refundReason && (
            <p className="text-[11px] text-neutral-500">
              {REFUND_REASON_LABELS[row.refundReason] || row.refundReason}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'createdAt',
      title: 'Tạo lúc',
      render: (row) => (
        <span className="text-xs text-neutral-600 tabular-nums whitespace-nowrap">
          {formatDateTimeVi(row.createdAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      title: 'Thao tác',
      align: 'right',
      render: (row) => (
        <Link to={`/admin/payments/${row.id}`}>
          <Button variant="ghost" size="sm">
            Chi tiết
          </Button>
        </Link>
      ),
    },
  ]

  const eventColumns = [
    {
      key: 'receivedAt',
      title: 'Thời điểm',
      render: (row) => (
        <div className="space-y-0.5 tabular-nums whitespace-nowrap text-xs">
          <p className="font-medium text-ink">{formatDateTimeVi(row.receivedAt)}</p>
          {row.processedAt && (
            <p className="text-neutral-500">
              Xử lý: {formatDateTimeVi(row.processedAt)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'typeAndStatus',
      title: 'Loại & Trạng thái',
      render: (row) => (
        <div className="space-y-1.5 min-w-[130px]">
          <p className="text-xs font-medium text-ink">
            {GATEWAY_EVENT_TYPE_LABELS[row.eventType] || row.eventType}
          </p>
          <StatusBadge
            status={row.processingStatus}
            configMap={GATEWAY_EVENT_STATUS_CONFIG}
          />
        </div>
      ),
    },
    {
      key: 'reference',
      title: 'Tham chiếu & Liên kết',
      render: (row) => (
        <div className="space-y-1 min-w-[200px]">
          <p className="font-mono text-xs font-medium text-ink break-all">
            {row.merchantReference || '—'}
          </p>
          {row.externalReference && (
            <p className="font-mono text-[11px] text-neutral-500 break-all">
              Mã cổng: {row.externalReference}
            </p>
          )}
          <div className="text-xs">
            {row.paymentTransactionId ? (
              <Link
                to={`/admin/payments/${row.paymentTransactionId}`}
                className="font-medium text-primary-600 hover:underline"
              >
                Xem giao dịch liên kết
              </Link>
            ) : row.refundId ? (
              <span className="text-neutral-600">Gắn với lần hoàn tiền</span>
            ) : (
              <span className="text-amber-700 font-medium">
                Chưa khớp giao dịch
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'processingError',
      title: 'Ghi chú xử lý',
      render: (row) => (
        <p className="text-xs text-neutral-700 max-w-xs break-words leading-relaxed">
          {row.processingError || '—'}
        </p>
      ),
    },
    {
      key: 'actions',
      title: 'Thao tác',
      align: 'right',
      render: (row) => {
        const canReprocess =
          row.eventType === 'PAYMENT' && row.processingStatus !== 'APPLIED'
        const isReprocessing = reprocessingEventId === row.id

        return (
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<Eye className="w-3.5 h-3.5" />}
              onClick={() => setSelectedPayloadEvent(row)}
            >
              Bằng chứng
            </Button>
            {canReprocess && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                isLoading={isReprocessing}
                disabled={reprocessingEventId !== null}
                onClick={() => handleReprocessEvent(row)}
              >
                Xử lý lại
              </Button>
            )}
          </div>
        )
      },
    },
  ]

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="font-display text-2xl font-bold text-ink">
          Đối soát giao dịch
        </h1>

        <Button
          type="button"
          variant="secondary"
          size="md"
          leftIcon={<RefreshCw className="w-4 h-4" />}
          onClick={triggerReload}
          disabled={activeTab === 'payments' ? paymentsLoading : eventsLoading}
        >
          Làm mới
        </Button>
      </div>

      {/* Tab chính */}
      <div className="flex flex-wrap items-center gap-2">
        {MAIN_TABS.map((tab) => {
          const isActive = activeTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => handleSwitchTab(tab.key)}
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

        {activeTab === 'payments' && (
          <>
            <button
              type="button"
              onClick={handleToggleNeedsAttention}
              className={`h-9 px-3.5 rounded-md text-xs font-medium transition-colors duration-150 shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                paymentApplied.needsAttention
                  ? 'bg-amber-600 text-white'
                  : 'bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-50 hover:text-ink'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Cần đối soát & kiểm tra</span>
            </button>

            <button
              type="button"
              onClick={handleTogglePendingRefund}
              className={`h-9 px-3.5 rounded-md text-xs font-medium transition-colors duration-150 shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                paymentApplied.pendingRefundObligation
                  ? 'bg-primary-600 text-white'
                  : 'bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-50 hover:text-ink'
              }`}
            >
              <span>Còn nợ hoàn tiền</span>
            </button>
          </>
        )}
      </div>

      {activeTab === 'payments' ? (
        <>
          <form
            onSubmit={handleApplyPaymentFilters}
            className="bg-white border border-neutral-200 rounded-md p-4 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="md:col-span-2">
                <label
                  htmlFor="payment-keyword"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Tìm kiếm
                </label>
                <Input
                  id="payment-keyword"
                  value={paymentDraft.keyword}
                  onChange={(e) =>
                    setPaymentDraft((prev) => ({ ...prev, keyword: e.target.value }))
                  }
                  placeholder="Mã tham chiếu, mã cổng hoặc mã đơn..."
                  leftIcon={<Search className="w-4 h-4" />}
                />
              </div>

              <div>
                <label
                  htmlFor="payment-kind"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Loại khoản thu
                </label>
                <Select
                  id="payment-kind"
                  value={paymentDraft.kind}
                  onChange={(e) =>
                    setPaymentDraft((prev) => ({ ...prev, kind: e.target.value }))
                  }
                >
                  {KIND_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label
                  htmlFor="payment-status"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Trạng thái giao dịch
                </label>
                <Select
                  id="payment-status"
                  value={paymentDraft.status}
                  onChange={(e) =>
                    setPaymentDraft((prev) => ({ ...prev, status: e.target.value }))
                  }
                >
                  {PAYMENT_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label
                  htmlFor="payment-allocation"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Ghi nhận vào đơn
                </label>
                <Select
                  id="payment-allocation"
                  value={paymentDraft.allocationStatus}
                  onChange={(e) =>
                    setPaymentDraft((prev) => ({
                      ...prev,
                      allocationStatus: e.target.value,
                    }))
                  }
                >
                  {ALLOCATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label
                  htmlFor="payment-refund-reason"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Lý do phát sinh hoàn
                </label>
                <Select
                  id="payment-refund-reason"
                  value={paymentDraft.refundReason}
                  onChange={(e) =>
                    setPaymentDraft((prev) => ({
                      ...prev,
                      refundReason: e.target.value,
                    }))
                  }
                >
                  {REFUND_REASON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label
                  htmlFor="payment-created-from"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Từ ngày
                </label>
                <Input
                  id="payment-created-from"
                  type="date"
                  max={paymentDraft.createdTo || undefined}
                  value={paymentDraft.createdFrom}
                  onChange={(e) =>
                    setPaymentDraft((prev) => ({
                      ...prev,
                      createdFrom: e.target.value,
                    }))
                  }
                  leftIcon={<Calendar className="w-4 h-4" />}
                />
              </div>

              <div>
                <label
                  htmlFor="payment-created-to"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Đến ngày
                </label>
                <Input
                  id="payment-created-to"
                  type="date"
                  min={paymentDraft.createdFrom || undefined}
                  value={paymentDraft.createdTo}
                  onChange={(e) =>
                    setPaymentDraft((prev) => ({
                      ...prev,
                      createdTo: e.target.value,
                    }))
                  }
                  leftIcon={<Calendar className="w-4 h-4" />}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {hasActivePaymentFilters && (
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={handleResetPaymentFilters}
                >
                  Đặt lại
                </Button>
              )}
              <Button type="submit" variant="primary" size="md">
                Áp dụng bộ lọc
              </Button>
            </div>
          </form>

          <DataTable
            columns={paymentColumns}
            data={paymentsData.items}
            rowKey="id"
            isLoading={paymentsLoading}
            error={paymentsError}
            onRetry={triggerReload}
            emptyTitle="Không tìm thấy giao dịch phù hợp"
            emptyDescription="Thử thay đổi điều kiện lọc hoặc khoảng thời gian."
            pagination={
              paymentsData.totalElements > 0
                ? {
                    page: paymentsData.page,
                    size: paymentsData.size,
                    totalElements: paymentsData.totalElements,
                    totalPages: Math.max(1, paymentsData.totalPages),
                  }
                : null
            }
            onPageChange={(nextPage) => setPaymentPage(nextPage)}
          />
        </>
      ) : (
        <>
          <form
            onSubmit={handleApplyEventFilters}
            className="bg-white border border-neutral-200 rounded-md p-4 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="md:col-span-2">
                <label
                  htmlFor="event-keyword"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Tìm kiếm
                </label>
                <Input
                  id="event-keyword"
                  value={eventDraft.keyword}
                  onChange={(e) =>
                    setEventDraft((prev) => ({ ...prev, keyword: e.target.value }))
                  }
                  placeholder="Mã tham chiếu, mã cổng hoặc khóa sự kiện..."
                  leftIcon={<Search className="w-4 h-4" />}
                />
              </div>

              <div>
                <label
                  htmlFor="event-processing-status"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Trạng thái xử lý
                </label>
                <Select
                  id="event-processing-status"
                  value={eventDraft.processingStatus}
                  onChange={(e) =>
                    setEventDraft((prev) => ({
                      ...prev,
                      processingStatus: e.target.value,
                    }))
                  }
                >
                  {EVENT_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label
                  htmlFor="event-type"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Loại sự kiện
                </label>
                <Select
                  id="event-type"
                  value={eventDraft.eventType}
                  onChange={(e) =>
                    setEventDraft((prev) => ({ ...prev, eventType: e.target.value }))
                  }
                >
                  {EVENT_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label
                  htmlFor="event-payment-id"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Mã số giao dịch
                </label>
                <Input
                  id="event-payment-id"
                  type="text"
                  inputMode="numeric"
                  disabled={eventDraft.orphanOnly}
                  value={eventDraft.paymentTransactionId}
                  onChange={(e) =>
                    setEventDraft((prev) => ({
                      ...prev,
                      paymentTransactionId: e.target.value,
                      orphanOnly: e.target.value.trim() ? false : prev.orphanOnly,
                    }))
                  }
                  placeholder="Nhập số mã giao dịch..."
                />
              </div>

              <div>
                <label
                  htmlFor="event-received-from"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Nhận từ ngày
                </label>
                <Input
                  id="event-received-from"
                  type="date"
                  max={eventDraft.receivedTo || undefined}
                  value={eventDraft.receivedFrom}
                  onChange={(e) =>
                    setEventDraft((prev) => ({
                      ...prev,
                      receivedFrom: e.target.value,
                    }))
                  }
                  leftIcon={<Calendar className="w-4 h-4" />}
                />
              </div>

              <div>
                <label
                  htmlFor="event-received-to"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Nhận đến ngày
                </label>
                <Input
                  id="event-received-to"
                  type="date"
                  min={eventDraft.receivedFrom || undefined}
                  value={eventDraft.receivedTo}
                  onChange={(e) =>
                    setEventDraft((prev) => ({
                      ...prev,
                      receivedTo: e.target.value,
                    }))
                  }
                  leftIcon={<Calendar className="w-4 h-4" />}
                />
              </div>

              <div className="flex items-end">
                <label className="inline-flex items-center gap-2 h-10 text-sm text-neutral-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={eventDraft.orphanOnly}
                    onChange={(e) => {
                      const checked = e.target.checked
                      setEventDraft((prev) => ({
                        ...prev,
                        orphanOnly: checked,
                        paymentTransactionId: checked
                          ? ''
                          : prev.paymentTransactionId,
                      }))
                    }}
                    className="w-4 h-4 rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
                  />
                  <span>Chưa khớp giao dịch</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {hasActiveEventFilters && (
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={handleResetEventFilters}
                >
                  Đặt lại
                </Button>
              )}
              <Button type="submit" variant="primary" size="md">
                Áp dụng bộ lọc
              </Button>
            </div>
          </form>

          <DataTable
            columns={eventColumns}
            data={eventsData.items}
            rowKey="id"
            isLoading={eventsLoading}
            error={eventsError}
            onRetry={triggerReload}
            emptyTitle="Chưa có sự kiện nào phù hợp"
            emptyDescription="Thử thay đổi bộ lọc trạng thái hoặc khoảng thời gian nhận."
            pagination={
              eventsData.totalElements > 0
                ? {
                    page: eventsData.page,
                    size: eventsData.size,
                    totalElements: eventsData.totalElements,
                    totalPages: Math.max(1, eventsData.totalPages),
                  }
                : null
            }
            onPageChange={(nextPage) => setEventPage(nextPage)}
          />
        </>
      )}

      <GatewayEventPayloadModal
        event={selectedPayloadEvent}
        onClose={() => setSelectedPayloadEvent(null)}
      />
    </div>
  )
}

export default AdminPaymentsPage
