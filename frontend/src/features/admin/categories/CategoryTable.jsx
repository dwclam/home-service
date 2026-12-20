import { useRef, useState } from 'react'
import {
  ChevronDown, ChevronRight, CircleCheck, Ellipsis, EyeOff, FoldVertical, UnfoldVertical,
} from 'lucide-react'
import { ToolbarSearch } from '../bookings/BookingToolbar'
import { usePicker } from '../usePicker'
import { CategoryIcon } from './CategoryIcon'

const tabs = [['ALL', 'Tất cả'], ['ACTIVE', 'Hoạt động'], ['INACTIVE', 'Tạm ẩn']]

export function CategoryToolbar({
  counts, status, onStatus, search, onSearch, filtered, results, onReset, branches, expanded, onExpand,
}) {
  const allOpen = branches.every(id => expanded.has(id))
  return (
    <>
      <div className="bk-tabs" role="group" aria-label="Trạng thái danh mục">
        {tabs.map(([key, label], i) => (
          <button key={key} aria-pressed={status === key} onClick={() => onStatus(key)}>
            {label}{counts && <span>{counts[i]}</span>}
          </button>
        ))}
      </div>
      <div className="bk-toolbar">
        <ToolbarSearch placeholder="Tìm theo tên hoặc slug" value={search} setValue={onSearch} onSearch={onSearch} />
        {counts && filtered && (
          <>
            <span className="cat-results" role="status">{results} kết quả</span>
            {results > 0 && <button className="ov-link" onClick={onReset}>Đặt lại</button>}
          </>
        )}
        {counts && !filtered && branches.length > 0 && (
          <button className="ov-link" onClick={() => onExpand(new Set(allOpen ? [] : branches))}>
            {allOpen ? <><FoldVertical size={16} /> Thu gọn tất cả</> : <><UnfoldVertical size={16} /> Mở rộng tất cả</>}
          </button>
        )}
      </div>
    </>
  )
}

function CategoryActions({ row, busy, onEdit, onToggle }) {
  const { category } = row
  const { wrapper, open, setOpen } = usePicker()
  const trigger = useRef(null)
  const [above, setAbove] = useState(false)
  const action = category.active ? 'Tạm ẩn' : 'Kích hoạt'
  const edit = () => onEdit({ category })

  function toggleMenu() {
    const bounds = trigger.current.getBoundingClientRect()
    const bottom = trigger.current.closest('.cat-scroll').getBoundingClientRect().bottom
    setAbove(bottom - bounds.bottom < 148)
    setOpen(!open)
  }

  function close() {
    setOpen(false)
    trigger.current.focus({ preventScroll: true })
  }

  return (
    <div className="cat-actions">
      <button className="ov-link" onClick={edit} aria-label={'Chỉnh sửa ' + category.name}
        disabled={busy} aria-haspopup="dialog">Chỉnh sửa</button>
      <div className="cat-more" ref={wrapper} onKeyDown={event => {
        if (event.key === 'Escape' && open) close()
      }}>
        <button ref={trigger} disabled={busy} aria-expanded={open} onClick={toggleMenu}
          aria-label={'Thao tác với ' + category.name}><Ellipsis size={19} /></button>
        {open && (
          <div className="cat-menu" data-above={above} onClick={close}>
            <button className="cat-mobile" onClick={edit}>Chỉnh sửa</button>
            <button onClick={() => onEdit({ parentId: category.id })}>Thêm danh mục con</button>
            <button onClick={() => onToggle(row)} aria-label={action + ' danh mục ' + category.name}>
              {action} danh mục
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function CategoryName({ row, filtered, expanded, onBranch, onEdit, busy }) {
  const { category, children, ancestors } = row
  const branch = !filtered && children.length > 0
  const nested = !filtered && ancestors.length > 0
  const Chevron = expanded ? ChevronDown : ChevronRight

  return (
    <button className="cat-name" id={'category-' + category.id} data-nested={nested}
      aria-expanded={branch ? expanded : undefined} disabled={!branch && busy}
      onClick={() => branch ? onBranch(category.id) : onEdit({ category })}>
      {!filtered && !nested && <span className="cat-caret">{branch && <Chevron size={16} />}</span>}
      {nested && branch && <Chevron size={15} />}
      <span className="cat-symbol"><CategoryIcon name={category.iconName} /></span>
      <span>
        {filtered && ancestors.length > 0 && <small>{ancestors.map(item => item.name).join(' › ')}</small>}
        {category.name}
        {branch && <span className="cat-count">{children.length} mục con</span>}
        <small className="cat-slug-inline">{category.slug}</small>
      </span>
    </button>
  )
}

export function CategoryTable({ rows, filtered, expanded, onBranch, onEdit, onToggle, busy }) {
  return (
    <div className="cat-scroll">
      <table aria-label="Danh mục dịch vụ">
        <thead>
          <tr>
            <th scope="col">Tên danh mục</th>
            <th scope="col" className="cat-slug">Slug</th>
            <th scope="col" className="cat-status">Trạng thái</th>
            <th scope="col" className="cat-options">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const { category } = row
            return (
              <tr key={category.id} data-active={category.active}
                style={{ '--depth': Math.min(row.ancestors.length, 3) }}>
                <td>
                  <CategoryName row={row} filtered={filtered} expanded={expanded.has(category.id)}
                    onBranch={onBranch} onEdit={onEdit} busy={busy} />
                </td>
                <td className="cat-slug">{category.slug}</td>
                <td className="cat-status">
                  <span>{category.active ? <><CircleCheck size={14} />Hoạt động</> : <><EyeOff size={14} />Tạm ẩn</>}</span>
                </td>
                <td className="cat-options">
                  <CategoryActions row={row} busy={busy} onEdit={onEdit} onToggle={onToggle} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
