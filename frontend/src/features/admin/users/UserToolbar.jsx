import { useEffect, useState } from 'react'
import { ChoiceMenu, ToolbarSearch } from '../bookings/BookingToolbar'
import { roleLabels, statusLabels } from './userAccounts'

const types = [['', 'Tất cả vai trò'], ...Object.entries(roleLabels)]
const tabs = [['', 'Tất cả'], ...Object.entries(statusLabels)]

export function UserToolbar({ filters, onChange, onReset }) {
  const { type, keyword, status } = filters
  const [search, setSearch] = useState(keyword)
  const [previousKeyword, setPreviousKeyword] = useState(keyword)
  // Đồng bộ khi điều hướng, giữ khoảng trắng giữa các từ khi đang gõ.
  if (previousKeyword !== keyword) {
    setPreviousKeyword(keyword)
    if (search.trim() !== keyword) setSearch(keyword)
  }

  useEffect(() => {
    if (search.trim() === keyword) return
    const timer = setTimeout(() => onChange({ keyword: search.trim() }, true), 350)
    return () => clearTimeout(timer)
  }, [search, keyword, onChange])

  function apply(patch) {
    const next = { keyword: search.trim(), ...patch }
    setSearch(next.keyword)
    onChange(next)
  }

  return (
    <>
      <div className="bk-tabs" role="group" aria-label="Trạng thái tài khoản">
        {tabs.map(([value, label]) => (
          <button key={value} aria-pressed={status === value} onClick={() => apply({ status: value })}>
            {label}
          </button>
        ))}
      </div>
      <div className="bk-toolbar" onKeyDown={event => {
        if (event.key === 'Escape' && event.target.matches('input')) apply({ keyword: '' })
      }}>
        <ToolbarSearch placeholder="Tìm theo tên hoặc email" value={search}
          setValue={setSearch} onSearch={value => apply({ keyword: value })} />
        <div className="usr-filters">
          {(type || status || search) && (
            <button className="ov-link" onClick={() => {
              setSearch('')
              onReset()
            }}>Đặt lại</button>
          )}
          <ChoiceMenu className="usr-roles" buttonClassName="ov-btn" label="Vai trò" options={types}
            selected={type} onSelect={value => apply({ type: value })}>
            <span className="sr-only">Lọc theo vai trò, </span>{roleLabels[type] || 'Tất cả vai trò'}
          </ChoiceMenu>
        </div>
      </div>
    </>
  )
}
