import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  approveProviderApplication,
  rejectProviderApplication,
  reissueProviderCredentials,
} from '../providerApplicationApi'

const actions = {
  approve: {
    title: 'Duyệt hồ sơ',
    confirm: 'Xác nhận duyệt',
    message: 'Nestify sẽ tạo tài khoản đối tác và gửi mật khẩu tạm đến',
    submit: approveProviderApplication,
  },
  reject: {
    title: 'Từ chối hồ sơ',
    confirm: 'Xác nhận từ chối',
    message: 'Đối tác sẽ nhận lý do từ chối qua email',
    submit: rejectProviderApplication,
  },
  reissue: {
    title: 'Cấp lại mật khẩu tạm',
    confirm: 'Xác nhận cấp lại',
    message: 'Mật khẩu tạm cũ sẽ hết hiệu lực. Nestify sẽ gửi mật khẩu mới đến',
    submit: reissueProviderCredentials,
  },
}

export function ApplicationDecision({ item, action, onClose, onSuccess, onConflict }) {
  const dialog = useRef(null)
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const rejecting = action === 'reject'
  const config = actions[action]

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    if (rejecting) element.querySelector('textarea').focus()
    return () => element.close()
  }, [rejecting])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    if (rejecting && !reason.trim()) {
      setError('Vui lòng nhập lý do từ chối.')
      event.currentTarget.elements.reason.focus()
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await config.submit(item.id, reason.trim())
      onSuccess(result, item, action)
    } catch (err) {
      const { status, data } = err.response || {}
      if (status === 409 || status === 404) {
        toast.error(data?.message || 'Hồ sơ đã thay đổi. Đang tải lại danh sách.')
        onConflict()
        return
      }
      // Khi gửi thư từ chối thất bại, backend chưa lưu quyết định. Giữ lý do để thử lại.
      const mailFailed = rejecting && (status === 503 || data?.code === 'EMAIL_DELIVERY_FAILED')
      const fallback = mailFailed
        ? 'Không gửi được email. Quyết định chưa được lưu, vui lòng thử lại.'
        : 'Không thể xử lý hồ sơ. Vui lòng thử lại.'
      setError(data?.fieldErrors?.reason || data?.message || fallback)
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} className="ov-dialog pa-modal" aria-labelledby="pa-decision-title"
      onCancel={e => { e.preventDefault(); if (!busy) onClose() }}
      onClick={e => { if (e.target === dialog.current && !busy) onClose() }}>
      <form className="pa-form" onSubmit={submit}>
        <header>
          <h2 id="pa-decision-title">{config.title}</h2>
          <button type="button" disabled={busy} aria-label="Đóng" onClick={onClose}><X size={20} /></button>
        </header>
        <div className="pa-inside">
          <h3>{item.businessName}</h3>
          <p>{config.message} <b>{item.email}</b>.</p>
          {rejecting && (
            <>
              <label htmlFor="pa-reason">Lý do từ chối <em>*</em></label>
              <textarea name="reason" id="pa-reason" rows={4} value={reason} maxLength={2000}
                aria-required="true" disabled={busy} aria-invalid={!!error} aria-describedby="pa-error"
                placeholder="Nêu rõ thông tin còn thiếu hoặc chưa phù hợp…"
                onChange={e => { setReason(e.target.value); setError('') }} />
            </>
          )}
          {(rejecting || error) && (
            <div className="pa-validation">
              <span id="pa-error" role="alert">{error}</span>
              {rejecting && <small>{reason.length} / 2.000</small>}
            </div>
          )}
        </div>
        <footer className="pa-actions">
          <button type="button" className="ov-btn" disabled={busy} onClick={onClose}>Hủy</button>
          <button type="submit" className={'ov-btn ' + (rejecting ? 'pa-red' : 'ov-primary')} disabled={busy}>
            {busy ? 'Đang xử lý…' : config.confirm}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
