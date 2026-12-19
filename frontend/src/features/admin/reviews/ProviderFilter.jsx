import { useEffect, useRef, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Check, ChevronDown, Search, Store, X } from 'lucide-react'
import { getAdminUsers } from '../userApi'

function ProviderOptions({ value, onSelect }) {
  const [search, setSearch] = useState('')
  const [keyword, setKeyword] = useState('')
  const list = useRef(null)
  const nextOption = useRef(null)
  const trimmed = search.trim()
  const waiting = trimmed !== keyword

  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setKeyword(trimmed), 300)
    return () => clearTimeout(timer)
  }, [trimmed, waiting])

  const {
    data, error, isPending, refetch,
    hasNextPage, fetchNextPage, isFetchingNextPage, isFetchNextPageError,
  } = useInfiniteQuery({
    queryKey: ['admin', 'review-providers', keyword],
    queryFn: ({ pageParam, signal }) =>
      getAdminUsers({ type: 'PROVIDER', keyword, page: pageParam, size: 20 }, { signal }),
    initialPageParam: 0,
    getNextPageParam: ({ page, totalPages }) => page + 1 < totalPages ? page + 1 : undefined,
    enabled: !waiting,
  })

  const items = data?.pages.flatMap((page) => page.items) ?? []
  const total = data?.pages[0]?.totalElements ?? 0
  const loading = waiting || isPending

  function loadMore() {
    nextOption.current = items.length
    fetchNextPage()
  }

  useEffect(() => {
    if (nextOption.current === null || isFetchingNextPage) return
    if (!waiting && !error) {
      list.current.querySelectorAll('[data-provider]')[nextOption.current]?.focus()
    }
    nextOption.current = null
  }, [isFetchingNextPage, waiting, error])

  return (
    <div className="rv-provider-pop" role="dialog" aria-label="Lọc theo nhà cung cấp">
      <div className="rv-provider-search">
        <Search size={15} aria-hidden="true" />
        <input
          type="text"
          autoFocus
          value={search}
          aria-label="Tìm nhà cung cấp"
          placeholder="Tìm tên hoặc email NCC…"
          onChange={(event) => setSearch(event.target.value)}
        />
        {search && (
          <button
            type="button"
            aria-label="Xóa từ khóa tìm nhà cung cấp"
            onClick={() => setSearch('')}
          >
            <X size={14} />
          </button>
        )}
      </div>

      <div className="rv-provider-list" role="group" aria-label="Danh sách nhà cung cấp" ref={list}>
        <button
          type="button"
          aria-pressed={!value}
          className="rv-provider-option"
          onClick={() => onSelect('', '')}
        >
          Tất cả nhà cung cấp
          {!value && <Check size={15} aria-hidden="true" />}
        </button>

        {!loading && items.map((user) => {
          const name = user.displayName || user.email
          const selected = String(user.id) === value
          const sub = user.displayName ? user.email || user.phone : user.phone
          return (
            <button
              key={user.id}
              data-provider={user.id}
              type="button"
              aria-pressed={selected}
              className="rv-provider-option"
              onClick={() => onSelect(String(user.id), name)}
            >
              <span className="rv-provider-text">
                <span className="truncate">{name}</span>
                {sub && <small className="truncate">{sub}</small>}
              </span>
              {selected && <Check size={15} aria-hidden="true" />}
            </button>
          )
        })}
        {loading ? (
          <p className="rv-provider-state" role="status">Đang tải nhà cung cấp…</p>
        ) : !error && !items.length && (
          <p className="rv-provider-state" role="status">Không tìm thấy nhà cung cấp phù hợp.</p>
        )}
      </div>

      {!loading && error && (
        <div className="rv-provider-state is-error" role="alert">
          <span>{error.response?.data?.message || 'Không thể tải danh sách nhà cung cấp.'}</span>
          <button type="button" className="ov-link" onClick={isFetchNextPageError ? loadMore : () => refetch()}>
            Thử lại
          </button>
        </div>
      )}

      {!loading && !error && total > 0 && (
        <div className="rv-provider-footer">
          <span aria-live="polite">{items.length} / {total} nhà cung cấp</span>
          {hasNextPage && (
            <button type="button" className="ov-link" disabled={isFetchingNextPage} onClick={loadMore}>
              {isFetchingNextPage ? 'Đang tải…' : 'Tải thêm'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function ProviderFilter({ value, selectedName, onSelect }) {
  const wrapper = useRef(null)
  const trigger = useRef(null)
  const [open, setOpen] = useState(false)
  const triggerLabel = value ? selectedName || `NCC #${value}` : 'Nhà cung cấp'

  useEffect(() => {
    if (!open) return
    function dismiss(event) {
      if (!wrapper.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  function handleSelect(nextId, nextName) {
    onSelect(nextId, nextName)
    close()
  }

  return (
    <div
      className="rv-provider-filter"
      ref={wrapper}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation()
          close()
        }
      }}
    >
      <button
        type="button"
        ref={trigger}
        className={'ov-btn rv-provider-btn' + (value ? ' is-active' : '')}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={triggerLabel}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Store size={16} aria-hidden="true" />
        <span className="rv-provider-label">{triggerLabel}</span>
        <ChevronDown size={15} className="rv-chev" aria-hidden="true" />
      </button>
      {open && <ProviderOptions value={value} onSelect={handleSelect} />}
    </div>
  )
}
