import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download } from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getCompletedBookingsReport,
  exportCompletedBookingsCsv,
  getMoneyTransactionsReport,
  exportMoneyTransactionsCsv,
} from '../../features/admin/operationsApi'
import {
  SETTLEMENT_STATUS,
  SETTLEMENT_STATUS_CONFIG,
} from '../../constants/status'
import { DataTable } from '../../components/ui/DataTable'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Button } from '../../components/ui/Button'
import { DateInputVi } from '../../components/ui/DateInputVi'
import { Select } from '../../components/ui/Select'
import { formatDateTimeVi } from '../../lib/date'

const PAGE_SIZE = 15

const REPORT_TABS = [
  { key: 'COMPLETED_BOOKINGS', label: 'Đơn hoàn thành' },
  { key: 'MONEY_TRANSACTIONS', label: 'Giao dịch dòng tiền' },
]

const MONEY_TYPE_LABELS = {
  PAYMENT: 'Khách thanh toán',
  REFUND: 'Hoàn tiền khách',
  PAYOUT: 'Chi trả nhà cung cấp',
}

const MONEY_DETAIL_LABELS = {
  DEPOSIT: 'Đặt cọc',
  BALANCE: 'Phần còn lại',
  REFUND: 'Hoàn tiền',
  PAYOUT: 'Chi trả',
}

const formatVnd = (amount) =>
  amount === null || amount === undefined
    ? '—'
    : new Intl.NumberFormat('vi-VN').format(Number(amount)) + ' đ'

