import { ArrowLeft, CircleAlert, Lock, MessageSquare, Phone, Search, SearchX, X } from 'lucide-react'
import { formatDateTimeVi, formatDateVi, formatTimeVi } from '../../../lib/date'

function customerName(customer) {
  return customer?.displayName?.trim() || 'Khách hàng'
}

function CustomerAvatar({ name }) {
  const initials = name.split(/\s+/).slice(-2).map(part => part[0]).join('').toUpperCase()
  return <span className="pm-avatar" aria-hidden="true">{initials}</span>
}

function ConversationPreview({ item, selected, onSelect, now }) {
  const name = customerName(item.counterpart)
  const timestamp = item.lastMessageAt || item.updatedAt
  const date = formatDateVi(timestamp, '')
  const time = date === formatDateVi(now) ? formatTimeVi(timestamp)
    : date.endsWith('/' + now.getFullYear()) ? date.slice(0, 5) : date
  const unread = Number(item.unreadCount || 0)

  return (
    <button className="pm-preview" aria-current={selected ? 'true' : undefined}
      data-unread={unread > 0} onClick={() => onSelect(item.id)}>
      <CustomerAvatar name={name} />
      <span className="min-w-0">
        <span className="flex items-center justify-between gap-2">
          <strong className="truncate" title={name}>{name}</strong>
          <time dateTime={timestamp} title={formatDateTimeVi(timestamp)}>{time}</time>
        </span>
        <span className="pm-snippet">
          <span className="truncate">{item.lastMessagePreview || 'Chưa có tin nhắn'}</span>
          {unread > 0 && (
            <span className="pm-count" aria-label={unread + ' tin nhắn chưa đọc'}>
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </span>
      </span>
    </button>
  )
}

export function ConversationList({
  items, selectedId, onSelect, keyword, onSearch, unreadOnly, onFilter, loading, error, retry, now,
}) {
  const searching = Boolean(keyword.trim())
  return (
    <aside className="pm-list" aria-label="Danh sách cuộc trò chuyện">
      <div className="pm-search-row">
        <label className="pm-search">
          <Search size={16} />
          <input aria-label="Tìm theo tên hoặc số điện thoại" placeholder="Tìm tên hoặc số điện thoại"
            value={keyword} onChange={event => onSearch(event.target.value)} />
        </label>
        {keyword && (
          <button className="np-icon" aria-label="Xóa từ khóa" onClick={() => onSearch('')}>
            <X size={15} />
          </button>
        )}
      </div>
      <div className="pm-tabs" role="group" aria-label="Lọc hội thoại">
        <button aria-pressed={!unreadOnly} onClick={() => onFilter(false)}>Tất cả</button>
        <button aria-pressed={unreadOnly} onClick={() => onFilter(true)}>Chưa đọc</button>
      </div>
      <div className="pm-results" aria-busy={loading}>
        {loading ? (
          <div className="p-4 space-y-3" role="status" aria-label="Đang tải hội thoại">
            {[1, 2, 3, 4].map(key => <div key={key} className="h-14 rounded-xl bg-[#f4f8ff] animate-pulse" />)}
          </div>
        ) : error ? (
          <div className="np-empty" role="alert">
            <CircleAlert />{error}
            <button className="np-link" onClick={retry}>Thử lại</button>
          </div>
        ) : items.length === 0 ? (
          <div className="np-empty" role="status">
            {searching ? <SearchX /> : <MessageSquare />}
            <strong>{searching ? 'Không tìm thấy cuộc trò chuyện'
              : unreadOnly ? 'Không có tin nhắn chưa đọc' : 'Chưa có cuộc trò chuyện nào'}</strong>
            {searching || unreadOnly ? (
              <button className="np-link" onClick={() => { onSearch(''); onFilter(false) }}>
                Xem tất cả
              </button>
            ) : <p>Tin nhắn của khách hàng sẽ hiển thị tại đây.</p>}
          </div>
        ) : items.map(item => (
          <ConversationPreview key={item.id} item={item} selected={item.id === selectedId}
            onSelect={onSelect} now={now} />
        ))}
      </div>
    </aside>
  )
}

export function ConversationHeader({ customer, locked, onBack }) {
  const name = customerName(customer)
  return (
    <header className="pm-contact">
      <button className="np-icon pm-back" aria-label="Quay lại danh sách trò chuyện" onClick={onBack}>
        <ArrowLeft size={19} />
      </button>
      <CustomerAvatar name={name} />
      <div className="min-w-0">
        <h2 className="truncate font-semibold text-ink" title={name}>{name}</h2>
        {customer?.phone && (
          <div className="pm-phone"><Phone size={13} />{customer.phone}</div>
        )}
      </div>
      {locked && <span className="pm-locked"><Lock size={14} />Chỉ đọc</span>}
    </header>
  )
}
