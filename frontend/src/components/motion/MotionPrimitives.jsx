import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

/**
 * Thanh tiến độ cuộn trang siêu mảnh 2px nằm sát dưới header (GPU scaleX).
 */
export const ScrollProgressBar = () => {
  const barRef = useRef(null)

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    let rafId = null

    const update = () => {
      rafId = null
      const el = barRef.current
      if (!el) return
      const doc = document.documentElement
      const scrollTop = window.scrollY || doc.scrollTop || 0
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight)
      const ratio = doc.scrollHeight <= window.innerHeight + 24
        ? 0
        : Math.min(1, Math.max(0, scrollTop / maxScroll))
      el.style.transform = `scaleX(${ratio})`
      el.style.opacity = ratio > 0.005 ? '1' : '0'
    }

    const onScroll = () => {
      if (rafId == null) {
        rafId = window.requestAnimationFrame(update)
      }
    }

    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      if (rafId != null) window.cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  return (
    <div className="nestify-scroll-progress" aria-hidden="true">
      <div
        ref={barRef}
        className="nestify-scroll-progress-bar transition-opacity duration-200"
        style={{ transform: 'scaleX(0)', opacity: 0 }}
      />
    </div>
  )
}

/**
 * Thẻ tương tác theo dõi tọa độ con trỏ tạo ánh sáng gương tinh tế (Linear / Stripe style).
 * Giữ viền sắc nét 8px, không dùng bo tròn quá khổ hay glow loang lổ.
 */
export const SpotlightCard = ({
  as: Component = 'div',
  children,
  className = '',
  interactive = true,
  topAccent = false,
  style,
  ...props
}) => {
  const cardRef = useRef(null)

  const handlePointerMove = useCallback((event) => {
    if (event.pointerType === 'touch') return
    const node = cardRef.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    node.style.setProperty('--mx', `${x.toFixed(1)}px`)
    node.style.setProperty('--my', `${y.toFixed(1)}px`)
  }, [])

  return (
    <Component
      ref={cardRef}
      onPointerMove={handlePointerMove}
      style={style}
      className={`${
        interactive ? 'nestify-card-interactive' : 'nestify-card'
      } nestify-spotlight ${topAccent ? 'nestify-top-accent' : ''} ${className}`.trim()}
      {...props}
    >
      {children}
    </Component>
  )
}

/**
 * Thanh Tab kiến trúc với vạch/nền trượt mượt mà theo nút đang chọn (FLIP transform).
 */
