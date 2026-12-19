import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import {
  AlertCircle, ArrowLeftRight, ArrowRight, ArrowUpRight, CalendarCheck,
  ChevronRight, CircleCheck, Clock3, ClockAlert, Download, MessageCircleMore,
  RotateCcw, UserRoundCheck, Wallet,
} from 'lucide-react'
import { useAdminDashboard } from '../../features/admin/dashboard/useAdminDashboard'
import { AdminPageHeading, DashboardLayout } from '../../features/admin/dashboard/DashboardNav'
import { DashboardDrawer } from '../../features/admin/dashboard/DashboardDrawer'
import { PeriodPicker } from '../../features/admin/dashboard/PeriodPicker'
import { money, presetRange, statuses, statusLabel } from '../../features/admin/dashboard/dashboard'

function Amount({ value }) {
  return value === undefined ? <span aria-hidden="true" className="ov-skeleton" /> : money(value)
}

function LoadingRows({ count, task = false }) {
  return Array.from({ length: count }, (_, index) => (
    <div key={index} className="ov-row ov-loading-row" aria-hidden="true">
      {task && <span className="ov-tile" />}
      <span className="ov-loading-label">
        <span className="ov-skeleton" />
        {task && <small><span className="ov-skeleton" /></small>}
      </span>
      <span className="ov-skeleton" />
    </div>
  ))
}

function CashFlow({ data, show }) {
  const { collectedVnd, refundedVnd } = data ?? {}
  const largeAmounts = Math.max(collectedVnd, refundedVnd) >= 100_000_000
  return (
    <section className={'ov-card ov-cash' + (largeAmounts ? ' ov-large' : '')}>
      <div className="ov-cap">
        <h2>Dòng tiền</h2>
        <Link className="ov-link" to="/admin/payments">Giao dịch <ArrowRight /></Link>
      </div>
      <div className="ov-net">
        <span>Thực thu sau hoàn tiền</span>
        <strong><Amount value={data && collectedVnd - refundedVnd} /></strong>
      </div>
      <div className="ov-breakdown">
        <button onClick={() => show('received')}>
          <span><ArrowLeftRight /> Khách đã trả</span>
          <b><Amount value={collectedVnd} /></b>
        </button>
        <button onClick={() => show('returned')}>
          <span><RotateCcw /> Đã hoàn</span>
          <b><Amount value={refundedVnd} /></b>
        </button>
      </div>
    </section>
  )
}

function Tasks({ data, pending, show }) {
  const { customerOwedOverdueVnd: overdue, providerOutstandingVnd: balance, needsReviewCount } = data ?? {}
  const refunds = pending?.refunds
  const rows = [
    overdue > 0 && {
      label: 'Khoản quá hạn', hint: 'Khách còn nợ', view: 'debt', icon: ClockAlert,
      value: money(overdue), warning: true,
    },
    balance < 0 && {
      label: 'Chi vượt số đã chốt', hint: 'Cần kiểm tra chi trả', view: 'debt', icon: Wallet,
      value: money(-balance), warning: true,
    },
    needsReviewCount > 0 && {
      label: 'Cần đối soát', hint: 'Đơn tạm giữ hoặc giao dịch cần xác minh',
      view: 'attention', icon: AlertCircle, value: needsReviewCount,
    },
    refunds?.count > 0 && {
      label: 'Yêu cầu hoàn tiền', hint: 'Chờ chuyển khoản', view: 'pending-refunds', icon: RotateCcw,
      value: refunds.amountVnd == null ? refunds.count + ' phiếu' : money(refunds.amountVnd),
    },
    pending?.applications > 0 && {
      label: 'Hồ sơ nhà cung cấp', hint: 'Chờ xét duyệt', view: 'provider-applications',
      icon: UserRoundCheck, value: pending.applications,
    },
    pending?.complaints > 0 && {
      label: 'Khiếu nại mới', hint: 'Chưa tiếp nhận', view: 'complaints',
      icon: MessageCircleMore, value: pending.complaints,
    },
  ].filter(Boolean)
  const partial = pending && Object.values(pending).includes(null)
  return (
    <section className="ov-card ov-tasks">
      <div className="ov-cap">
        <h2>Cần xử lý</h2>
        <span className="ov-now"><Clock3 /> Hiện tại</span>
      </div>
      <div className="ov-work" aria-busy={!data || !pending}>
        {!data && <LoadingRows task count={1} />}
        {rows.map(({ value, label, hint, view, icon: Icon, warning }) => (
          <button className="ov-row" key={label} onClick={() => show(view)}>
            <span className={'ov-tile' + (warning ? ' ov-warn' : '')}><Icon size={18} /></span>
            <span>{label}<small>{hint}</small></span>
            <b className={warning ? 'ov-red' : ''}>{value}</b>
            <ChevronRight />
          </button>
        ))}
        {!pending && <LoadingRows task count={3} />}
        {partial && <p role="status" className="ov-note">Một số mục chưa tải được. Mở menu để kiểm tra từng mục.</p>}
        {data && pending && !partial && !rows.length && (
          <p className="ov-empty"><CircleCheck /> Không có việc đang chờ xử lý</p>
        )}
      </div>
      <button className="ov-link" disabled={!data} onClick={() => show('debt')}>Xem công nợ hiện tại <ArrowRight /></button>
    </section>
  )
}

