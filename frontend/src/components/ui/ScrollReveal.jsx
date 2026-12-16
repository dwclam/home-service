import { useEffect, useRef, useState } from 'react'

export const ScrollReveal = ({
  children,
  className = '',
  delay = 0,
  as: Component = 'div',
}) => {
  const ref = useRef(null)
  const [isVisible, setIsVisible] = useState(() => {
    if (typeof window === 'undefined') return true
    if (typeof window.IntersectionObserver === 'undefined') return true
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      return true
    }
    return false
  })

  useEffect(() => {
    if (isVisible) return undefined
    const node = ref.current
    if (!node || typeof IntersectionObserver === 'undefined') return undefined

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 0.05, rootMargin: '60px 0px' }
    )

    observer.observe(node)
    return () => observer.disconnect()
  }, [isVisible])

  return (
    <Component
      ref={ref}
      className={`nestify-reveal ${isVisible ? 'is-visible' : ''} ${className}`.trim()}
      style={delay > 0 ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </Component>
  )
}

export default ScrollReveal
