import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

export function PaymentDrawer({ title, children, footer, onClose, busy = false, centered = false, className = '' }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog ref={ref} className={'ov-dialog ov-drawer' + (centered ? ' pd-modal' : '')} aria-label={title}
      onCancel={event => {
        event.preventDefault()
        if (!busy) onClose()
      }}
      onClick={event => {
        if (!busy && event.target === ref.current) onClose()
      }}>
      <div className={'quick ' + className}>
        <div className="ov-cap">
          <h2>{title}</h2>
          <button aria-label="Đóng" disabled={busy} onClick={onClose}><X size={19} /></button>
        </div>
        <div className="ov-details">{children}</div>
        <footer>{footer}</footer>
      </div>
    </dialog>
  )
}
