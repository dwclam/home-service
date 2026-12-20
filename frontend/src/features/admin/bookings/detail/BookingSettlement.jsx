import { Link } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { PauseCircle, PlayCircle, RotateCcw, ShieldCheck, Wallet } from 'lucide-react'
import { FormField } from '../../../../components/ui/FormField'
import { StatusBadge } from '../../../../components/ui/StatusBadge'
import {
  BANK_VERIFICATION_CONFIG, BOOKING_STATUS, SETTLEMENT_STATUS, SETTLEMENT_STATUS_CONFIG,
} from '../../../../constants/status'
import { formatDateTimeVi } from '../../../../lib/date'
import { money } from '../../dashboard/dashboard'
import { PaymentDrawer } from '../../payments/PaymentDrawer'
import { finalizeSettlementSchema, reopenSettlementSchema } from '../../settlementAndPayoutApi'

const terminalStatuses = [
  BOOKING_STATUS.COMPLETED, BOOKING_STATUS.CANCELLED, BOOKING_STATUS.REJECTED, BOOKING_STATUS.EXPIRED,
]

function SettlementActions({ booking, info, status, onAction, onSettlement, onPayout, creatingPayout }) {
  const canHold = [BOOKING_STATUS.COMPLETED, BOOKING_STATUS.CANCELLED].includes(booking.status)
    && status === SETTLEMENT_STATUS.DRAFT
  const canRelease = status === SETTLEMENT_STATUS.ON_HOLD && !booking.settlement?.settledAt
  const canCreatePayout = status === SETTLEMENT_STATUS.FINALIZED && Number(booking.providerDueVnd ?? 0) > 0

  return (
    <div className="bd-actions">
      {canHold && (
        <button className="ov-btn" onClick={() => onAction('HOLD')}>
          <PauseCircle size={16} />Tạm giữ đối soát
        </button>
      )}
      {canRelease && (
        <button className="ov-btn ov-primary" onClick={() => onAction('RELEASE')}>
          <PlayCircle size={16} />Mở lại đối soát
        </button>
      )}
      {info?.hasPayout && (
        <Link className="ov-btn" to={'/admin/payouts?bookingId=' + booking.id}>Xem phiếu chi trả</Link>
      )}
      {info?.canReopen && (
        <button className="ov-btn" onClick={() => onSettlement('reopen')}>
          <RotateCcw size={15} />Thu hồi chốt đối soát
        </button>
      )}
      {info?.canFinalize && (
        <button className="ov-btn ov-primary" onClick={() => onSettlement('finalize')}>
          <ShieldCheck size={15} />Chốt đối soát
        </button>
      )}
      {canCreatePayout && (
        <button className="ov-btn ov-primary" disabled={creatingPayout} onClick={onPayout}>
          <Wallet size={15} />{creatingPayout ? 'Đang lập phiếu…' : 'Lập phiếu chi trả NCC'}
        </button>
      )}
    </div>
  )
}

