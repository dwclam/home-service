import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'

/**
 * Lightbox xem ảnh toàn màn hình theo phong cách Messenger / Instagram.
 * Render qua React Portal vào document.body để không bao giờ bị cắt bởi
 * container có overflow-hidden hoặc CSS transform.
 *
 * @param {object} props
 * @param {Array<{ url: string, caption?: string, sender?: string, timestamp?: string }>} props.images
 * @param {number} props.initialIndex
 * @param {() => void} props.onClose
 */
const ImageLightboxContent = ({ images, initialIndex = 0, onClose }) => {
  const safeInitial = Math.min(Math.max(0, initialIndex), Math.max(0, images.length - 1))
  const [currentIndex, setCurrentIndex] = useState(safeInitial)
  const [zoomed, setZoomed] = useState(false)

  const total = images.length
  const current = images[currentIndex] || images[0]
  const hasMultiple = total > 1

  const goPrev = () => {
    setZoomed(false)
    setCurrentIndex((prev) => (prev - 1 + total) % total)
  }

  const goNext = () => {
    setZoomed(false)
    setCurrentIndex((prev) => (prev + 1) % total)
  }

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.()
      } else if (event.key === 'ArrowLeft' && total > 1) {
        setZoomed(false)
        setCurrentIndex((prev) => (prev - 1 + total) % total)
      } else if (event.key === 'ArrowRight' && total > 1) {
        setZoomed(false)
        setCurrentIndex((prev) => (prev + 1) % total)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose, total])

  if (!current?.url) return null

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Xem ảnh phóng to"
      className="fixed inset-0 z-[9999] flex flex-col bg-black/92 backdrop-blur-md text-white select-none animate-[fadeIn_160ms_ease-out]"
      onClick={() => onClose?.()}
    >
      {/* Top Glass Header (Messenger / Instagram style) */}
      <div
        className="flex items-center justify-between gap-4 px-4 sm:px-6 h-16 shrink-0 bg-gradient-to-b from-black/75 via-black/40 to-transparent"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex items-center gap-3">
          {current.sender && (
            <div className="h-9 w-9 rounded-full bg-white/15 border border-white/15 flex items-center justify-center text-xs font-bold text-white shrink-0">
              {current.sender.trim().charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {current.sender && (
                <p className="text-sm font-semibold text-white truncate">
                  {current.sender}
                </p>
              )}
              {hasMultiple && (
                <span className="inline-flex items-center rounded-full bg-white/12 px-2 py-0.5 text-[11px] font-medium text-white/85 tabular-nums">
                  {currentIndex + 1} / {total}
                </span>
              )}
            </div>
            {current.timestamp && (
              <p className="text-xs text-white/65 tabular-nums">
                {current.timestamp}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setZoomed((prev) => !prev)}
            title={zoomed ? 'Thu nhỏ' : 'Phóng to'}
            aria-label={zoomed ? 'Thu nhỏ ảnh' : 'Phóng to ảnh'}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/90 hover:bg-white/20 hover:text-white transition-colors cursor-pointer"
          >
            {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
          </button>

          <a
            href={current.url}
            download
            title="Tải ảnh xuống"
            aria-label="Tải ảnh xuống"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/90 hover:bg-white/20 hover:text-white transition-colors"
          >
            <Download className="w-4 h-4" />
          </a>

          <a
            href={current.url}
            target="_blank"
            rel="noopener noreferrer"
            title="Mở ảnh ở tab mới"
            aria-label="Mở ảnh ở tab mới"
            className="hidden sm:flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/90 hover:bg-white/20 hover:text-white transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
          </a>

          <button
            type="button"
            onClick={() => onClose?.()}
            title="Đóng (Esc)"
            aria-label="Đóng xem ảnh"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer ml-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Stage */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center px-4 sm:px-16 py-2 overflow-hidden">
        {hasMultiple && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              goPrev()
            }}
            aria-label="Ảnh trước"
            className="absolute left-3 sm:left-5 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-sm border border-white/10 hover:bg-white/25 transition-all cursor-pointer active:scale-95"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        <div
          className={`flex max-h-full max-w-full items-center justify-center ${
            zoomed ? 'overflow-auto' : 'overflow-hidden'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <img
            src={current.url}
            alt={current.caption || 'Ảnh phóng to'}
            onClick={() => setZoomed((prev) => !prev)}
            className={`rounded-xl shadow-[0_24px_80px_rgba(0,0,0,0.65)] transition-transform duration-200 ease-out ${
              zoomed
                ? 'max-h-none max-w-none scale-100 h-auto w-[min(1280px,94vw)] cursor-zoom-out'
                : 'max-h-[calc(100vh-11rem)] max-w-[min(1100px,90vw)] object-contain cursor-zoom-in'
            }`}
          />
        </div>

        {hasMultiple && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              goNext()
            }}
            aria-label="Ảnh tiếp theo"
            className="absolute right-3 sm:right-5 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-sm border border-white/10 hover:bg-white/25 transition-all cursor-pointer active:scale-95"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>

      {/* Caption & Bottom Filmstrip (Messenger style) */}
      <div
        className="shrink-0 px-4 pb-4 pt-2 flex flex-col items-center gap-3 bg-gradient-to-t from-black/75 via-black/35 to-transparent"
        onClick={(e) => e.stopPropagation()}
      >
        {current.caption && (
          <p className="max-w-2xl text-center text-sm text-white/90 leading-relaxed line-clamp-2 px-3">
            {current.caption}
          </p>
        )}

        {hasMultiple && (
          <div className="flex items-center gap-2 max-w-full overflow-x-auto py-1 px-2">
            {images.map((item, idx) => {
              const active = idx === currentIndex
              return (
                <button
                  key={`${item.url}-${idx}`}
                  type="button"
                  onClick={() => {
                    setZoomed(false)
                    setCurrentIndex(idx)
                  }}
                  aria-label={`Chọn ảnh ${idx + 1}`}
                  className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-lg transition-all cursor-pointer ${
                    active
                      ? 'ring-2 ring-white scale-105 opacity-100'
                      : 'opacity-45 hover:opacity-80'
                  }`}
                >
                  <img
                    src={item.url}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}

export const ImageLightbox = ({ isOpen, images = [], initialIndex = 0, onClose }) => {
  if (!isOpen || !Array.isArray(images) || images.length === 0) {
    return null
  }
  return (
    <ImageLightboxContent
      key={`${initialIndex}-${images.length}`}
      images={images}
      initialIndex={initialIndex}
      onClose={onClose}
    />
  )
}

export default ImageLightbox
