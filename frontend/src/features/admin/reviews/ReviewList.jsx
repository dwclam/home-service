import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { formatDateVi, formatTimeVi } from '../../../lib/date'
import { PAGE_SIZES } from './reviewList'
import { ReviewStatus, StarRow } from './ReviewSummary'

function ReviewRow({ row, onPreview, onFilterProvider }) {
  return (
    <tr onClick={onPreview}>
      <td>
        <strong className="block truncate">{row.customerName || 'Khách hàng'}</strong>
        <div className={'rv-tbl-comment' + (row.comment ? '' : ' rv-comment-empty')}>
          {row.comment || 'Chỉ chấm sao, không để lại nhận xét.'}
        </div>
      </td>
      <td data-col="rating">
        <StarRow rating={row.rating} size={13} />
        <small className="rv-rating-text">{row.rating}/5 sao</small>
      </td>
      <td data-col="service">
        <span className="rv-service-name truncate" title={row.serviceTitle || 'Dịch vụ'}>
          {row.serviceTitle || 'Dịch vụ'}
        </span>
        <small className="rv-service-sub">
          <button
            type="button"
            className="rv-provider-link"
            title={`Lọc theo ${row.providerName || 'nhà cung cấp'}`}
            onClick={(event) => {
              event.stopPropagation()
              onFilterProvider(row.providerId, row.providerName)
            }}
          >
            {row.providerName || 'Nhà cung cấp'}
          </button>
          {row.bookingId && (
            <Link
              className="rv-booking-link"
              to={'/admin/bookings/' + row.bookingId}
              onClick={(event) => event.stopPropagation()}
            >
              {row.bookingCode}
            </Link>
          )}
        </small>
      </td>
      <td data-col="status">
        <ReviewStatus status={row.status} />
        {row.status === 'HIDDEN' && row.hiddenReason && (
          <small title={row.hiddenReason}>Đã ghi lý do ẩn</small>
        )}
      </td>
      <td data-col="created">
        {formatDateVi(row.createdAt)}
        <small>{formatTimeVi(row.createdAt)}</small>
      </td>
      <td>
        <button
          type="button"
          aria-label={'Xem chi tiết đánh giá của ' + (row.customerName || 'khách hàng')}
          aria-haspopup="dialog"
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </td>
    </tr>
  )
}

function ReviewCard({ row, onPreview }) {
  return (
    <button
      type="button"
      className="bk-mobile-row"
      onClick={onPreview}
      aria-haspopup="dialog"
    >
      <span className="bk-line">
        <strong className="truncate">{row.customerName || 'Khách hàng'}</strong>
        <ReviewStatus status={row.status} />
      </span>
      <span className="bk-line rv-card-rating">
        <StarRow rating={row.rating} size={13} />
        <span>{row.rating}/5 · {formatDateVi(row.createdAt)}</span>
      </span>
      <span className={'rv-card-comment' + (row.comment ? '' : ' rv-comment-empty')}>
        {row.comment || 'Chỉ chấm sao, không để lại nhận xét.'}
      </span>
      <span className="rv-card-sub">
        {row.serviceTitle || 'Dịch vụ'} · {row.providerName || 'Nhà cung cấp'}
      </span>
    </button>
  )
}

function PageControls({ data, onChange }) {
  const { page, size, totalElements, totalPages, items } = data
  const first = Math.max(0, Math.min(page - 1, totalPages - 3))
  const pages = Array.from({ length: Math.min(totalPages, 3) }, (_, index) => first + index)
  return (
    <footer className="bk-pages">
      <span aria-live="polite">
        {page * size + 1}–{page * size + items.length} trong {totalElements} đánh giá
      </span>
      <label>
        Số dòng
        <select
          value={size}
          onChange={(event) => onChange({ size: Number(event.target.value) })}
        >
          {PAGE_SIZES.map((value) => (
            <option key={value} value={value}>{value}</option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={!page}
        onClick={() => onChange({ page: page - 1 })}
        aria-label="Trang trước"
      >
        <ChevronLeft aria-hidden="true" />
      </button>
      {pages.map((value) => (
        <button
          key={value}
          type="button"
          aria-current={value === page ? 'page' : undefined}
          onClick={() => onChange({ page: value })}
        >
          {value + 1}
        </button>
      ))}
      <button
        type="button"
        disabled={page + 1 >= totalPages}
        onClick={() => onChange({ page: page + 1 })}
        aria-label="Trang sau"
      >
        <ChevronRight aria-hidden="true" />
      </button>
    </footer>
  )
}

export function ReviewList({ data, onChange, onPreview, onFilterProvider }) {
  return (
    <>
      <div className="bk-table">
        <table aria-label="Danh sách đánh giá">
          <thead>
            <tr>
              <th scope="col">Khách hàng &amp; nhận xét</th>
              <th scope="col" data-col="rating">Đánh giá</th>
              <th scope="col" data-col="service">Dịch vụ &amp; đối tác</th>
              <th scope="col" data-col="status">Trạng thái</th>
              <th scope="col" data-col="created">Thời gian</th>
              <th scope="col" aria-label="Xem nhanh" />
            </tr>
          </thead>
          <tbody>
            {data.items.map((row, index) => (
              <ReviewRow
                key={row.id}
                row={row}
                onPreview={() => onPreview(index)}
                onFilterProvider={onFilterProvider}
              />
            ))}
          </tbody>
        </table>
      </div>

      <div className="bk-cards">
        {data.items.map((row, index) => (
          <ReviewCard
            key={row.id}
            row={row}
            onPreview={() => onPreview(index)}
          />
        ))}
      </div>

      <PageControls data={data} onChange={onChange} />
    </>
  )
}
