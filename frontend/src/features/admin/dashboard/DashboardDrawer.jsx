import { useEffect, useRef, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { ArrowRight, ChevronLeft, ChevronRight, Download, FileText, X } from 'lucide-react'
import { exportCompletedBookingsCsv, exportMoneyTransactionsCsv } from '../operationsApi'
import { money, rangeLabel, statuses, statusLabel } from './dashboard'
import { previews } from './previews'

function Preview({ config, range, status, page, changePage }) {
  const [result, setResult] = useState(null)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    config.load({ page, size: 8 }, range, status).then(data => {
      if (active) setResult(Array.isArray(data?.items) ? data : { error: true })
    }).catch(() => {
      if (active) setResult({ error: true })
    })
    return () => { active = false }
  }, [config, page, range, status, retry])

  if (!result) return <p role="status">Đang tải…</p>
  if (result.error) return (
    <div role="alert">Không thể tải danh sách.
      <button className="ov-link" onClick={() => { setResult(null); setRetry(retry + 1) }}>Thử lại</button>
    </div>
  )
  if (!result.items.length) return <p className="ov-note">Không có dữ liệu phù hợp.</p>
  return (
    <>
      {result.items.map(r => {
        const { title, detail, value, to } = config.row(r)
        const line = (
          <>
            <span>{title}{detail && <small>{detail}</small>}</span>
            {value != null && <b>{value}</b>}
            {to && <ChevronRight />}
          </>
        )
        const key = (r.type || '') + ':' + (r.id ?? r.bookingId)
        return to
          ? <Link className="ov-row" key={key} to={to}>{line}</Link>
          : <div className="ov-row" key={key}>{line}</div>
      })}
      {result.totalPages > 1 && (
        <div className="ov-paging">
          <button aria-label="Trang trước" disabled={page === 0} onClick={() => changePage(page - 1)}><ChevronLeft /></button>
          <span>{page + 1} / {result.totalPages}</span>
          <button aria-label="Trang sau" disabled={page + 1 >= result.totalPages} onClick={() => changePage(page + 1)}><ChevronRight /></button>
        </div>
      )}
    </>
  )
}

