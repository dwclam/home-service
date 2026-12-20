import { useState } from 'react'
import { ArrowLeftRight, Download, FileText, Info } from 'lucide-react'
import toast from 'react-hot-toast'
import { rangeLabel } from '../dashboard/dashboard'
import { reportCsvFilename } from '../operationsApi'
import { PaymentDrawer } from '../payments/PaymentDrawer'
import { bookings, cash } from './reports'

export function ReportHelp({ report, onClose, onSwitch }) {
  const completed = report === bookings
  const other = completed ? cash : bookings
  const guide = completed ? [
    ['Giá trị đơn', 'Tổng giá trị của các đơn hoàn thành trong kỳ, kể cả đơn chưa thu đủ tiền.'],
    ['Hoa hồng và phần đối tác', 'Chỉ cộng các đơn đã chốt đối soát. Dấu “—” nghĩa là khoản tiền chưa được chốt.'],
    ['Thời điểm ghi nhận', 'Đơn được tính theo ngày hoàn thành dịch vụ. Tiền cọc có thể được thu từ kỳ trước.'],
  ] : [
    ['Khách thanh toán', 'Tổng tiền cọc và phần còn lại đã thu thành công.'],
    ['Đã hoàn khách', 'Các khoản đã hoàn thành công cho khách.'],
    ['Đã chi đối tác', 'Các khoản đã chuyển thành công cho đối tác.'],
  ]

  return (
    <PaymentDrawer centered title={'Cách tính · ' + report.label} onClose={onClose} footer={<>
      <button className="ov-link mr-auto" onClick={() => onSwitch(other)}>
        <ArrowLeftRight size={15} />{completed ? 'Xem dòng tiền' : 'Xem đơn hoàn thành'}
      </button>
      <button className="ov-btn" onClick={onClose}>Đóng</button>
    </>}>
      <div className="space-y-4">
        {guide.map(([title, text]) => (
          <div key={title}><strong>{title}</strong><p className="mt-1 text-neutral-600">{text}</p></div>
        ))}
      </div>
      <p className="pd-hint"><Info size={16} />
        {completed
          ? 'Số tổng tính trên tất cả các trang theo bộ lọc. Để xem thực thu và thực chi, chọn Dòng tiền.'
          : 'Tính theo thời điểm giao dịch thành công, giờ Việt Nam. Dấu + là tiền vào, dấu − là tiền ra. Tệp CSV ghi số tiền dương kèm loại giao dịch.'}
      </p>
    </PaymentDrawer>
  )
}

async function exportError(error) {
  const data = error.response?.data
  if (!(data instanceof Blob)) return data?.message
  try {
    return JSON.parse(await data.text())?.message
  } catch {
    return null
  }
}

export function ReportExport({ report, params, provider, count, onClose }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const option = report === bookings ? params.settlementStatus : params.type

  async function download() {
    setBusy(true)
    setError('')
    try {
      const { blob, filename } = await report.exportCsv(params)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success('Đã xuất tệp báo cáo CSV.')
      onClose()
    } catch (err) {
      setError(await exportError(err) || 'Không thể xuất tệp báo cáo CSV. Vui lòng thử lại.')
      setBusy(false)
    }
  }

  return (
    <PaymentDrawer centered title="Xuất báo cáo CSV" onClose={onClose} busy={busy} footer={<>
      <button className="ov-btn" disabled={busy} onClick={onClose}>Hủy</button>
      <button className="ov-btn ov-primary" disabled={busy} onClick={download}>
        <Download size={16} />{busy ? 'Đang chuẩn bị…' : 'Tải CSV'}
      </button>
    </>}>
      <div className="report-summary flex items-center gap-3">
        <FileText size={21} className="text-primary-600 shrink-0" />
        <strong>{reportCsvFilename(report.key, params)}</strong>
      </div>
      <dl>
        <div><dt>Báo cáo</dt><dd>{report.label}</dd></div>
        <div><dt>Thời gian</dt><dd>{rangeLabel(params)}</dd></div>
        <div><dt>{report.filter}</dt><dd>{report.options[option]}</dd></div>
        {report === bookings && (
          <div><dt>Đối tác</dt><dd>
            {provider?.name || 'Tất cả đối tác'}
            {provider?.email && provider.email !== provider.name && <p>{provider.email}</p>}
          </dd></div>
        )}
      </dl>
      <p className="pd-hint"><Info size={16} />
        <span>Xuất <strong>{count.toLocaleString('vi-VN')} dòng</strong> từ tất cả các trang theo bộ lọc hiện tại.</span>
      </p>
      {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
    </PaymentDrawer>
  )
}
