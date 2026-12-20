import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, ArrowUpRight, CircleX, Plus, Radio, RefreshCw } from 'lucide-react'
import { AdminCreateRefundModal } from '../../features/admin/components/AdminCreateRefundModal'
import { AdminResolveUnknownPaymentModal } from '../../features/admin/components/AdminResolveUnknownPaymentModal'
import { DashboardDrawer } from '../../features/admin/dashboard/DashboardDrawer'
import { AdminPageHeading, DashboardLayout } from '../../features/admin/dashboard/DashboardNav'
import { allTime } from '../../features/admin/payments/paymentList'
import { PaymentHistory } from '../../features/admin/payments/detail/PaymentHistory'
import { PaymentSummary } from '../../features/admin/payments/detail/PaymentSummary'
import { usePaymentDetail } from '../../features/admin/payments/detail/usePaymentDetail'
import '../../features/admin/payments/payments.css'
import '../../features/admin/payments/detail/paymentDetail.css'

function BackLink() {
  const { state } = useLocation()
  const from = state?.paymentList
  const refunds = from?.list === 'refunds'
  const to = refunds ? '/admin/refunds' : '/admin/payments' + (from?.search || '')
  const label = refunds ? (from.queue ? 'Chưa lập lệnh' : 'Hoàn tiền')
    : (from?.events ? 'Sự kiện VNPay' : 'Giao dịch')
  return (
    <Link className="pd-back" to={to} state={{ paymentList: from }} replace={Boolean(from)}>
      <ArrowLeft size={14} />{label}
    </Link>
  )
}

function PaymentActions({ detail }) {
  const { payment, refund, blocked, setModal, cooldown, sync, action } = detail
  if (!payment) return null
  return (
    <>
      {refund.canCreate && (
        <button className="ov-btn ov-primary" disabled={blocked} onClick={() => setModal('refund')}>
          <Plus size={16} />Tạo lệnh hoàn tiền
        </button>
      )}
      {refund.open && (
        <Link className="ov-btn ov-primary" to={'/admin/refunds/' + refund.open.id} state={detail.refundState}>
          <ArrowUpRight size={16} />Mở lệnh hoàn
        </Link>
      )}
      {payment.status === 'UNKNOWN' && (
        <button className="ov-btn pd-danger" disabled={blocked} onClick={() => setModal('resolve')}>
          <CircleX size={16} />Xác nhận chưa thu
        </button>
      )}
      {payment.status !== 'SUCCEEDED' && (
        <button className="ov-btn ov-primary" disabled={blocked || cooldown > 0} onClick={sync}>
          <Radio size={16} />
          {cooldown > 0 ? `Đồng bộ lại sau ${cooldown}s` : action === 'sync' ? 'Đang đồng bộ…' : 'Đồng bộ VNPay'}
        </button>
      )}
    </>
  )
}

function PaymentDetail({ paymentId }) {
  const detail = usePaymentDetail(paymentId)
  const { payment, refund, error, loading, busy, reload, modal, setModal } = detail
  const close = () => setModal(null)
  return (
    <div className="pay-page payment-detail">
      <AdminPageHeading title="Chi tiết giao dịch" status={<BackLink />}>
        <div className="pd-actions">
          <button className="ov-btn pd-refresh" aria-label="Làm mới" disabled={busy} onClick={reload}>
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /><span>Làm mới</span>
          </button>
          <PaymentActions detail={detail} />
        </div>
      </AdminPageHeading>
      <div className="pd-stack" aria-busy={loading}>
        {error && (
          <div role="alert" className="pd-warning">
            <AlertTriangle size={18} />
            <div>
              {payment && <strong>Chưa cập nhật được giao dịch. Dữ liệu có thể đã cũ.</strong>}
              <p>{error}</p>
            </div>
            <button disabled={busy} onClick={reload}>Thử lại</button>
          </div>
        )}
        {loading && !payment && <p className="ov-empty pd-card" role="status">Đang tải giao dịch…</p>}
        {payment && (
          <>
            <PaymentSummary payment={payment} refund={refund} />
            <PaymentHistory payment={payment} showRefunds={refund.visible} onReprocess={detail.reprocess}
              blocked={detail.blocked} action={detail.action} refundState={detail.refundState} />
          </>
        )}
      </div>
      {modal === 'resolve' && (
        <AdminResolveUnknownPaymentModal payment={payment} onClose={close} onConfirm={detail.resolve} />
      )}
      {modal === 'refund' && (
        <AdminCreateRefundModal payment={payment} onClose={close} onConfirm={detail.createRefund} />
      )}
    </div>
  )
}

export function AdminPaymentDetailPage() {
  const { paymentId } = useParams()
  const [view, setView] = useState(null)
  return (
    <DashboardLayout show={key => setView({ key })}>
      <PaymentDetail key={paymentId} paymentId={paymentId} />
      {view && <DashboardDrawer view={view} range={allTime} onClose={() => setView(null)} />}
    </DashboardLayout>
  )
}

export default AdminPaymentDetailPage
