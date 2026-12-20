import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, RefreshCw } from 'lucide-react'
import { AdminBookingActionModal } from '../../features/booking/components/AdminBookingActionModal'
import { DashboardDrawer } from '../../features/admin/dashboard/DashboardDrawer'
import { AdminPageHeading, DashboardLayout } from '../../features/admin/dashboard/DashboardNav'
import { allTime } from '../../features/admin/payments/paymentList'
import { BookingOverview, BookingContacts } from '../../features/admin/bookings/detail/BookingOverview'
import { BookingHistory } from '../../features/admin/bookings/detail/BookingHistory'
import { BookingFinance } from '../../features/admin/bookings/detail/BookingFinance'
import { SettlementDialog } from '../../features/admin/bookings/detail/BookingSettlement'
import { useBookingDetail } from '../../features/admin/bookings/detail/useBookingDetail'
import '../../features/admin/bookings/bookings.css'
import '../../features/admin/payments/detail/paymentDetail.css'
import '../../features/admin/bookings/detail/bookingDetail.css'

function BackLink() {
  const { state } = useLocation()
  const { fromRefundId, fromPaymentId, returnState } = state ?? {}
  let to = '/admin/bookings'
  let label = 'Đơn đặt lịch'
  if (fromRefundId) {
    to = '/admin/refunds/' + fromRefundId
    label = 'Lệnh hoàn tiền'
  } else if (fromPaymentId) {
    to = '/admin/payments/' + fromPaymentId
    label = 'Giao dịch'
  }
  return (
    <Link className="pd-back" to={to} state={returnState} replace={Boolean(fromRefundId || fromPaymentId)}>
      <ArrowLeft size={14} />{label}
    </Link>
  )
}

function BookingDetail({ bookingId }) {
  const {
    booking, settlementInfo, isLoading, errorMessage, loadDetail,
    actionMode, setActionMode, handleConfirmAction,
    settlementModal, setSettlementModal, handleFinalizeSettlement, handleReopenSettlement,
    isCreatingPayout, handleCreatePayout,
  } = useBookingDetail(bookingId)
  const [tab, setTab] = useState('payments')
  const ready = !isLoading && !errorMessage && booking

  return (
    <>
      <div className="payment-detail booking-detail">
        <AdminPageHeading title="Chi tiết đơn hàng" status={<BackLink />}>
          <button className="ov-btn pd-refresh" aria-label="Làm mới" disabled={isLoading} onClick={loadDetail}>
            <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} /><span>Làm mới</span>
          </button>
        </AdminPageHeading>
        {isLoading ? (
          <p className="pd-card ov-empty" role="status">Đang tải chi tiết đơn hàng…</p>
        ) : !ready ? (
          <div className="pd-warning" role="alert">
            <AlertTriangle size={18} />
            <div>{errorMessage || 'Không tìm thấy thông tin đơn hàng.'}</div>
            <button onClick={loadDetail}>Thử lại</button>
          </div>
        ) : (
          <div className="bd-layout">
            <div className="pd-stack">
              <BookingOverview booking={booking} onCancel={() => setActionMode('CANCEL')} />
              <BookingFinance booking={booking} settlementInfo={settlementInfo} tab={tab} onTab={setTab}
                onAction={setActionMode} onSettlement={setSettlementModal}
                onPayout={handleCreatePayout} creatingPayout={isCreatingPayout} />
            </div>
            <aside className="bd-side">
              <BookingContacts customer={booking.customer} provider={booking.provider} />
              <BookingHistory history={booking.statusHistory} />
            </aside>
          </div>
        )}
        {ready && settlementModal && (
          <SettlementDialog mode={settlementModal} bookingCode={booking.bookingCode} settlementInfo={settlementInfo}
            onClose={() => setSettlementModal(null)}
            onConfirm={settlementModal === 'finalize' ? handleFinalizeSettlement : handleReopenSettlement} />
        )}
      </div>
      {ready && actionMode && (
        <AdminBookingActionModal isOpen mode={actionMode} booking={booking}
          onClose={() => setActionMode(null)} onConfirm={handleConfirmAction} />
      )}
    </>
  )
}

export function AdminBookingDetailPage() {
  const { bookingId } = useParams()
  const [view, setView] = useState(null)
  return (
    <DashboardLayout show={key => setView({ key })}>
      <BookingDetail key={bookingId} bookingId={bookingId} />
      {view && <DashboardDrawer view={view} range={allTime} onClose={() => setView(null)} />}
    </DashboardLayout>
  )
}

export default AdminBookingDetailPage
