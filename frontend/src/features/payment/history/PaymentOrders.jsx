import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { StaggerItem } from '../../../components/motion/MotionPrimitives'
import { formatDateVi, formatTimeVi } from '../../../lib/date'
import { hasOpenRefund, money, orderState, paymentKind, paymentState } from './paymentDisplay'
import { PaymentState } from './PaymentState'
import { HistoryFooter } from '../../../components/customer/HistoryLayout'
import { ServiceIcon } from '../../../components/customer/ServiceIcon'
import { TransactionDialog } from './TransactionDialog'

function Transaction({ payment, onSelect }) {
  const { receivedAmountVnd, expectedAmountVnd, createdAt, refundedAmountVnd, status } = payment
  return (
    <button className="ph-row ph-transaction" aria-haspopup="dialog" onClick={onSelect}>
      <span className="ph-desc">
        <span className="font-medium">{paymentKind(payment.kind)}</span>
        <span className="ph-meta">{formatDateVi(createdAt)} · {formatTimeVi(createdAt)}</span>
      </span>
      <PaymentState state={paymentState(payment)} />
      <span className="ph-amount">
        {money(receivedAmountVnd ?? expectedAmountVnd)}
        {refundedAmountVnd > 0 && <small className="ph-refunded">Hoàn {money(refundedAmountVnd)}</small>}
        {['FAILED', 'EXPIRED'].includes(status) && <small>Số tiền yêu cầu</small>}
      </span>
      <ChevronRight size={16} className="ph-chevron" aria-hidden="true" />
    </button>
  )
}

function PaymentOrder({ order, expanded, onToggle, onShowBooking }) {
  const [selectedId, setSelectedId] = useState(null)
  const { bookingId, bookingCode, serviceTitle, payments, totalPaidVnd } = order
  const selected = payments.find(payment => payment.id === selectedId)
  const showBankLink = payments.some(p => p.remainingRefundVnd > 0 && !hasOpenRefund(p))
  const regionId = 'transactions-' + bookingId

  return (
    <>
      <button className="ph-row ph-order" aria-expanded={expanded} aria-controls={regionId} onClick={onToggle}>
        <ServiceIcon title={serviceTitle} />
        <span className="ph-desc">
          <span className="ph-service">{serviceTitle || 'Đơn đặt lịch'}</span>
          <span className="ph-meta">
            {bookingCode}<span className="ph-count">{payments.length} giao dịch</span>
          </span>
        </span>
        <PaymentState state={orderState(order)} />
        <span className="ph-amount">
          {money(totalPaidVnd)}
          <small><span className="hidden sm:inline">Đã thanh toán</span><span className="sm:hidden">Đã trả</span></small>
        </span>
        <ChevronDown size={16} className="ph-chevron" aria-hidden="true" />
      </button>
      <div className="ph-expanded" id={regionId} hidden={!expanded}>
        {expanded && payments.map(payment => (
          <Transaction key={payment.id} payment={payment} onSelect={() => setSelectedId(payment.id)} />
        ))}
        <div className="ph-actions">
          <Link className="ph-link" to={'/customer/bookings/' + bookingId}>Xem đơn đặt lịch</Link>
          {onShowBooking && (
            <button className="ph-link" onClick={onShowBooking}>
              {showBankLink ? 'Tài khoản nhận hoàn' : 'Lọc theo đơn'}
            </button>
          )}
        </div>
      </div>
      {selected && (
        <TransactionDialog
          order={order}
          payment={selected}
          onClose={() => setSelectedId(null)}
          onShowBooking={showBankLink ? onShowBooking : undefined}
        />
      )}
    </>
  )
}

export function PaymentOrders({ data, onPage, onShowBooking, onRefresh, refreshing }) {
  const [expandedId, setExpandedId] = useState(null)
  const { items } = data

  return (
    <>
      {items.map((order, index) => (
        <StaggerItem className="ph-unit" key={order.bookingId} index={index} stepMs={28}>
          <PaymentOrder
            order={order}
            expanded={expandedId === order.bookingId}
            onToggle={() => setExpandedId(expandedId === order.bookingId ? null : order.bookingId)}
            onShowBooking={onShowBooking && (() => onShowBooking(order.bookingId))}
          />
        </StaggerItem>
      ))}
      <HistoryFooter data={data} onPage={onPage} onRefresh={onRefresh} refreshing={refreshing} />
    </>
  )
}
