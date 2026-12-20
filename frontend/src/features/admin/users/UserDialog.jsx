import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Check, ChevronDown, Copy, Info } from 'lucide-react'
import toast from 'react-hot-toast'
import { ROLES } from '../../../constants/roles'
import { formatDateVi, formatTimeVi } from '../../../lib/date'
import { PaymentDrawer } from '../payments/PaymentDrawer'
import { getAdminUserDetail, suspendAdminUser, unsuspendAdminUser } from '../userApi'
import { suspendUserSchema, unsuspendUserSchema } from '../userSchemas'
import { getAccessAction, roleLabels } from './userAccounts'
import { UserIdentity, UserStatus } from './UserIdentity'

function dateTime(value) {
  return value ? formatDateVi(value) + ' · ' + formatTimeVi(value) : '—'
}

function Field({ label, children, copy }) {
  const [result, setResult] = useState('')
  async function copyValue() {
    try {
      await navigator.clipboard.writeText(String(copy))
      setResult('copied')
    } catch {
      setResult('failed')
    }
  }

  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {children}
        {copy != null && (
          <button type="button" aria-label={'Sao chép ' + label.toLowerCase()} onClick={copyValue}
            onBlur={() => setResult('')}>
            {result === 'copied' ? <Check size={15} /> : <Copy size={14} />}
          </button>
        )}
        {result === 'failed' && <small role="alert">Hãy chọn và sao chép thủ công.</small>}
      </dd>
    </div>
  )
}

function SuspensionReason({ user }) {
  if (user.status !== 'SUSPENDED') return null
  const latest = user.suspensionHistory?.[0]
  // Lần khóa và nhật ký được ghi cùng thời điểm. Không lấy người khóa của lần trước.
  const matches = latest?.action === 'ACCOUNT_SUSPEND' && user.suspendedAt && latest.createdAt === user.suspendedAt
  return (
    <div className="usr-reason">
      <strong>Lý do khóa</strong>
      <p>{user.suspensionReason || 'Chưa có lý do'}</p>
      <div className="usr-lock-info">
        <span>Người khóa</span>
        <div>
          <strong>{matches ? latest.adminDisplayName : 'Chưa xác định'}</strong>
          {matches && <small>{latest.adminEmail}</small>}
        </div>
        {user.suspendedAt && <><span>Thời gian</span><time dateTime={user.suspendedAt}>{dateTime(user.suspendedAt)}</time></>}
      </div>
    </div>
  )
}

function SuspensionHistory({ events }) {
  if (!events?.length) return null
  return (
    <details className="usr-history">
      <summary>Lịch sử khóa/mở khóa <ChevronDown size={16} /></summary>
      <ol>
        {events.map(event => (
          <li key={event.id}>
            <div>
              <strong>{event.action === 'ACCOUNT_SUSPEND' ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}</strong>
              <time dateTime={event.createdAt}>{dateTime(event.createdAt)}</time>
            </div>
            <span>{event.adminDisplayName}</span>
            <small>{event.adminEmail}</small>
            {event.reason && <p>{event.reason}</p>}
          </li>
        ))}
      </ol>
    </details>
  )
}

function accountNote(user, currentId) {
  if (String(user.id) === String(currentId)) return 'Đây là tài khoản bạn đang sử dụng.'
  if (user.accountType === ROLES.ADMIN) return 'Không thể khóa tài khoản quản trị viên.'
  if (user.status === 'PENDING_EMAIL') return 'Tài khoản chưa xác thực email nên chưa thể đăng nhập.'
  if (user.accountType === ROLES.PROVIDER && user.mustChangePassword) {
    return 'Đối tác cần đổi mật khẩu khi đăng nhập lần đầu.'
  }
}

function UserDetails({ user, currentId }) {
  const note = accountNote(user, currentId)
  return (
    <>
      <UserIdentity user={user} />
      <dl>
        <Field label="Vai trò">{roleLabels[user.accountType] || 'Không xác định'}</Field>
        <Field label="Trạng thái"><UserStatus status={user.status} /></Field>
        <Field label="Số điện thoại" copy={user.phone || null}>{user.phone || 'Chưa cập nhật'}</Field>
        <Field label="Mã tài khoản" copy={user.id}>#{user.id}</Field>
      </dl>
      <SuspensionReason user={user} />
      <SuspensionHistory events={user.suspensionHistory} />
      <h3>Đăng nhập và xác thực</h3>
      <dl>
        <Field label="Lần đăng nhập gần nhất">{user.lastLoginAt ? dateTime(user.lastLoginAt) : 'Chưa đăng nhập'}</Field>
        <Field label="Xác thực email">{user.emailVerifiedAt ? dateTime(user.emailVerifiedAt) : 'Chưa xác thực'}</Field>
        <Field label="Yêu cầu đổi mật khẩu">{user.mustChangePassword ? 'Có' : 'Không'}</Field>
      </dl>
      <h3>Thông tin tài khoản</h3>
      <dl>
        <Field label="Ngày tạo">{dateTime(user.createdAt)}</Field>
        <Field label="Cập nhật gần nhất">{dateTime(user.updatedAt)}</Field>
      </dl>
      {note && <p className="usr-note"><Info size={16} />{note}</p>}
    </>
  )
}

