import { useLayoutEffect, useRef } from 'react'
import { Ellipsis } from 'lucide-react'
import toast from 'react-hot-toast'
import { formatDateVi, formatTimeVi } from '../../../lib/date'
import { PageControls } from '../payments/PaymentList'
import { usePicker } from '../usePicker'
import { UserIdentity, UserStatus } from './UserIdentity'
import { getAccessAction, roleLabels } from './userAccounts'

async function copyEmail(email) {
  try {
    await navigator.clipboard.writeText(email)
    toast.success('Đã sao chép email.', { position: 'top-center' })
  } catch {
    toast.error('Không thể sao chép tự động. Bạn có thể chọn email trong chi tiết tài khoản.')
  }
}

function UserActions({ user, currentId, onOpen }) {
  const { open, setOpen, wrapper } = usePicker()
  const trigger = useRef(null)
  const menu = useRef(null)
  const action = getAccessAction(user, currentId)
  const details = () => onOpen({ user })

  useLayoutEffect(() => {
    if (!open) return
    const bounds = trigger.current.closest('.usr-scroll').getBoundingClientRect()
    const button = trigger.current.getBoundingClientRect()
    const height = menu.current.offsetHeight
    if (button.bottom + height + 4 > bounds.bottom) {
      menu.current.style.top = Math.max(bounds.top - button.top, -height - 4) + 'px'
    }
  }, [open])

  function close() {
    setOpen(false)
    trigger.current.focus({ preventScroll: true })
  }

  return (
    <div className="usr-actions" onClick={event => event.stopPropagation()}>
      <button className="ov-link" aria-haspopup="dialog" onClick={details}>Chi tiết</button>
      <div className="usr-more" ref={wrapper} onKeyDown={event => {
        if (event.key === 'Escape' && open) close()
      }}>
        <button ref={trigger} aria-expanded={open} onClick={() => setOpen(!open)} aria-label={'Thao tác với ' + user.email}>
          <Ellipsis size={19} />
        </button>
        {open && (
          <div ref={menu} className="usr-menu" onClick={close}>
            <button className="usr-mobile" aria-haspopup="dialog" onClick={details}>Chi tiết tài khoản</button>
            <button onClick={() => copyEmail(user.email)}>Sao chép email</button>
            {action && (
              <button className={user.status === 'ACTIVE' ? 'usr-lock' : 'usr-unlock'} aria-haspopup="dialog"
                onClick={() => onOpen({ user, direct: true })}>{action}</button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function lastLogin(value) {
  if (!value) return 'Chưa đăng nhập'
  const date = formatDateVi(value)
  return (date === formatDateVi(new Date()) ? 'Hôm nay' : date) + ' · ' + formatTimeVi(value)
}

export function UserList({ data, currentId, selectedId, onOpen, onChange }) {
  return (
    <>
      <div className="usr-scroll">
        <table aria-label="Người dùng">
          <thead>
            <tr>
              <th scope="col">Tài khoản</th>
              <th scope="col" className="usr-role">Vai trò</th>
              <th scope="col" className="usr-state">Trạng thái</th>
              <th scope="col" className="usr-created">Ngày tạo</th>
              <th scope="col" className="usr-last">Đăng nhập gần nhất</th>
              <th scope="col" className="usr-options">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map(user => (
              <tr key={user.id} data-selected={user.id === selectedId} onClick={() => onOpen({ user })}>
                <td>
                  <button aria-haspopup="dialog"><UserIdentity user={user} /></button>
                </td>
                <td className="usr-role">{roleLabels[user.accountType] || 'Không xác định'}</td>
                <td className="usr-state"><UserStatus status={user.status} /></td>
                <td className="usr-created">{formatDateVi(user.createdAt)}</td>
                <td className="usr-last">{lastLogin(user.lastLoginAt)}</td>
                <td className="usr-options">
                  <UserActions user={user} currentId={currentId} onOpen={onOpen} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PageControls data={data} itemName="tài khoản" sizeOptions={null} onChange={onChange} />
    </>
  )
}
