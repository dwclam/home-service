import { Link } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  Clock,
  Loader2,
  RefreshCw,
} from 'lucide-react'

import {
  BOOKING_STATUS_CONFIG,
  PAYMENT_DISPLAY_STATUS_CONFIG,
  PAYMENT_KIND_LABELS,
  REFUND_STATUS_CONFIG,
  getPaymentDisplayStatus,
} from '../../../constants/status'
import { REFUND_REASON_LABELS } from '../customerPaymentApi'
import { formatDateTimeVi } from '../../../lib/date'
import { Button } from '../../../components/ui/Button'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { RefundBankAccountSection } from './RefundBankAccountSection'

const formatVndExact = (amount) => {
  if (amount === null || amount === undefined) return 'Chưa xác định'
  const num = Number(amount)
  if (Number.isNaN(num)) return 'Chưa xác định'
  return `${new Intl.NumberFormat('vi-VN').format(num)} đ`
}

const renderRemainingRefund = (amount) => {
  if (amount === null || amount === undefined) {
    return (
      <span className="text-neutral-600 font-medium whitespace-nowrap">
        Chưa xác định
      </span>
    )
  }
  const num = Number(amount)
  if (Number.isNaN(num)) {
    return (
      <span className="text-neutral-600 font-medium whitespace-nowrap">
        Chưa xác định
      </span>
    )
  }
  if (num < 0) {
    return (
      <span className="text-red-600 font-semibold tabular-nums whitespace-nowrap">
        {formatVndExact(num)} · Hoàn vượt nghĩa vụ
      </span>
    )
  }
  return (
    <span className="text-ink font-semibold tabular-nums whitespace-nowrap">
      {formatVndExact(num)}
    </span>
  )
}