export const SlidingTabs = ({
  items = [],
  value,
  onChange,
  variant = 'underline',
  className = '',
  ariaLabel = 'Bộ lọc',
}) => {
  const containerRef = useRef(null)
  const itemRefs = useRef({})
  const [indicator, setIndicator] = useState({ left: 0, width: 0, ready: false })

  const measure = useCallback(() => {
    const container = containerRef.current
    const activeNode = itemRefs.current[value]
    if (!container || !activeNode) {
      setIndicator((prev) => (prev.ready ? { ...prev, ready: false } : prev))
      return
    }
    setIndicator({
      left: activeNode.offsetLeft,
      width: activeNode.offsetWidth,
      ready: true,
    })
  }, [value])

  useLayoutEffect(() => {
    measure()
  }, [measure, items])

  useEffect(() => {
    const container = containerRef.current
    if (!container || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(() => measure())
    ro.observe(container)
    window.addEventListener('resize', measure, { passive: true })
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [measure])

  if (variant === 'segmented') {
    return (
      <div
        ref={containerRef}
        role="tablist"
        aria-label={ariaLabel}
        className={`relative inline-flex items-center p-1 bg-[#f1f6fe] border border-[#dce7f5] rounded-[6px] overflow-x-auto max-w-full ${className}`.trim()}
      >
        {indicator.ready && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-[4px] bg-primary-600 shadow-[0_2px_8px_-2px_rgba(17,99,237,0.5)] transition-[transform,width] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)]"
            style={{
              transform: `translateX(${indicator.left}px)`,
              width: `${indicator.width}px`,
            }}
          />
        )}
        {items.map((item) => {
          const isActive = item.key === value
          return (
            <button
              key={item.key}
              ref={(el) => {
                if (el) itemRefs.current[item.key] = el
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange?.(item.key)}
              className={`relative z-10 h-8 px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 rounded-[4px] transition-colors duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30 ${
                isActive
                  ? 'text-white'
                  : 'text-neutral-600 hover:text-primary-700'
              }`}
            >
              {item.label}
              {item.count != null && (
                <span
                  className={`ml-1.5 text-[11px] tabular-nums ${
                    isActive ? 'text-white/85' : 'text-neutral-400'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`relative flex items-center gap-1 border-b border-[#e1ebf7] overflow-x-auto ${className}`.trim()}
    >
      {indicator.ready && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 h-[2px] bg-primary-600 transition-[transform,width] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{
            transform: `translateX(${indicator.left}px)`,
            width: `${indicator.width}px`,
          }}
        />
      )}
      {items.map((item) => {
        const isActive = item.key === value
        return (
          <button
            key={item.key}
            ref={(el) => {
              if (el) itemRefs.current[item.key] = el
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange?.(item.key)}
            className={`relative z-10 px-3.5 py-2.5 text-xs sm:text-sm whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer outline-none focus-visible:bg-[#f4f8ff] ${
              isActive
                ? 'font-bold text-primary-700'
                : 'font-medium text-neutral-600 hover:text-ink'
            }`}
          >
            {item.label}
            {item.count != null && (
              <span
                className={`ml-1.5 text-[11px] tabular-nums ${
                  isActive ? 'text-primary-600' : 'text-neutral-400'
                }`}
              >
                ({item.count})
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Biểu tượng dấu tích SVG tự vẽ nét (stroke-dashoffset) — dành cho bước hoàn tất / thanh toán thành công.
 */
export const AnimatedCheckmark = ({
  size = 44,
  strokeColor = '#059669',
  bgClass = 'bg-emerald-50 border border-emerald-200/80',
  className = '',
}) => (
  <span
    className={`inline-flex items-center justify-center rounded-[6px] shrink-0 ${bgClass} ${className}`.trim()}
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <svg
      width={Math.round(size * 0.62)}
      height={Math.round(size * 0.62)}
      viewBox="0 0 52 52"
      fill="none"
    >
      <circle
        className="nestify-check-circle"
        cx="26"
        cy="26"
        r="22"
        stroke={strokeColor}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        className="nestify-check-path"
        d="M16 26.5L23 33.5L36.5 19.5"
        stroke={strokeColor}
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </span>
)

/**
 * Hiển thị số tiền VND cuộn mượt (cubic-out 360ms, tabular-nums, tôn trọng prefers-reduced-motion).
 */
export const CountUpVnd = ({ value = 0, suffix = ' đ', className = '' }) => {
  const target = Number(value || 0)
  const [display, setDisplay] = useState(target)
  const prevRef = useRef(target)

  useEffect(() => {
    const startVal = prevRef.current
    prevRef.current = target
    if (startVal === target) {
      return undefined
    }

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    if (reduced || typeof window === 'undefined') {
      const immediateTimer = setTimeout(() => setDisplay(target), 0)
      return () => clearTimeout(immediateTimer)
    }

    const duration = 360
    const startTime = performance.now()
    let rafId = null

    const tick = (now) => {
      const progress = Math.min(1, (now - startTime) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplay(Math.round(startVal + (target - startVal) * eased))
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick)
      }
    }

    rafId = window.requestAnimationFrame(tick)
    return () => {
      if (rafId != null) window.cancelAnimationFrame(rafId)
    }
  }, [target])

  return (
    <span className={`tabular-nums ${className}`.trim()}>
      {new Intl.NumberFormat('vi-VN').format(display)}
      {suffix}
    </span>
  )
}

/**
 * Khối phần tử danh sách vào nhịp theo thứ tự (stagger có giới hạn tối đa 320ms).
 */
export const StaggerItem = ({
  index = 0,
  stepMs = 45,
  maxDelayMs = 320,
  className = '',
  children,
}) => {
  const delay = Math.min(index * stepMs, maxDelayMs)
  return (
    <div
      className={`nestify-stagger-item ${className}`.trim()}
      style={{ animationDelay: `${delay}ms` }}
    >
      {children}
    </div>
  )
}