function ConfirmAccess({ user, action, onClose, onCancel }) {
  const lock = user.status === 'ACTIVE'
  const verb = lock ? 'khóa' : 'mở khóa'
  const { register, control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(lock ? suspendUserSchema : unsuspendUserSchema),
    defaultValues: { reason: '' },
  })
  const reason = useWatch({ control, name: 'reason' })

  async function submit(values) {
    try {
      const update = lock ? suspendAdminUser : unsuspendAdminUser
      await update(user.id, values)
      toast.success('Đã ' + verb + ' ' + user.email + '.', { id: 'user-access', position: 'top-center' })
      onClose()
    } catch (error) {
      const data = error.response?.data
      if (data?.fieldErrors?.reason) {
        setError('reason', { message: String(data.fieldErrors.reason) }, { shouldFocus: true })
      } else {
        setError('root', { message: data?.message || 'Không thể ' + verb + ' tài khoản lúc này.' })
      }
    }
  }

  return (
    <PaymentDrawer centered title={action} onClose={onCancel} busy={isSubmitting} className="usr-confirm" footer={
      <>
        <button className="ov-btn" disabled={isSubmitting} onClick={onCancel}>Hủy</button>
        <button className={'ov-btn ' + (lock ? 'usr-destructive' : 'ov-primary')} disabled={isSubmitting}
          form="usr-confirm" type="submit">{isSubmitting ? 'Đang xử lý…' : 'Xác nhận ' + verb}</button>
      </>
    }>
      <UserIdentity user={user} />
      <dl>
        <Field label="Vai trò">{roleLabels[user.accountType]}</Field>
        <Field label="Mã tài khoản">#{user.id}</Field>
      </dl>
      <SuspensionReason user={user} />
      <p className="usr-impact">{lock
        ? 'Người dùng sẽ không thể đăng nhập lại cho đến khi được mở khóa.'
        : 'Người dùng có thể đăng nhập lại sau khi tài khoản được mở khóa.'}</p>
      <form id="usr-confirm" onSubmit={handleSubmit(submit)} noValidate>
        <label htmlFor="usr-reason">Lý do {verb}
          {lock ? <span aria-hidden="true">*</span> : <small>(không bắt buộc)</small>}
          <small>{reason.length}/500</small>
        </label>
        <textarea {...register('reason')} id="usr-reason" rows={3} maxLength={500} required={lock} disabled={isSubmitting}
          placeholder={lock ? 'Nhập lý do khóa tài khoản' : 'Nhập lý do nếu cần'}
          aria-invalid={!!errors.reason} aria-describedby={errors.reason ? 'usr-error' : undefined} />
        {errors.reason && <p id="usr-error" role="alert">{errors.reason.message}</p>}
        {errors.root && <p role="alert">{errors.root.message}</p>}
      </form>
    </PaymentDrawer>
  )
}

export function UserDialog({ user, currentId, direct = false, onClose }) {
  const [confirm, setConfirm] = useState(direct)
  const includeSuspensionHistory = !direct || user.status === 'SUSPENDED'
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['user-detail', user.id, includeSuspensionHistory],
    queryFn: ({ signal }) => getAdminUserDetail(user.id, { signal, includeSuspensionHistory }),
    staleTime: 0,
    gcTime: 0,
  })
  const action = data && getAccessAction(data, currentId)
  // Nếu trạng thái đã thay đổi, không biến yêu cầu khóa thành mở khóa hoặc ngược lại.
  const changed = direct && data && data.status !== user.status

  if (confirm && action && !changed) {
    return <ConfirmAccess user={data} action={action} onClose={onClose}
      onCancel={direct ? onClose : () => setConfirm(false)} />
  }

  return (
    <PaymentDrawer title={direct && !data ? getAccessAction(user, currentId) : 'Chi tiết tài khoản'}
      className="usr-detail" centered={direct && !data} onClose={onClose} footer={
        <>
          <button className="ov-btn" onClick={onClose}>Đóng</button>
          {action && !changed && (
            <button className={'ov-btn ' + (data.status === 'ACTIVE' ? 'usr-lock' : 'ov-primary')}
              onClick={() => setConfirm(true)}>{action}</button>
          )}
        </>
      }>
      {isPending ? (
        <div className="ov-empty" role="status">Đang tải thông tin tài khoản…</div>
      ) : error ? (
        <div className="ov-empty" role="alert">
          {error.response?.data?.message || 'Không thể tải chi tiết tài khoản.'}
          <button className="ov-link" onClick={() => refetch()}>Thử tải lại</button>
        </div>
      ) : (
        <>
          {changed && <p className="usr-note" role="alert">Trạng thái đã thay đổi. Hãy làm mới danh sách trước khi tiếp tục.</p>}
          <UserDetails user={data} currentId={currentId} />
        </>
      )}
    </PaymentDrawer>
  )
}
