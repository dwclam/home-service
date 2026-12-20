import { useLayoutEffect, useRef } from 'react'
import { ExternalLink, X } from 'lucide-react'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { PAYOUT_STATUS_CONFIG } from '../../../constants/status'
import { formatDateTimeVi } from '../../../lib/date'
import { ProviderPagination } from '../components/ProviderPagination'
import { formatVndShort } from '../utils/availabilityTimeline'

const filters = ['ALL', 'PENDING', 'SUCCEEDED', 'FAILED']

function Transfer({ payout }) {
  const { receiptUrl, externalTransferReference } = payout
  return (
    <li className="pinc-transfer">
      <div className="flex items-baseline justify-between gap-3">
        <strong>{payout.bookingCode}</strong>
        <strong>{formatVndShort(payout.settledAmountVnd ?? payout.amountVnd)}</strong>
      </div>
      <div className="pinc-transfer-service">
        <span>{payout.serviceTitle || '—'}</span>
        <StatusBadge status={payout.status} configMap={PAYOUT_STATUS_CONFIG} />
      </div>
      <div className="pinc-transfer-details">
        <div>
          <p>{payout.bankCodeSnapshot || '—'} · {payout.maskedAccountNumberSnapshot || '—'}</p>
          <p className="uppercase">{payout.accountHolderNameSnapshot || '—'}</p>
        </div>
        <div className="text-right">
          <p>{formatDateTimeVi(payout.settledAt || payout.requestedAt)}</p>
          {receiptUrl ? (
            <a href={receiptUrl} target="_blank" rel="noopener noreferrer" className="np-link">
              Xem biên lai <ExternalLink />
            </a>
          ) : externalTransferReference ? (
            <p>Mã GD: {externalTransferReference}</p>
          ) : null}
        </div>
      </div>
    </li>
  )
}

export function PayoutHistoryDrawer({
  data, loading, error, status, onFilter, onPageChange, onRetry, onClose,
}) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog className="pinc-drawer" ref={ref} aria-labelledby="payout-title"
      onCancel={onClose} onClick={event => { if (event.target === ref.current) onClose() }}>
      <section className="flex h-full flex-col">
        <header className="flex items-start justify-between gap-2 px-[var(--pad)] pt-5 pb-3">
          <div>
            <h2 id="payout-title" className="font-display text-xl font-bold text-ink">Lịch sử nhận tiền</h2>
            <p className="mt-1 text-xs text-[var(--muted)]">Toàn thời gian</p>
          </div>
          <button className="np-icon" aria-label="Đóng lịch sử nhận tiền" onClick={onClose}>
            <X size={19} />
          </button>
        </header>
        <div className="pinc-tabs" role="group" aria-label="Trạng thái chuyển khoản">
          {filters.map(key => (
            <button key={key} aria-pressed={status === key} onClick={() => onFilter(key)}>
              {key === 'ALL' ? 'Tất cả' : PAYOUT_STATUS_CONFIG[key].label}
            </button>
          ))}
        </div>
        <div className="pinc-transfer-list" aria-busy={loading} key={status + data.page}>
          {loading ? (
            <div className="np-empty" role="status">Đang tải lịch sử nhận tiền…</div>
          ) : error ? (
            <div className="np-empty" role="alert">
              {error}
              <button className="np-link" onClick={onRetry}>Thử lại</button>
            </div>
          ) : data.items.length ? (
            <ul>{data.items.map(payout => <Transfer key={payout.id} payout={payout} />)}</ul>
          ) : (
            <div className="np-empty" role="status">
              {status === 'ALL' ? 'Chưa có giao dịch nhận tiền nào' : 'Không có giao dịch ở trạng thái này'}
            </div>
          )}
        </div>
        {!loading && !error && data.totalElements > 0 && (
          <ProviderPagination data={data} unit="giao dịch" label="Phân trang lịch sử nhận tiền"
            onPageChange={onPageChange} scrollToTop={false} />
        )}
      </section>
    </dialog>
  )
}