function Bookings({ counts, show }) {
  const rows = statuses.filter(key => counts?.[key] > 0)
  const total = rows.reduce((sum, key) => sum + Number(counts[key]), 0)
  const largest = Math.max(...rows.map(key => counts[key]))
  return (
    <section className="ov-card ov-orders">
      <div className="ov-cap">
        <h2>Đơn đặt lịch {counts && <span>{total}</span>}</h2>
        <Link className="ov-link" to="/admin/bookings">Tất cả đơn <ArrowRight /></Link>
      </div>
      {!counts && <LoadingRows count={5} />}
      {counts && !rows.length && <p className="ov-empty"><CalendarCheck /> Không có đơn tạo trong kỳ này</p>}
      {rows.map(key => (
        <button className="ov-row" key={key} onClick={() => show('bookings', key)}>
          <span>{statusLabel(key)}</span>
          {rows.length > 1 && (
            <span className="ov-track" aria-hidden="true">
              <span className={'ov-bar ov-' + key} style={{ width: (counts[key] / largest) * 100 + '%' }} />
            </span>
          )}
          <b>{counts[key]}</b>
          <ChevronRight />
        </button>
      ))}
    </section>
  )
}

function Settlement({ data, show }) {
  return (
    <section className="ov-card ov-settlement">
      <div className="ov-cap">
        <h2>Đối soát và chi trả</h2>
        <button className="ov-link" disabled={!data} aria-label="Chi tiết đối soát" onClick={() => show('attention')}><ArrowUpRight /></button>
      </div>
      <button className="ov-row" onClick={() => show('completed')}>
        Giá trị đơn hoàn thành <b><Amount value={data?.completedValueVnd} /></b>
      </button>
      <button className="ov-row" disabled={!data} onClick={() => show('attention')}>
        Hoa hồng Nestify <b><Amount value={data?.platformFeeVnd} /></b>
      </button>
      <button className="ov-row" disabled={!data} onClick={() => show('attention')}>
        Phần đối tác đã chốt <b><Amount value={data?.providerDueVnd} /></b>
      </button>
      <button className="ov-row" onClick={() => show('paid')}>
        Đã chi cho đối tác <b><Amount value={data?.providerPaidVnd} /></b>
      </button>
      <button className="ov-balance" disabled={!data} onClick={() => show('debt')}>
        Còn phải chi hiện tại <ChevronRight />
        <b className={data?.providerOutstandingVnd < 0 ? 'ov-red' : ''}><Amount value={data?.providerOutstandingVnd} /></b>
      </button>
    </section>
  )
}

export function AdminDashboardPage() {
  const { pending } = useOutletContext()
  const [range, setRange] = useState(() => presetRange('ALL'))
  const [view, setView] = useState(null)
  const { data, isFetching, isError, refetch } = useAdminDashboard(range)
  const status = isFetching && <span role="status">{data ? 'Đang cập nhật…' : 'Đang tải số liệu…'}</span>

  function applyRange(next) {
    if (next.from === range.from && next.to === range.to) refetch({ cancelRefetch: false })
    setRange(next)
  }

  function show(key, status) {
    setView({ key, status })
  }

  return (
    <DashboardLayout show={show}>
      <AdminPageHeading title="Tổng quan" updatedAt={data?.generatedAt} status={status}>
        <div className="ov-actions">
          <PeriodPicker range={range} onApply={applyRange} />
          <button className="ov-btn ov-primary" aria-label="Xuất báo cáo" title="Xuất báo cáo" onClick={() => show('reports')}>
            <Download size={17} /><span>Xuất báo cáo</span>
          </button>
        </div>
      </AdminPageHeading>
      {!isFetching && (isError || !data) ? (
        <div className="ov-card ov-empty" role="alert">
          Không thể tải tổng quan.
          <button className="ov-link" onClick={() => refetch()}>Thử lại</button>
        </div>
      ) : (
        <div className="ov-grid">
          <CashFlow data={data} show={show} />
          <Tasks data={data} pending={pending} show={show} />
          <Bookings counts={data?.bookingsByStatus} show={show} />
          <Settlement data={data} show={show} />
        </div>
      )}
      {view && (
        <DashboardDrawer view={view} range={range} data={data}
          onClose={() => setView(null)} />
      )}
    </DashboardLayout>
  )
}

export default AdminDashboardPage