const triggerBlobDownload = (blob, filename) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export const AdminReportsPage = () => {
  const [activeTab, setActiveTab] = useState('COMPLETED_BOOKINGS')
  const [fromInput, setFromInput] = useState('')
  const [toInput, setToInput] = useState('')
  const [settlementStatus, setSettlementStatus] = useState('ALL')
  const [moneyType, setMoneyType] = useState('ALL')
  const [appliedFilters, setAppliedFilters] = useState({
    from: '',
    to: '',
    settlementStatus: 'ALL',
    moneyType: 'ALL',
  })
  const [currentPage, setCurrentPage] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)

  const [reportData, setReportData] = useState({
    rows: {
      items: [],
      page: 0,
      size: PAGE_SIZE,
      totalElements: 0,
      totalPages: 1,
    },
    totals: {},
  })
  const [isLoading, setIsLoading] = useState(true)
  const [isExporting, setIsExporting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const triggerReload = () => {
    setIsLoading(true)
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    let isMounted = true
    const fetchReport = async () => {
      try {
        const res =
          activeTab === 'COMPLETED_BOOKINGS'
            ? await getCompletedBookingsReport({
                from: appliedFilters.from || undefined,
                to: appliedFilters.to || undefined,
                settlementStatus: appliedFilters.settlementStatus,
                page: currentPage,
                size: PAGE_SIZE,
              })
            : await getMoneyTransactionsReport({
                from: appliedFilters.from || undefined,
                to: appliedFilters.to || undefined,
                type: appliedFilters.moneyType,
                page: currentPage,
                size: PAGE_SIZE,
              })
        if (!isMounted) return
        setReportData({
          rows: res?.rows || {
            items: [],
            page: currentPage,
            size: PAGE_SIZE,
            totalElements: 0,
            totalPages: 1,
          },
          totals: res?.totals || {},
        })
        setErrorMessage('')
      } catch (error) {
        if (!isMounted) return
        setErrorMessage(
          error?.response?.data?.message || 'Không thể tải dữ liệu báo cáo.'
        )
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    fetchReport()
    return () => {
      isMounted = false
    }
  }, [activeTab, appliedFilters, currentPage, reloadTick])

  const handleApplyFilter = (e) => {
    e.preventDefault()
    if (fromInput && toInput && fromInput > toInput) {
      toast.error('Ngày bắt đầu không được lớn hơn ngày kết thúc.')
      return
    }
    setIsLoading(true)
    setErrorMessage('')
    setCurrentPage(0)
    setAppliedFilters({
      from: fromInput,
      to: toInput,
      settlementStatus,
      moneyType,
    })
  }

  const handleExportCsv = async () => {
    setIsExporting(true)
    try {
      const { blob, filename } =
        activeTab === 'COMPLETED_BOOKINGS'
          ? await exportCompletedBookingsCsv({
              from: appliedFilters.from || undefined,
              to: appliedFilters.to || undefined,
              settlementStatus: appliedFilters.settlementStatus,
            })
          : await exportMoneyTransactionsCsv({
              from: appliedFilters.from || undefined,
              to: appliedFilters.to || undefined,
              type: appliedFilters.moneyType,
            })
      triggerBlobDownload(blob, filename)
      toast.success('Đã xuất tệp báo cáo CSV.')
    } catch (error) {
      toast.error(
        error?.response?.data?.message || 'Không thể xuất tệp báo cáo CSV.'
      )
    } finally {
      setIsExporting(false)
    }
  }

  const completedColumns = [
    {
      key: 'bookingCode',
      title: 'Mã đơn',
      render: (row) => (
        <Link
          to={`/admin/bookings/${row.bookingId}`}
          className="font-semibold text-primary-600 hover:underline tabular-nums"
        >
          {row.bookingCode}
        </Link>
      ),
    },
    {
      key: 'completedAt',
      title: 'Hoàn thành lúc',
      render: (row) => (
        <span className="text-xs text-neutral-600 tabular-nums whitespace-nowrap">
          {formatDateTimeVi(row.completedAt)}
        </span>
      ),
    },
    {
      key: 'providerName',
      title: 'Nhà cung cấp',
      render: (row) => (
        <span className="font-medium text-ink">{row.providerName || '—'}</span>
      ),
    },
    {
      key: 'serviceTitle',
      title: 'Dịch vụ',
      render: (row) => (
        <span className="text-neutral-700 line-clamp-1 max-w-[220px]">
          {row.serviceTitle || '—'}
        </span>
      ),
    },
    {
      key: 'totalAmountVnd',
      title: 'Giá trị đơn',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-ink tabular-nums whitespace-nowrap">
          {formatVnd(row.totalAmountVnd)}
        </span>
      ),
    },
    {
      key: 'platformFeeVnd',
      title: 'Hoa hồng',
      align: 'right',
      render: (row) => (
        <span className="tabular-nums text-neutral-700 whitespace-nowrap">
          {formatVnd(row.platformFeeVnd)}
        </span>
      ),
    },
    {
      key: 'providerDueVnd',
      title: 'Phần NCC',
      align: 'right',
      render: (row) => (
        <span className="tabular-nums text-neutral-700 whitespace-nowrap">
          {formatVnd(row.providerDueVnd)}
        </span>
      ),
    },
    {
      key: 'settlementStatus',
      title: 'Đối soát',
      render: (row) =>
        row.settlementStatus ? (
          <StatusBadge
            status={row.settlementStatus}
            configMap={SETTLEMENT_STATUS_CONFIG}
          />
        ) : (
          <span className="text-xs text-neutral-400">—</span>
        ),
    },
  ]

  const moneyColumns = [
    {
      key: 'type',
      title: 'Loại giao dịch',
      render: (row) => (
        <span className="font-semibold text-ink">
          {MONEY_TYPE_LABELS[row.type] || row.type}
        </span>
      ),
    },
    {
      key: 'detail',
      title: 'Chi tiết',
      render: (row) => (
        <span className="text-neutral-700">
          {MONEY_DETAIL_LABELS[row.detail] || row.detail || '—'}
        </span>
      ),
    },
    {
      key: 'bookingId',
      title: 'Đơn hàng',
      render: (row) =>
        row.bookingId ? (
          <Link
            to={`/admin/bookings/${row.bookingId}`}
            className="text-primary-600 font-medium hover:underline tabular-nums"
          >
            Xem đơn #{row.bookingId}
          </Link>
        ) : (
          <span className="text-neutral-400">—</span>
        ),
    },
    {
      key: 'reference',
      title: 'Mã tham chiếu',
      render: (row) => (
        <span className="text-xs text-neutral-600 tabular-nums">
          {row.reference || '—'}
        </span>
      ),
    },
    {
      key: 'amountVnd',
      title: 'Số tiền',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-ink tabular-nums whitespace-nowrap">
          {formatVnd(row.amountVnd)}
        </span>
      ),
    },
    {
      key: 'occurredAt',
      title: 'Thời điểm',
      render: (row) => (
        <span className="text-xs text-neutral-600 tabular-nums whitespace-nowrap">
          {formatDateTimeVi(row.occurredAt)}
        </span>
      ),
    },
  ]

  const totals = reportData.totals || {}

  return (
    <div className="max-w-7xl mx-auto space-y-6 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 nestify-section-enter">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
            Báo cáo & Xuất dữ liệu
          </h1>
          <p className="text-sm text-neutral-500 mt-1">
            Tổng hợp doanh thu đơn hoàn thành, giao dịch dòng tiền và xuất tệp CSV phục vụ đối soát.
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          size="md"
          leftIcon={<Download className="w-4 h-4" />}
          isLoading={isExporting}
          onClick={handleExportCsv}
        >
          Xuất CSV
        </Button>
      </div>

      {/* Bộ lọc */}
      <div className="nestify-card nestify-section-enter p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {REPORT_TABS.map((tab) => {
            const active = activeTab === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setIsLoading(true)
                  setErrorMessage('')
                  setActiveTab(tab.key)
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
          onSubmit={handleApplyFilter}
          className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className="md:col-span-3">
            <label
              htmlFor="report-from"
              className="block text-xs font-semibold text-neutral-600 mb-1.5"
            >
              Từ ngày
            </label>
            <DateInputVi
              id="report-from"
              max={toInput || undefined}
              value={fromInput}
              onChange={(nextIso) => setFromInput(nextIso)}
              placeholder="dd/mm/yyyy"
            />
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="report-to"
              className="block text-xs font-semibold text-neutral-600 mb-1.5"
            >
              Đến ngày
            </label>
            <DateInputVi
              id="report-to"
              min={fromInput || undefined}
              value={toInput}
              onChange={(nextIso) => setToInput(nextIso)}
              placeholder="dd/mm/yyyy"
            />
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="report-subfilter"
              className="block text-xs font-semibold text-neutral-600 mb-1.5"
            >
              {activeTab === 'COMPLETED_BOOKINGS'
                ? 'Trạng thái đối soát'
                : 'Loại giao dịch'}
            </label>
            {activeTab === 'COMPLETED_BOOKINGS' ? (
              <Select
                id="report-subfilter"
                value={settlementStatus}
                onChange={(e) => setSettlementStatus(e.target.value)}
              >
                <option value="ALL">Tất cả đối soát</option>
                <option value={SETTLEMENT_STATUS.DRAFT}>Chờ đối soát</option>
                <option value={SETTLEMENT_STATUS.ON_HOLD}>
                  Tạm giữ đối soát
                </option>
                <option value={SETTLEMENT_STATUS.FINALIZED}>
                  Đã chốt đối soát
                </option>
              </Select>
            ) : (
              <Select
                id="report-subfilter"
                value={moneyType}
                onChange={(e) => setMoneyType(e.target.value)}
              >
                <option value="ALL">Tất cả giao dịch</option>
                <option value="PAYMENT">Khách thanh toán</option>
                <option value="REFUND">Hoàn tiền khách</option>
                <option value="PAYOUT">Chi trả nhà cung cấp</option>
              </Select>
            )}
          </div>

          <div className="md:col-span-2">
            <Button type="submit" variant="primary" size="md" fullWidth>
              Áp dụng
            </Button>
          </div>
        </form>
      </div>

      {/* Tổng hợp toàn kỳ — thanh 4 cột đồng nhất */}
      {!errorMessage && (
        <section className="nestify-card nestify-section-enter overflow-hidden">
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#edf3fc]">
            {activeTab === 'COMPLETED_BOOKINGS' ? (
              <>
                <div className="p-5 sm:p-6">
                  <p className="text-xs font-medium text-neutral-500">Số đơn hoàn thành</p>
                  <p className="font-display text-2xl font-bold text-ink mt-1.5 tabular-nums">
                    {totals.count ?? 0}
                  </p>
                </div>
                <div className="p-5 sm:p-6">
                  <p className="text-xs font-medium text-neutral-500">Tổng giá trị đơn</p>
                  <p className="font-display text-2xl font-bold text-ink mt-1.5 tabular-nums">
                    {formatVnd(totals.totalAmountVnd ?? 0)}
                  </p>
                </div>
                <div className="p-5 sm:p-6">
                  <p className="text-xs font-medium text-neutral-500">Tổng hoa hồng</p>
                  <p className="font-display text-2xl font-bold text-primary-700 mt-1.5 tabular-nums">
                    {formatVnd(totals.platformFeeVnd ?? 0)}
                  </p>
                </div>
                <div className="p-5 sm:p-6">
                  <p className="text-xs font-medium text-neutral-500">Tổng phần NCC</p>
                  <p className="font-display text-2xl font-bold text-ink mt-1.5 tabular-nums">
                    {formatVnd(totals.providerDueVnd ?? 0)}
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="p-5 sm:p-6">
                  <p className="text-xs font-medium text-neutral-500">Số giao dịch</p>
                  <p className="font-display text-2xl font-bold text-ink mt-1.5 tabular-nums">
                    {totals.count ?? 0}
                  </p>
                </div>
                <div className="p-5 sm:p-6">
                  <p className="text-xs font-medium text-neutral-500">Tổng khách trả</p>
                  <p className="font-display text-2xl font-bold text-ink mt-1.5 tabular-nums">
                    {formatVnd(totals.collectedVnd ?? 0)}
                  </p>
                </div>
                <div className="p-5 sm:p-6">
                  <p className="text-xs font-medium text-neutral-500">Tổng đã hoàn</p>
                  <p className="font-display text-2xl font-bold text-ink mt-1.5 tabular-nums">
                    {formatVnd(totals.refundedVnd ?? 0)}
                  </p>
                </div>
                <div className="p-5 sm:p-6">
                  <p className="text-xs font-medium text-neutral-500">Tổng đã chi NCC</p>
                  <p className="font-display text-2xl font-bold text-primary-700 mt-1.5 tabular-nums">
                    {formatVnd(totals.paidVnd ?? 0)}
                  </p>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      <div className="nestify-section-enter" style={{ animationDelay: '50ms' }}>
        <DataTable
          columns={
            activeTab === 'COMPLETED_BOOKINGS' ? completedColumns : moneyColumns
          }
          data={reportData.rows.items}
          isLoading={isLoading}
          error={errorMessage}
          onRetry={triggerReload}
          emptyTitle="Chưa có dữ liệu báo cáo trong kỳ đã chọn"
          emptyDescription="Thử mở rộng khoảng ngày hoặc thay đổi điều kiện lọc."
          pagination={reportData.rows}
          onPageChange={(nextPage) => {
            setIsLoading(true)
            setCurrentPage(nextPage)
          }}
        />
      </div>
    </div>
  )
}

export default AdminReportsPage
