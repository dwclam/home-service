import { useEffect, useRef, useState } from 'react'

export function useMenu() {
  const root = useRef(null)
  const trigger = useRef(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    function dismiss(event) {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  return {
    open, close,
    root: { ref: root, onKeyDown: event => { if (event.key === 'Escape' && open) close() } },
    trigger: { ref: trigger, 'aria-expanded': open, onClick: () => setOpen(!open) },
  }
}
