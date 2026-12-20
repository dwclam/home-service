import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, FileBarChart2, RefreshCw } from 'lucide-react'
import { AdminPageHeading, DashboardLayout } from '../../features/admin/dashboard/DashboardNav'
import { DashboardDrawer } from '../../features/admin/dashboard/DashboardDrawer'
import { money } from '../../features/admin/dashboard/dashboard'
import { allTime } from '../../features/admin/payments/paymentList'
import { ReportToolbar } from '../../features/admin/reports/ReportToolbar'
import { ReportTable } from '../../features/admin/reports/ReportTable'
import { ReportExport, ReportHelp } from '../../features/admin/reports/ReportDialogs'
import { bookings, defaultSize, initialFilters, reportParams } from '../../features/admin/reports/reports'
import '../../features/admin/bookings/bookings.css'
import '../../features/admin/payments/payments.css'
import '../../features/admin/payments/detail/paymentDetail.css'
import '../../features/admin/reports/reports.css'

function ReportTotals({ report, totals }) {
  return (
    <dl className="report-totals" aria-live="polite">
      {Object.entries(report.metrics).map(([key, label]) => (
        <div key={key}>
          <dt>{label}</dt>
          <dd className="font-display font-bold text-ink">
            {key === 'count' ? totals?.count?.toLocaleString('vi-VN') ?? '—' : money(totals?.[key])}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function AdminReportsPage() {
  const [report, setReport] = useState(bookings)
  const [filters, setFilters] = useState(initialFilters)
  const [pagination, setPagination] = useState({ page: 0, size: defaultSize })
  const [dialog, setDialog] = useState(null)
  const [view, setView] = useState(null)
  const params = reportParams(report, filters)
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['admin', 'reports', report.key, params, pagination],
    queryFn: ({ signal }) => report.load({ ...params, ...pagination }, { signal }),
    staleTime: 0,
    gcTime: 0,
  })
  const rows = data?.rows

  function changePage(patch = {}) {
    setPagination(current => ({ ...current, page: 0, ...patch }))
  }

  function changeFilters(patch) {
    setFilters(current => ({ ...current, ...patch }))
    changePage()
  }

  function switchReport(next) {
    setDialog(null)
    if (next !== report) {
      setReport(next)
      changePage()
    }
  }

  function reset(range = initialFilters().range) {
    changeFilters(report === bookings ? { range, settlementStatus: 'ALL', provider: null } : { range, type: 'ALL' })
  }

  return (
    <DashboardLayout show={key => setView({ key })}>
      <div className="bk-page pay-page report-page">
        <AdminPageHeading title="Báo cáo" status={report.basis}>
          <div className="report-actions">
            <button className="ov-btn" aria-label="Làm mới" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCw size={16} className={isFetching ? 'animate-spin' : ''} /><span>Làm mới</span>
            </button>
            <button className="ov-btn ov-primary" aria-haspopup="dialog" disabled={isFetching || !!error || !rows?.totalElements}
              onClick={() => setDialog('export')}>
              <Download size={16} />Xuất CSV
            </button>
          </div>
        </AdminPageHeading>
        <div className="bk-list">
          <ReportToolbar report={report} filters={filters} onSwitch={switchReport}
            onChange={changeFilters} onReset={() => reset()} onHelp={() => setDialog('help')} />
          <ReportTotals report={report} totals={error ? null : data?.totals} />
          {isPending ? (
            <div className="ov-empty" role="status">Đang tải báo cáo…</div>
          ) : error ? (
            <div className="ov-empty" role="alert">
              {error.response?.data?.message || 'Không thể tải dữ liệu báo cáo.'}
              <button className="ov-link" disabled={isFetching} onClick={() => refetch()}>Thử lại</button>
            </div>
          ) : rows?.items.length ? (
            <ReportTable key={JSON.stringify([report.key, params, pagination])}
              report={report} rows={rows} onChange={changePage} />
          ) : (
            <div className="ov-empty" role="status">
              <FileBarChart2 size={30} />
              <strong>Không có {report === bookings ? 'đơn hoàn thành' : 'giao dịch'} phù hợp</strong>
              {pagination.page > 0
                ? <button className="ov-link" onClick={() => changePage()}>Về trang đầu</button>
                : <button className="ov-link" onClick={() => reset(allTime)}>Xóa bộ lọc</button>}
            </div>
          )}
        </div>
        {dialog === 'help' && <ReportHelp report={report} onSwitch={switchReport} onClose={() => setDialog(null)} />}
        {dialog === 'export' && rows && (
          <ReportExport report={report} params={params} provider={filters.provider}
            count={rows.totalElements} onClose={() => setDialog(null)} />
        )}
      </div>
      {view && <DashboardDrawer view={view} range={allTime} onClose={() => setView(null)} />}
    </DashboardLayout>
  )
}

export default AdminReportsPage