export function BookingSettlement({ booking, info, status, totals, ...actions }) {
  const bankStatus = booking.provider?.bankVerificationStatus
  const { settlementNote, settledAt, settledByAdminName } = booking.settlement ?? {}
  const blockingReasons = Array.isArray(info?.blockingReasons) ? info.blockingReasons : []
  const showReasons = terminalStatuses.includes(booking.status) && status === SETTLEMENT_STATUS.DRAFT
    && !info?.canFinalize && blockingReasons.length > 0

  return (
    <>
      <div className="bd-content">
        <dl>
          {status && <div><dt>Trạng thái</dt><dd><StatusBadge status={status} configMap={SETTLEMENT_STATUS_CONFIG} /></dd></div>}
          <div><dt>Đã thu thực tế</dt><dd>{money(totals.collected)}</dd></div>
          <div><dt>Đã hoàn khách</dt><dd>{money(totals.refunded)}</dd></div>
          {totals.remaining > 0 && <div><dt>Còn phải hoàn khách</dt><dd>{money(totals.remaining)}</dd></div>}
          <div><dt>Phí nền tảng</dt><dd>{booking.platformFeeVnd == null ? 'Chưa chốt' : money(booking.platformFeeVnd)}</dd></div>
          <div><dt>Phải trả đối tác</dt><dd>{booking.providerDueVnd == null ? 'Chưa chốt' : money(booking.providerDueVnd)}</dd></div>
          {bankStatus && (
            <div>
              <dt>Tài khoản đối tác</dt>
              <dd className="bd-bank-state">
                <StatusBadge status={bankStatus} configMap={BANK_VERIFICATION_CONFIG} />
                {bankStatus !== 'VERIFIED' && <Link className="pd-link" to="/admin/payouts?tab=banks">Kiểm tra</Link>}
              </dd>
            </div>
          )}
          {settledAt && (
            <div><dt>Chốt lúc</dt><dd>{formatDateTimeVi(settledAt)}{settledByAdminName && ' · ' + settledByAdminName}</dd></div>
          )}
          {settlementNote && <div><dt>Ghi chú đối soát</dt><dd>{settlementNote}</dd></div>}
        </dl>
        {showReasons && (
          <div className="pd-warning mt-4">
            <div>
              <strong>Chưa đủ điều kiện chốt đối soát</strong>
              <ul className="list-disc pl-4">{blockingReasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
            </div>
          </div>
        )}
      </div>
      <SettlementActions booking={booking} info={info} status={status} {...actions} />
    </>
  )
}

export function SettlementDialog({ mode, bookingCode, settlementInfo: info, onClose, onConfirm }) {
  const finalize = mode === 'finalize'
  const field = finalize ? 'note' : 'reason'
  const { register, control, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(finalize ? finalizeSettlementSchema : reopenSettlementSchema),
    defaultValues: { [field]: '' },
  })
  const text = useWatch({ control, name: field }) || ''
  const title = (finalize ? 'Chốt đối soát đơn ' : 'Thu hồi chốt đối soát ') + bookingCode

  return (
    <PaymentDrawer centered title={title} busy={isSubmitting} onClose={onClose} footer={
      <>
        <button className="ov-btn" onClick={onClose} disabled={isSubmitting}>{finalize ? 'Hủy' : 'Đóng'}</button>
        <button className={'ov-btn ' + (finalize ? 'ov-primary' : 'pd-danger')}
          type="submit" form="bd-settlement-form" disabled={isSubmitting}>
          {finalize ? 'Xác nhận chốt đối soát' : 'Xác nhận thu hồi'}
        </button>
      </>
    }>
      {finalize ? (
        <dl>
          <div><dt>Đã thu thực tế</dt><dd>{money(info?.computedGrossCollectedVnd ?? 0)}</dd></div>
          <div><dt>Đã hoàn khách</dt><dd>{money(info?.computedRefundedVnd ?? 0)}</dd></div>
          <div><dt>Phí nền tảng ({info?.platformFeePercent ?? 20}%)</dt><dd>{money(info?.computedPlatformFeeVnd ?? 0)}</dd></div>
          <div className="pd-total"><dt>Nghĩa vụ trả đối tác</dt><dd>{money(info?.computedProviderDueVnd ?? 0)}</dd></div>
        </dl>
      ) : (
        <p className="pd-note">Đơn hàng sẽ quay về trạng thái chờ đối soát để kiểm tra lại giao dịch hoặc xử lý hoàn tiền bổ sung.</p>
      )}
      <form id="bd-settlement-form" onSubmit={handleSubmit(onConfirm)}>
        <FormField label={finalize ? 'Ghi chú đối soát (tùy chọn)' : 'Lý do thu hồi chốt đối soát'}
          htmlFor="bd-settlement-note" error={errors[field]?.message} required={!finalize}>
          <textarea id="bd-settlement-note" rows={finalize ? 2 : 3} {...register(field)}
            placeholder={finalize ? 'Ghi chú xác nhận chốt số liệu đối soát…' : 'Nhập lý do thu hồi bản chốt đối soát…'} />
          <p className="text-right text-xs text-neutral-500">{text.trim().length}/500</p>
        </FormField>
      </form>
    </PaymentDrawer>
  )
}
