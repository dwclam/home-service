import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { PaymentDrawer } from '../../payments/PaymentDrawer'

export function BookingInfoDialog({ title, label = title, className = 'pd-link', children }) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  return (
    <>
      <button className={className} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {label} <ChevronRight size={14} />
      </button>
      {open && (
        <PaymentDrawer centered title={title} onClose={close}
          footer={<button className="ov-btn" onClick={close}>Đóng</button>}>
          {children}
        </PaymentDrawer>
      )}
    </>
  )
}
