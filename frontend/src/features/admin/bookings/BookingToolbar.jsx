import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpDown, Check, ChevronDown, Columns3, Search, SlidersHorizontal, X,
} from 'lucide-react'
import { rangeLabel, statuses, statusLabel } from '../dashboard/dashboard'
import { columns, defaultColumns, initialFilters, settlementLabel, sorts } from './bookingList'

const tabs = ['ALL', ...statuses]
const tabName = key => key === 'ALL' ? 'Tất cả' : statusLabel(key)
const sortOptions = Object.entries(sorts)

function StatusTabs({ selected, onSelect, counts }) {
  const bar = useRef(null)
  const [limit, setLimit] = useState(6)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width
      setLimit(1 + [323, 480, 620, 760, 900].filter(min => width >= min).length)
    })
    observer.observe(bar.current)
    return () => observer.disconnect()
  }, [])
  const more = tabs.slice(limit)
  return (
    <div className="bk-tabs" ref={bar} role="group" aria-label="Trạng thái đơn">
      {tabs.slice(0, limit).map((key, i) => (
        <button key={key} aria-pressed={selected === key} onClick={() => onSelect(key)}>
          {tabName(key)}
          {i < 3 && counts[key] != null && <span title={String(counts[key])}>{counts[key] > 99 ? '99+' : counts[key]}</span>}
        </button>
      ))}
      <ChoiceMenu key={limit} className="bk-more" label="Trạng thái khác"
        options={more.map(key => [key, tabName(key)])} selected={selected} onSelect={onSelect}>
        {more.includes(selected) ? tabName(selected) : limit === 6 ? 'Khác' : 'Trạng thái'}
      </ChoiceMenu>
    </div>
  )
}

function usePicker() {
  const wrapper = useRef(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    function dismiss(event) {
      if (!wrapper.current.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])
  return { wrapper, open, setOpen }
}

export function ChoiceMenu({ className, buttonClassName, label, options, selected, onSelect, children }) {
  const { wrapper, open, setOpen } = usePicker()
  const trigger = useRef(null)
  const menu = useRef(null)
  const [cursor, setCursor] = useState(0)
  const current = options.findIndex(([key]) => key === selected)

  useEffect(() => {
    if (open) menu.current.children[cursor].focus()
  }, [open, cursor])

  function close() {
    setOpen(false)
    trigger.current.focus()
  }

  function handleKey(event) {
    if (event.key === 'Escape' && open) {
      close()
      return
    }
    const count = options.length
    const next = {
      ArrowDown: open ? (cursor + 1) % count : 0,
      ArrowUp: open ? (cursor + count - 1) % count : count - 1,
      Home: 0,
      End: count - 1,
    }[event.key]
    if (next == null) return
    event.preventDefault()
    setCursor(next)
    setOpen(true)
  }

  return (
    <div ref={wrapper} className={`bk-choice ${className}`} data-selected={current >= 0} onKeyDown={handleKey}>
      <button type="button" ref={trigger} className={buttonClassName} aria-haspopup="menu" aria-expanded={open} onClick={() => {
        setCursor(Math.max(0, current))
        setOpen(!open)
      }}>
        {children} <ChevronDown size={15} />
      </button>
      {open && (
        <div ref={menu} role="menu" aria-label={label}>
          {options.map(([key, name]) => (
            <button key={key} type="button" role="menuitemradio" aria-checked={key === selected}
              tabIndex={-1} onClick={() => {
                close()
                if (key !== selected) onSelect(key)
              }}>
              {name}
              {key === selected && <Check size={16} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function ColumnPicker({ visible, setVisible }) {
  const { wrapper, open, setOpen } = usePicker()

  function toggle(key) {
    const next = new Set(visible)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    if (!next.has('customer') && !next.has('provider')) {
      if (key === 'phone') next.add('customer')
      else next.delete('phone')
    }
    setVisible([...next])
  }
  return (
    <div className="bk-columns" ref={wrapper} onKeyDown={event => {
      if (event.key === 'Escape') {
        setOpen(false)
        wrapper.current.firstElementChild.focus()
      }
    }}>
      <button className="ov-btn" title="Cột hiển thị" aria-label="Cột hiển thị" aria-expanded={open}
        onClick={() => setOpen(!open)}><Columns3 size={17} /></button>
      {open && (
        <div role="group" aria-label="Chọn cột">
          <strong>Cột hiển thị</strong>
          {Object.entries({ ...columns, phone: 'Số điện thoại' }).map(([key, name]) => (
            <label key={key}><input type="checkbox" checked={visible.includes(key)} onChange={() => toggle(key)} />{name}</label>
          ))}
          <button className="ov-link" onClick={() => setVisible(defaultColumns)}>Khôi phục mặc định</button>
        </div>
      )}
    </div>
  )
}

export function ToolbarSearch({ value, setValue, onSearch, placeholder = 'Tìm theo mã đơn hàng' }) {
  const input = useRef(null)
  useEffect(() => {
    const shortcut = event => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey ||
          event.target.closest('input,select,textarea,dialog,[contenteditable]')) return
      event.preventDefault()
      input.current.focus()
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [])
  return (
    <form className="bk-search" role="search" onSubmit={event => {
      event.preventDefault()
      onSearch(value.trim())
    }}>
      <button aria-label="Tìm kiếm"><Search size={18} /></button>
      <input ref={input} value={value} aria-label={placeholder} placeholder={placeholder}
        onChange={e => setValue(e.target.value)} />
      {value ? (
        <button type="button" aria-label="Xóa từ khóa" onClick={() => {
          setValue('')
          onSearch('')
          input.current.focus()
        }}><X size={16} /></button>
      ) : <kbd>/</kbd>}
    </form>
  )
}

export function BookingToolbar({ query, counts, change, term, setTerm, openFilters, visible, setVisible }) {
  const { settlementStatus, from, to, dateFilterType } = query
  const hasSettlement = settlementStatus !== 'ALL'
  const hasDates = Boolean(from || to)
  const count = Number(hasSettlement) + Number(hasDates)
  return (
    <>
      <StatusTabs selected={query.status} counts={counts} onSelect={status => change({ status })} />
      <div className="bk-toolbar">
        <ToolbarSearch value={term} setValue={setTerm} onSearch={bookingCode => change({ bookingCode })} />
        <button className="ov-btn" onClick={openFilters} aria-haspopup="dialog">
          <SlidersHorizontal size={17} /> Bộ lọc {count > 0 && <b>{count}</b>}
        </button>
        <ChoiceMenu className="bk-sort" buttonClassName="ov-btn" label="Sắp xếp"
          options={sortOptions} selected={query.sort} onSelect={sort => change({ sort })}>
          <ArrowUpDown size={16} /><span className="sr-only">Sắp xếp theo </span>{sorts[query.sort]}
        </ChoiceMenu>
        <ColumnPicker visible={visible} setVisible={setVisible} />
      </div>
      {count > 0 && (
        <div className="bk-filters">
          {hasSettlement && <button onClick={() => change({ settlementStatus: 'ALL' })}>{settlementLabel(settlementStatus)} <X /></button>}
          {hasDates && <button onClick={() => change({ from: '', to: '' })}>
            {dateFilterType === 'STARTS_AT' ? 'Ngày hẹn' : 'Ngày tạo'} · {rangeLabel(query)} <X />
          </button>}
          <button onClick={() => change(initialFilters)}>Xóa bộ lọc</button>
        </div>
      )}
    </>
  )
}