export const BookingPaymentsPanel = ({
  data = null,
  isLoading = false,
  error = '',
  onRefresh,
  showBookingHeader = false,
  showHistoryLink = false,
}) => {
  const payments = Array.isArray(data?.payments) ? data.payments : []
  const hasRefundActivity = Boolean(
    data &&
      (data.totalRefundDueVnd === null ||
        data.totalRefundedVnd === null ||
        data.remainingRefundVnd === null ||
        Number(data.totalRefundDueVnd) !== 0 ||
        Number(data.totalRefundedVnd) !== 0 ||
        Number(data.remainingRefundVnd) !== 0 ||
        data.hasPendingRefund ||
        data.refundBankAccount ||
        data.canSubmitRefundBankAccount ||
        payments.some((p) => Array.isArray(p.refunds) && p.refunds.length > 0))
  )

  return (
    <section
      aria-labelledby="booking-payments-panel-heading"
      className="bg-white p-6 rounded-md border border-neutral-200 shadow-xs space-y-5 font-sans"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-neutral-100 pb-3">
        <div className="space-y-1">
          <h2
            id="booking-payments-panel-heading"
            className="font-display font-bold text-base text-ink"
          >
            Lịch sử thanh toán &amp; hoàn tiền
          </h2>

          {showBookingHeader && data && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <Link
                to={`/customer/bookings/${data.bookingId}`}
                className="font-mono font-semibold text-primary-600 hover:underline tabular-nums"
              >
                {data.bookingCode || `BK-${data.bookingId}`}
              </Link>
              <StatusBadge
                status={data.bookingStatus}
                configMap={BOOKING_STATUS_CONFIG}
              />
              <span className="text-neutral-500">
                Cọc: {data.depositPaid ? 'Đã thanh toán' : 'Chưa thanh toán'} · Phần còn lại:{' '}
                {data.balancePaid ? 'Đã thanh toán' : 'Chưa thanh toán'}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {showHistoryLink && data?.bookingId && (
            <Link
              to={`/customer/payments?bookingId=${data.bookingId}`}
              className="text-xs font-medium text-primary-600 hover:text-primary-700 hover:underline underline-offset-4 whitespace-nowrap"
            >
              Xem toàn bộ lịch sử thanh toán
            </Link>
          )}
          {onRefresh && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isLoading}
              leftIcon={
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              }
              onClick={onRefresh}
            >
              Làm mới
            </Button>
          )}
        </div>
      </div>

      {/* Trạng thái tải */}
      {isLoading && !data ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-neutral-500">
          <Loader2
            className="w-4 h-4 text-primary-500 animate-spin"
            aria-hidden="true"
          />
          <span>Đang tải lịch sử thanh toán...</span>
        </div>
      ) : error ? (
        <div className="py-6 text-center space-y-3">
          <AlertCircle
            className="w-6 h-6 text-red-500 mx-auto"
            aria-hidden="true"
          />
          <p className="text-sm text-neutral-600">{error}</p>
          {onRefresh && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onRefresh}
            >
              Thử lại
            </Button>
          )}
        </div>
      ) : data ? (
        <>
          {/* Tổng hợp tài chính đơn (hairline list, không lồng card KPI) */}
          <dl
            className={`text-sm border-b border-neutral-100 pb-4 ${
              hasRefundActivity
                ? 'grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5'
                : 'space-y-2.5'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <dt className="text-neutral-500">Tổng thực thu</dt>
              <dd className="font-semibold text-ink tabular-nums whitespace-nowrap shrink-0">
                {formatVndExact(data.totalPaidVnd)}
              </dd>
            </div>
            {hasRefundActivity && (
              <>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-neutral-500">Nghĩa vụ hoàn</dt>
                  <dd
                    className={`tabular-nums whitespace-nowrap shrink-0 ${
                      data.totalRefundDueVnd === null
                        ? 'text-neutral-600 font-medium'
                        : 'text-ink font-semibold'
                    }`}
                  >
                    {formatVndExact(data.totalRefundDueVnd)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-neutral-500">Đã thực hoàn</dt>
                  <dd className="font-semibold text-ink tabular-nums whitespace-nowrap shrink-0">
                    {formatVndExact(data.totalRefundedVnd)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-neutral-500">Còn phải hoàn</dt>
                  <dd className="text-right shrink-0">
                    {renderRemainingRefund(data.remainingRefundVnd)}
                  </dd>
                </div>
              </>
            )}
          </dl>

          {/* Cờ trạng thái đang chờ xử lý */}
          {(data.hasOpenPayment || data.hasPendingRefund) && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-medium text-neutral-700">
              {data.hasOpenPayment && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                  <span>Đang có lượt thanh toán chờ xác minh</span>
                </span>
              )}
              {data.hasPendingRefund && (
                <span className="inline-flex items-center gap-1.5">
                  <AlertTriangle
                    className="w-3.5 h-3.5 text-amber-600 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Đang có yêu cầu hoàn tiền chờ xử lý</span>
                </span>
              )}
            </div>
          )}

          {/* Tài khoản ngân hàng nhận hoàn tiền (UC50) */}
          <RefundBankAccountSection
            key={data.bookingId}
            bookingId={data.bookingId}
            refundBankAccount={data.refundBankAccount || null}
            canSubmitRefundBankAccount={Boolean(data.canSubmitRefundBankAccount)}
            hasPendingRefund={Boolean(data.hasPendingRefund)}
            remainingRefundVnd={data.remainingRefundVnd}
            onSaved={onRefresh}
            onConflictRefresh={onRefresh}
          />

          {/* Danh sách các lượt thanh toán (giữ nguyên thứ tự createdAt ASC từ backend) */}
          {payments.length === 0 ? (
            <p className="text-sm text-neutral-500 py-2">
              Chưa có giao dịch thanh toán nào cho đơn này.
            </p>
          ) : (
            <div className="divide-y divide-neutral-100">
              {payments.map((payment) => {
                const confirmedAt = payment.succeededAt || payment.gatewayPaidAt
                const refunds = Array.isArray(payment.refunds)
                  ? payment.refunds
                  : []
                const hasRefundDetails =
                  payment.refundDueVnd === null ||
                  payment.refundDueVnd > 0 ||
                  payment.refundedAmountVnd > 0 ||
                  (payment.remainingRefundVnd != null &&
                    payment.remainingRefundVnd !== 0)

                return (
                  <div key={payment.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                    {/* Hàng chính: Loại giao dịch, trạng thái, số tiền thực thu & xem chi tiết */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                        <span className="text-sm font-semibold text-ink">
                          {PAYMENT_KIND_LABELS[payment.kind] || 'Thanh toán'}
                        </span>
                        <StatusBadge
                          status={getPaymentDisplayStatus(
                            payment.status,
                            payment.allocationStatus
                          )}
                          configMap={PAYMENT_DISPLAY_STATUS_CONFIG}
                        />
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {payment.receivedAmountVnd !== null &&
                          payment.receivedAmountVnd !== undefined && (
                            <span className="text-sm font-semibold text-ink tabular-nums whitespace-nowrap">
                              {formatVndExact(payment.receivedAmountVnd)}
                            </span>
                          )}
                        <Link
                          to={`/payments/result?paymentId=${payment.id}`}
                          className="text-xs font-medium text-primary-600 hover:text-primary-700 hover:underline underline-offset-4 whitespace-nowrap"
                        >
                          Xem chi tiết
                        </Link>
                      </div>
                    </div>

                    {/* Hàng phụ: Mã tham chiếu kỹ thuật */}
                    {payment.merchantReference && (
                      <p className="text-xs text-neutral-500">
                        Mã tham chiếu:{' '}
                        <span className="font-mono text-neutral-500 tabular-nums break-all">
                          {payment.merchantReference}
                        </span>
                      </p>
                    )}

                    {/* Số tiền & mốc thời gian */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-1 text-xs text-neutral-600">
                      <div>
                        <span className="text-neutral-500">Yêu cầu: </span>
                        <span className="font-medium text-ink tabular-nums whitespace-nowrap">
                          {formatVndExact(payment.expectedAmountVnd)}
                        </span>
                      </div>
                      <div>
                        <span className="text-neutral-500">Thực thu: </span>
                        <span
                          className={`tabular-nums whitespace-nowrap ${
                            payment.receivedAmountVnd === null
                              ? 'text-neutral-500'
                              : 'font-semibold text-ink'
                          }`}
                        >
                          {formatVndExact(payment.receivedAmountVnd)}
                        </span>
                      </div>
                      <div>
                        <span className="text-neutral-500">Tạo lúc: </span>
                        <span className="text-ink tabular-nums whitespace-nowrap">
                          {formatDateTimeVi(payment.createdAt)}
                        </span>
                      </div>
                      {confirmedAt && (
                        <div>
                          <span className="text-neutral-500">Xác nhận: </span>
                          <span className="text-ink tabular-nums whitespace-nowrap">
                            {formatDateTimeVi(confirmedAt)}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Thông báo lỗi/đối soát từ backend */}
                    {payment.failureReason && (
                      <p
                        className={`text-xs leading-relaxed ${
                          payment.status === 'UNKNOWN'
                            ? 'text-neutral-600'
                            : 'text-red-600'
                        }`}
                      >
                        {payment.failureReason}
                      </p>
                    )}

                    {/* Nghĩa vụ hoàn của lượt thanh toán */}
                    {hasRefundDetails && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600">
                        <span>
                          Nghĩa vụ hoàn:{' '}
                          {payment.refundDueVnd === null ? (
                            <span className="text-neutral-600 font-medium whitespace-nowrap">
                              Chưa xác định
                            </span>
                          ) : (
                            <strong className="text-ink tabular-nums whitespace-nowrap">
                              {formatVndExact(payment.refundDueVnd)}
                            </strong>
                          )}
                        </span>
                        <span>
                          Đã hoàn:{' '}
                          <strong className="text-ink tabular-nums whitespace-nowrap">
                            {formatVndExact(payment.refundedAmountVnd)}
                          </strong>
                        </span>
                        <span>
                          Còn lại: {renderRemainingRefund(payment.remainingRefundVnd)}
                        </span>
                        {payment.refundReason && (
                          <span className="text-neutral-500">
                            Lý do:{' '}
                            <span className="text-neutral-700">
                              {REFUND_REASON_LABELS[payment.refundReason] ||
                                'Cần đối soát hoàn tiền'}
                            </span>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Các lần hoàn tiền con (border-l mỏng, không lồng card) */}
                    {refunds.length > 0 && (
                      <div className="border-l-2 border-neutral-200 pl-3.5 mt-2.5 space-y-2">
                        <p className="text-xs font-semibold text-neutral-600">
                          Lịch sử hoàn tiền ({refunds.length})
                        </p>
                        {refunds.map((refund) => (
                          <div key={refund.id} className="space-y-1 text-xs">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span className="font-mono font-medium text-neutral-600 tabular-nums break-all">
                                {refund.merchantRefundReference}
                              </span>
                              <StatusBadge
                                status={refund.status}
                                configMap={REFUND_STATUS_CONFIG}
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-neutral-600">
                              <span>
                                Yêu cầu hoàn:{' '}
                                <strong className="text-ink tabular-nums whitespace-nowrap">
                                  {formatVndExact(refund.amountVnd)}
                                </strong>
                              </span>
                              <span>
                                Thực hoàn:{' '}
                                <strong
                                  className={`tabular-nums whitespace-nowrap ${
                                    refund.settledAmountVnd === null
                                      ? 'text-neutral-500 font-normal'
                                      : 'text-ink'
                                  }`}
                                >
                                  {formatVndExact(refund.settledAmountVnd)}
                                </strong>
                              </span>
                              <span className="tabular-nums whitespace-nowrap">
                                Yêu cầu lúc: {formatDateTimeVi(refund.requestedAt)}
                              </span>
                              <span className="tabular-nums whitespace-nowrap">
                                Hoàn thành:{' '}
                                {refund.settledAt
                                  ? formatDateTimeVi(refund.settledAt)
                                  : '—'}
                              </span>
                            </div>
                            {(refund.bankNameSnapshot ||
                              refund.maskedAccountNumberSnapshot ||
                              refund.accountHolderNameSnapshot ||
                              refund.externalRefundId) && (
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-neutral-600">
                                {(refund.bankNameSnapshot ||
                                  refund.maskedAccountNumberSnapshot ||
                                  refund.accountHolderNameSnapshot) && (
                                  <span>
                                    Tài khoản nhận:{' '}
                                    <strong className="text-ink font-medium">
                                      {[
                                        refund.bankNameSnapshot,
                                        refund.maskedAccountNumberSnapshot,
                                        refund.accountHolderNameSnapshot,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </strong>
                                  </span>
                                )}
                                {refund.externalRefundId && (
                                  <span>
                                    Mã chuyển khoản:{' '}
                                    <span className="font-mono font-medium text-ink tabular-nums">
                                      {refund.externalRefundId}
                                    </span>
                                  </span>
                                )}
                              </div>
                            )}
                            {refund.failureReason && (
                              <p
                                className={
                                  refund.status === 'UNKNOWN'
                                    ? 'text-neutral-600'
                                    : 'text-red-600'
                                }
                              >
                                {refund.failureReason}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </>
      ) : (
        <p className="text-sm text-neutral-500 py-2">
          Chưa có giao dịch thanh toán nào cho đơn này.
        </p>
      )}
    </section>
  )
}

export default BookingPaymentsPanel
