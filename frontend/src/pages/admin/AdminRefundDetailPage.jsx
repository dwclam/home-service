import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, RefreshCw } from 'lucide-react'
import { AdminConfirmRefundModal } from '../../features/admin/components/AdminConfirmRefundModal'
import { AdminFailRefundModal } from '../../features/admin/components/AdminFailRefundModal'
import { DashboardDrawer } from '../../features/admin/dashboard/DashboardDrawer'
import { AdminPageHeading, DashboardLayout } from '../../features/admin/dashboard/DashboardNav'
import { allTime } from '../../features/admin/payments/paymentList'
import { RefundInfo } from '../../features/admin/refunds/detail/RefundInfo'
import { RefundSlip } from '../../features/admin/refunds/detail/RefundSlip'
import { useRefundDetail } from '../../features/admin/refunds/detail/useRefundDetail'
import '../../features/admin/payments/payments.css'
import '../../features/admin/payments/detail/paymentDetail.css'
import '../../features/admin/refunds/detail/refundDetail.css'

function RefundDetail({ refundId }) {
  const { state } = useLocation()
  const {
    refund, loading, blocked, error, reload, open, modal, setModal, close, submit, submitError,
  } = useRefundDetail(refundId)
  const listState = { paymentList: state?.paymentList }
  const paymentLink = refund && { to: '/admin/payments/' + refund.paymentTransactionId, state: listState }
  const backToPayment = state?.fromPaymentId
  const backLink = (
    <Link className="pd-back" to={backToPayment ? '/admin/payments/' + backToPayment : '/admin/refunds'}
      state={listState} replace={Boolean(state)}>
      <ArrowLeft size={14} />{backToPayment ? 'Giao dịch' : 'Hoàn tiền'}
    </Link>
  )
  const Dialog = modal === 'confirm' ? AdminConfirmRefundModal : AdminFailRefundModal

  return (
    <div className="pay-page payment-detail refund-detail">
      <AdminPageHeading title="Chi tiết lệnh hoàn tiền" status={backLink}>
        <button className="ov-btn pd-refresh" aria-label="Làm mới" disabled={loading} onClick={reload}>
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /><span>Làm mới</span>
        </button>
      </AdminPageHeading>
      <div className="pd-stack" aria-busy={loading}>
        {error && (
          <div role="alert" className="pd-warning">
            <AlertTriangle size={18} />
            <div>
              {refund && <strong>Chưa cập nhật được lệnh. Hãy làm mới trước khi xử lý.</strong>}
              <p>{error}</p>
            </div>
            <button disabled={loading} onClick={reload}>Thử lại</button>
          </div>
        )}
        {loading && !refund && <p className="ov-empty pd-card" role="status">Đang tải lệnh hoàn tiền…</p>}
        {refund && (
          <div className="rd-layout">
            <RefundSlip refund={refund} open={open} blocked={blocked} onAction={setModal} paymentLink={paymentLink} />
            <RefundInfo refund={refund} paymentLink={paymentLink} />
          </div>
        )}
      </div>
      {modal && open && <Dialog refund={refund} onConfirm={submit} onClose={close} error={submitError} />}
    </div>
  )
}

export function AdminRefundDetailPage() {
  const { refundId } = useParams()
  const [view, setView] = useState(null)
  return (
    <DashboardLayout show={key => setView({ key })}>
      <RefundDetail key={refundId} refundId={refundId} />
      {view && <DashboardDrawer view={view} range={allTime} onClose={() => setView(null)} />}
    </DashboardLayout>
  )
}

export default AdminRefundDetailPage
