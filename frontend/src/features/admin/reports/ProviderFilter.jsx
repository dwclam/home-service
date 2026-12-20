import { useEffect, useRef, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Check, ChevronDown, Search } from 'lucide-react'
import { ROLES } from '../../../constants/roles'
import { getAdminUsers } from '../userApi'
import { usePicker } from '../usePicker'

function ProviderOptions({ selected, onSelect }) {
  const [search, setSearch] = useState('')
  const [keyword, setKeyword] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setKeyword(search.trim()), 300)
    return () => clearTimeout(timer)
  }, [search])

  const { data, isPending, isError, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['admin', 'report-providers', keyword],
    queryFn: ({ pageParam, signal }) => getAdminUsers({
      type: ROLES.PROVIDER, keyword, page: pageParam, size: 15,
    }, { signal }),
    initialPageParam: 0,
    getNextPageParam: ({ page, totalPages }) => page + 1 < totalPages ? page + 1 : undefined,
  })
  const loading = isPending || keyword !== search.trim()
  const providers = loading ? [] : data?.pages.flatMap(page => page.items) ?? []

  return (
    <div className="ov-choices report-options" role="group" aria-label="Chọn đối tác">
      <div className="bk-search">
        <Search size={16} />
        <input autoFocus value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Tìm tên hoặc email" aria-label="Tìm đối tác theo tên hoặc email" />
      </div>
      <button aria-pressed={!selected} onClick={() => onSelect(null)}>
        Tất cả đối tác {!selected && <Check size={15} />}
      </button>
      {loading && <p role="status">Đang tìm đối tác…</p>}
      {providers.map(({ id, displayName, email }) => (
        <button key={id} aria-pressed={selected?.id === id}
          onClick={() => onSelect({ id, name: displayName || email, email })}>
          <span>{displayName || email}{displayName && <small>{email}</small>}</span>
          {selected?.id === id && <Check size={15} />}
        </button>
      ))}
      {!loading && isError && <button onClick={() => refetch()}>Không tải được đối tác. Thử lại</button>}
      {!loading && !isError && !providers.length && <p role="status">Không tìm thấy đối tác.</p>}
      {!loading && hasNextPage && (
        <button disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
          {isFetchingNextPage ? 'Đang tải…' : 'Xem thêm'}
        </button>
      )}
    </div>
  )
}

export function ProviderFilter({ selected, onChange }) {
  const { wrapper, open, setOpen } = usePicker()
  const trigger = useRef(null)
  function close() {
    setOpen(false)
    trigger.current.focus()
  }

  return (
    <div ref={wrapper} className={'report-provider' + (selected ? ' selected' : '')}
      onKeyDown={e => { if (e.key === 'Escape' && open) close() }}>
      <button ref={trigger} className="ov-btn" aria-expanded={open} title={selected?.email}
        onClick={() => setOpen(!open)}>
        <span className="truncate">{selected?.name || 'Tất cả đối tác'}</span><ChevronDown size={15} />
      </button>
      {open && <ProviderOptions selected={selected} onSelect={provider => { close(); onChange({ provider }) }} />}
    </div>
  )
}
