import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertCircle, Loader2, ReceiptText, SearchX } from 'lucide-react'
import wallet from '../../assets/payment-wallet.svg'
import { BookingPaymentsPanel } from '../../features/payment/components/BookingPaymentsPanel'
import { HistoryToolbar } from '../../features/payment/history/HistoryToolbar'
import { PaymentOrders } from '../../features/payment/history/PaymentOrders'
import { money } from '../../features/payment/history/paymentDisplay'
import { readHistoryParams, usePaymentHistory } from '../../features/payment/history/usePaymentHistory'
import { HistoryHeader } from '../../components/customer/HistoryLayout'
import '../../features/payment/history/history.css'

function HistoryList({ history, params, onChange, onReset }) {
  const { orders, filtered, refresh } = history
  if (params.error || orders.isError) {
    return (
      <div className="ph-empty" role="alert">
        <AlertCircle />
        <p>{params.error || orders.error?.response?.data?.message || 'Không thể tải lịch sử thanh toán lúc này.'}</p>
        <button className="ph-link" onClick={params.error ? onReset : refresh}>{params.error ? 'Đặt lại bộ lọc' : 'Thử lại'}</button>
      </div>
    )
  }
  if (orders.isPending) {
    return <div className="ph-empty" role="status"><Loader2 className="animate-spin" />Đang tải lịch sử thanh toán…</div>
  }
  if (!orders.data.items.length) {
    return (
      <div className="ph-empty">
        {filtered ? <SearchX /> : <ReceiptText />}
        <p>{filtered || params.page ? 'Không có đơn đặt phù hợp' : 'Bạn chưa có giao dịch nào'}</p>
        {params.page > 0
          ? <button className="ph-link" onClick={() => onChange({ page: 0 })}>Về trang đầu</button>
          : filtered
            ? <button className="ph-link" onClick={onReset}>Xóa bộ lọc và từ khóa</button>
            : <Link className="ph-link" to="/customer/bookings">Xem đơn đặt của tôi</Link>}
        <button className="ph-link" onClick={refresh}>Làm mới</button>
      </div>
    )
  }
  return (
    <PaymentOrders
      data={orders.data}
      refreshing={orders.isFetching}
      onRefresh={refresh}
      onPage={page => onChange({ page })}
      onShowBooking={params.bookingId ? undefined : bookingId => onChange({ bookingId, keyword: '' })}
    />
  )
}

function History() {
  const [searchParams, setSearchParams] = useSearchParams()
  const params = readHistoryParams(searchParams)
  const history = usePaymentHistory(params)
  const { booking, summary, showList } = history

  function update(changes) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries({ page: 0, ...changes })) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next)
  }

  const reset = () => setSearchParams({})
  return (
    <div className="ph-history nestify-section-enter">
      <HistoryHeader title="Lịch sử thanh toán" artwork={wallet}>
        <div className="ph-totals" aria-label="Tổng trên toàn tài khoản">
          <span>Đã thanh toán <b className="text-ink">{summary.data ? money(summary.data.totalPaidVnd) : '—'}</b></span>
          <span>Đã nhận hoàn <b className="text-emerald-700">{summary.data ? money(summary.data.totalRefundedVnd) : '—'}</b></span>
        </div>
      </HistoryHeader>
      {summary.isError && (
        <p className="mb-3 text-sm" role="alert">
          Không thể tải tổng thanh toán. <button className="ph-link" onClick={() => summary.refetch()}>Thử lại</button>
        </p>
      )}
      <section className="ph-sheet" aria-label="Danh sách thanh toán">
        <HistoryToolbar
          filters={params.filters}
          bookingCode={params.bookingId && (booking.data?.bookingCode || '#' + params.bookingId)}
          summary={summary.data}
          error={params.error}
          onChange={update}
          onReset={reset}
        />
        {showList && <HistoryList key={searchParams.toString()} history={history} params={params} onChange={update} onReset={reset} />}
      </section>
      {params.bookingId && (
        <div className="mt-4">
          <BookingPaymentsPanel
            key={params.bookingId}
            data={booking.data}
            isLoading={booking.isFetching}
            error={booking.isError ? booking.error?.response?.data?.message || 'Không thể tải thông tin đơn đặt lịch.' : ''}
            onRefresh={() => booking.refetch()}
            showBookingHeader
          />
        </div>
      )}
    </div>
  )
}

export function CustomerPaymentHistoryPage() {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false, gcTime: 0 } },
  }))
  return (
    <QueryClientProvider client={client}>
      <History />
    </QueryClientProvider>
  )
}

export default CustomerPaymentHistoryPage