function Reports({ range, data }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function download(exportCsv) {
    setBusy(true)
    setFailed(false)
    try {
      const { blob, filename } = await exportCsv(range)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p className="ov-note">Tải tệp CSV · {rangeLabel(range)}</p>
      <button className="ov-row ov-export" disabled={busy} onClick={() => download(exportMoneyTransactionsCsv)}>
        <span className="ov-tile"><FileText size={18} /></span> Giao dịch dòng tiền <Download />
      </button>
      <button className="ov-row ov-export" disabled={busy} onClick={() => download(exportCompletedBookingsCsv)}>
        <span className="ov-tile"><FileText size={18} /></span> Đơn hoàn thành <Download />
      </button>
      {busy && <p role="status">Đang chuẩn bị tệp…</p>}
      {failed && <p role="alert" className="ov-red">Không thể xuất báo cáo. Vui lòng thử lại.</p>}
      {data && (
        <section>
          <h3>Xem trước</h3>
          <div className="ov-row">Thực thu <b>{money(data.collectedVnd)}</b></div>
          <div className="ov-row">Đã hoàn <b>{money(data.refundedVnd)}</b></div>
          <div className="ov-row">Đã chi cho đối tác <b>{money(data.providerPaidVnd)}</b></div>
        </section>
      )}
    </>
  )
}

function Obligations({ data, focus, range }) {
  if (!data) return <p role="status">Chưa có dữ liệu.</p>
  const checks = (
    <section>
      <h3>Cần đối soát · {data.needsReviewCount} mục</h3>
      <p className="ov-note">Gồm đơn tạm giữ, giao dịch thu, hoàn hoặc chi trả chưa rõ kết quả và khoản thu chưa xác định nghĩa vụ hoàn.</p>
      <Link className="ov-row" to="/admin/payments?needsAttention=true">Đối soát giao dịch <ChevronRight /></Link>
      <Link className="ov-row" to="/admin/bookings?settlementStatus=ON_HOLD">Đơn tạm giữ <ChevronRight /></Link>
      <Link className="ov-row" to="/admin/refunds">Hoàn tiền <ChevronRight /></Link>
      <Link className="ov-row" to="/admin/payouts">Chi trả đối tác <ChevronRight /></Link>
    </section>
  )
  if (focus) return (
    <>
      <p className="ov-note">{rangeLabel(range)}</p>
      <div className="ov-row">Giá trị đơn hoàn thành <b>{money(data.completedValueVnd)}</b></div>
      <section>
        <h3>Đối soát đã chốt</h3>
        <div className="ov-row">Hoa hồng Nestify <b>{money(data.platformFeeVnd)}</b></div>
        <div className="ov-row">Phần của đối tác <b>{money(data.providerDueVnd)}</b></div>
        <div className="ov-row ov-summary">Tổng đã chốt <b>{money(data.platformFeeVnd + data.providerDueVnd)}</b></div>
        <div className="ov-row">Đã chi trong kỳ <b>{money(data.providerPaidVnd)}</b></div>
      </section>
      {checks}
    </>
  )
  return (
    <>
      <p className="ov-note">Số dư hiện tại của toàn hệ thống, bao gồm các khoản từ trước kỳ đã chọn.</p>
      <section>
        <h3>Khách còn phải trả</h3>
        <div className="ov-row">Trong hạn <b>{money(data.customerOwedInTermVnd)}</b></div>
        <div className="ov-row">Quá hạn <b className={data.customerOwedOverdueVnd > 0 ? 'ov-red' : ''}>{money(data.customerOwedOverdueVnd)}</b></div>
        <Link className="ov-link" to="/admin/bookings?status=COMPLETED">Xem các đơn đã hoàn thành <ArrowRight /></Link>
      </section>
      <section>
        <h3>Chi trả đối tác</h3>
        <div className="ov-row">Đang chuyển <b>{money(data.providerInTransitVnd)}</b></div>
        <div className="ov-row">Chưa lập lệnh chi <b>{money(data.providerNotYetRequestedVnd)}</b></div>
        <div className="ov-row">Còn phải chi <b>{money(data.providerOutstandingVnd)}</b></div>
        {data.providerOutstandingVnd < 0 && <p className="ov-red">Tổng đã chi vượt phần đã chốt. Cần kiểm tra giao dịch chi trả.</p>}
      </section>
      {checks}
    </>
  )
}

export function DashboardDrawer({ view, range, data, onClose }) {
  const { navItems } = useOutletContext()
  const dialog = useRef(null)
  const [page, setPage] = useState(0)
  const [status, setStatus] = useState(view.status || 'ALL')
  const config = previews[view.key]
  const route = '/admin/' + (config?.page || view.key)
  const target = navItems.find(item => item.to === route)
  const title = config?.title ?? {
    reports: 'Xuất báo cáo', debt: 'Công nợ hiện tại', attention: 'Đối soát và chi trả',
  }[view.key]

  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])

  return (
    <dialog className="ov-dialog ov-drawer" ref={dialog} aria-labelledby="ov-drawer-title"
      onCancel={onClose} onClick={e => { if (e.target === dialog.current) onClose() }}>
      <div>
        <div className="ov-cap">
          <h2 id="ov-drawer-title">{title}</h2>
          <button onClick={onClose} aria-label="Đóng"><X size={20} /></button>
        </div>
        <div className="ov-details">
          {config?.scoped && (
            <p className="ov-note">
              {view.key === 'bookings' && (range.from || range.to) && 'Đơn tạo trong kỳ · '}
              {rangeLabel(range)}
            </p>
          )}
          {view.key === 'bookings' && (
            <select aria-label="Trạng thái đơn" value={status} onChange={e => {
              setStatus(e.target.value)
              setPage(0)
            }}>
              <option value="ALL">Tất cả trạng thái</option>
              {statuses.map(key => (
                <option key={key} value={key}>
                  {statusLabel(key)}{data?.bookingsByStatus && ' (' + (data.bookingsByStatus[key] ?? 0) + ')'}
                </option>
              ))}
            </select>
          )}
          {config && (
            <Preview key={status + ':' + page} config={config} range={range} page={page} status={status} changePage={setPage} />
          )}
          {view.key === 'reports' && <Reports range={range} data={data} />}
          {(view.key === 'debt' || view.key === 'attention') && (
            <Obligations data={data} focus={view.key === 'attention'} range={range} />
          )}
        </div>
        {target && (
          <footer>
            <Link className="ov-btn ov-primary" to={target.to + (status === 'ALL' ? '' : '?status=' + status)}>
              Mở trang {route === '/admin/reports' ? 'báo cáo' : target.label.toLocaleLowerCase('vi').replace('ncc', 'NCC')}
              <ArrowRight size={17} />
            </Link>
          </footer>
        )}
      </div>
    </dialog>
  )
}
