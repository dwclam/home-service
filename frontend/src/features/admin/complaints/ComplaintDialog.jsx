import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

export function ComplaintDialog({ title, children, drawer = false, busy = false, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog ref={ref} className={'ov-dialog ' + (drawer ? 'ov-drawer' : 'cp-modal')}
      aria-label={title}
      onCancel={event => {
        event.preventDefault()
        if (!busy) onClose()
      }}
      onClick={event => {
        if (!busy && event.target === ref.current) onClose()
      }}>
      <div>
        <div className="ov-cap">
          <h2>{title}</h2>
          <button type="button" disabled={busy} onClick={onClose} aria-label="Đóng"><X size={19} /></button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
