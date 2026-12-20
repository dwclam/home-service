import { useLayoutEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

const HASH_SETTLE_TIMEOUT_MS = 4000
const POSITION_DRIFT_THRESHOLD_PX = 4
const USER_SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
  'Spacebar',
])

const decodeHashTarget = (hash) => {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

const getElementDocTop = (element) =>
  element.getBoundingClientRect().top + window.scrollY

export const ScrollToTop = () => {
  const { pathname, search, hash, key } = useLocation()
  const prevRouteRef = useRef({
    pathname: null,
    search: null,
    hash: null,
    key: null,
    isSamePage: false,
  })

  useLayoutEffect(() => {
    const prev = prevRouteRef.current

    // Không có hash: cuộn tức thì về đầu trang mỗi khi đổi route
    if (!hash) {
      const routeChanged =
        prev.pathname !== pathname ||
        prev.search !== search ||
        prev.hash !== hash

      prevRouteRef.current = {
        pathname,
        search,
        hash,
        key,
        isSamePage: false,
      }

      if (pathname === '/') {
        // Bấm lại “Trang chủ” vẫn cuộn lên đầu sau khung cuộn của “Cách hoạt động”.
        const frame = window.requestAnimationFrame(() => {
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
        })
        return () => window.cancelAnimationFrame(frame)
      }

      if (routeChanged) {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
        document.documentElement.scrollTop = 0
        document.body.scrollTop = 0
      }
      return undefined
    }

    // Có hash: cuộn tới phần tử đích và tự căn lại nếu các section phía trên
    // (ví dụ Danh mục dịch vụ, Dịch vụ phổ biến) tải bất đồng bộ làm dịch chuyển layout
    const isSamePage =
      prev.key === key
        ? prev.isSamePage
        : prev.pathname === pathname && prev.search === search

    prevRouteRef.current = {
      pathname,
      search,
      hash,
      key,
      isSamePage,
    }

    const targetId = decodeHashTarget(hash)
    if (!targetId) return undefined

    let isCancelled = false
    let hasScrolledToTarget = false
    let lastTargetDocTop = null
    let rafId = null
    let resizeObserver = null
    let mutationObserver = null
    let timeoutId = null

    const scrollToTarget = (element, behavior) => {
      element.scrollIntoView({ behavior, block: 'start' })
      hasScrolledToTarget = true
      lastTargetDocTop = getElementDocTop(element)
    }

    const alignTarget = (behavior = 'instant') => {
      if (isCancelled) return
      const element = document.getElementById(targetId)
      if (!element) return

      const currentDocTop = getElementDocTop(element)
      if (!hasScrolledToTarget) {
        scrollToTarget(element, behavior)
        return
      }

      if (
        lastTargetDocTop === null ||
        Math.abs(currentDocTop - lastTargetDocTop) > POSITION_DRIFT_THRESHOLD_PX
      ) {
        scrollToTarget(element, 'instant')
      }
    }

    const scheduleRealign = () => {
      if (isCancelled || rafId !== null) return
      rafId = window.requestAnimationFrame(() => {
        rafId = null
        alignTarget('instant')
      })
    }

    function handleKeyDown(event) {
      if (USER_SCROLL_KEYS.has(event.key)) {
        cleanup()
      }
    }

    function cleanup() {
      if (isCancelled) return
      isCancelled = true
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      resizeObserver?.disconnect()
      mutationObserver?.disconnect()
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId)
        timeoutId = null
      }
      window.removeEventListener('wheel', cleanup)
      window.removeEventListener('touchstart', cleanup)
      window.removeEventListener('pointerdown', cleanup)
      window.removeEventListener('keydown', handleKeyDown)
    }

    const initialElement = document.getElementById(targetId)
    if (initialElement) {
      scrollToTarget(initialElement, isSamePage ? 'smooth' : 'instant')
    } else if (!isSamePage) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
      document.documentElement.scrollTop = 0
      document.body.scrollTop = 0
    }

    if (typeof ResizeObserver !== 'undefined' && document.body) {
      resizeObserver = new ResizeObserver(() => {
        scheduleRealign()
      })
      resizeObserver.observe(document.body)
    }

    if (typeof MutationObserver !== 'undefined' && document.body) {
      mutationObserver = new MutationObserver(() => {
        scheduleRealign()
      })
      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
      })
    }

    window.addEventListener('wheel', cleanup, { passive: true })
    window.addEventListener('touchstart', cleanup, { passive: true })
    window.addEventListener('pointerdown', cleanup, { passive: true })
    window.addEventListener('keydown', handleKeyDown)

    timeoutId = window.setTimeout(cleanup, HASH_SETTLE_TIMEOUT_MS)

    return cleanup
  }, [pathname, search, hash, key])

  return null
}

export default ScrollToTop
