import { useId, useRef, useState } from 'react'
import { ImagePlus, Loader2, Lock, SendHorizontal, X } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  IMAGE_FILE_ACCEPT,
  uploadImageFile,
} from '../../features/uploads/uploadApi'

const MAX_MESSAGE_LENGTH = 2000
const COUNTER_THRESHOLD = 1600

/**
 * Ô soạn thảo và gửi tin nhắn theo phong cách Messenger / Instagram:
 * - Thanh pill gọn gàng, nút chọn ảnh bên trái, nút gửi nổi bật bên phải.
 * - Hỗ trợ chọn ảnh, dán ảnh trực tiếp từ clipboard (Ctrl+V) và kéo-thả ảnh.
 * - An toàn với bộ gõ tiếng Việt (IME/Telex/VNI).
 */
export const ChatComposer = ({
  canSendMessage = false,
  isSending = false,
  onSend,
  allowImageUpload = true,
  placeholder = 'Nhập tin nhắn...',
  lockedMessage = 'Cuộc trò chuyện đã đóng nên không thể gửi thêm tin nhắn.',
  className = '',
}) => {
  const textareaId = useId()
  const fileInputRef = useRef(null)
  const [body, setBody] = useState('')
  const [attachedImageUrl, setAttachedImageUrl] = useState('')
  const [isUploadingImage, setIsUploadingImage] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [validationError, setValidationError] = useState('')

  if (!canSendMessage) {
    return (
      <div
        className={`border-t border-[#edf3fc] bg-[#fafcff] px-4 py-3 text-sm text-neutral-500 flex items-center gap-2 ${className}`.trim()}
      >
        <Lock
          className="w-4 h-4 shrink-0 text-neutral-400"
          aria-hidden="true"
        />
        <span>{lockedMessage}</span>
      </div>
    )
  }

  const processUploadFile = async (file) => {
    if (!file || !allowImageUpload || isSending || isUploadingImage) return
    setValidationError('')
    setIsUploadingImage(true)
    try {
      const uploaded = await uploadImageFile(file)
      if (uploaded?.url) {
        setAttachedImageUrl(uploaded.url)
      }
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Không thể tải ảnh lên. Vui lòng thử lại.'
      setValidationError(msg)
      toast.error(msg)
    } finally {
      setIsUploadingImage(false)
    }
  }

  const handleFileChange = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) {
      processUploadFile(file)
    }
  }

  const handlePaste = (event) => {
    if (!allowImageUpload) return
    const items = event.clipboardData?.items
    if (!items) return
    for (const item of items) {
      if (item.type && item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) {
          event.preventDefault()
          processUploadFile(file)
          return
        }
      }
    }
  }

  const handleDrop = (event) => {
    if (!allowImageUpload) return
    event.preventDefault()
    setIsDragging(false)
    const file = event.dataTransfer?.files?.[0]
    if (file && file.type.startsWith('image/')) {
      processUploadFile(file)
    }
  }

  const submitMessage = async () => {
    if (isSending || isUploadingImage) return

    const trimmed = body.trim()
    if (!trimmed && !attachedImageUrl) {
      setValidationError('Nội dung tin nhắn không được để trống')
      return
    }
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      setValidationError(
        `Nội dung tin nhắn tối đa ${MAX_MESSAGE_LENGTH} ký tự`
      )
      return
    }

    setValidationError('')
    const result = await onSend?.(
      attachedImageUrl
        ? { body: trimmed, attachmentUrl: attachedImageUrl }
        : trimmed
    )
    if (result?.ok !== false) {
      setBody('')
      setAttachedImageUrl('')
      setValidationError('')
    } else if (result?.error) {
      setValidationError(result.error)
    }
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    submitMessage()
  }

  const handleKeyDown = (event) => {
    if (event.key !== 'Enter') return
    if (
      event.shiftKey ||
      event.nativeEvent?.isComposing ||
      event.keyCode === 229
    ) {
      return
    }
    event.preventDefault()
    submitMessage()
  }

  const showCounter = body.length > COUNTER_THRESHOLD
  const isOverLimit = body.trim().length > MAX_MESSAGE_LENGTH
  const canSubmit =
    !isSending &&
    !isUploadingImage &&
    (Boolean(body.trim()) || Boolean(attachedImageUrl))

  return (
    <form
      onSubmit={handleSubmit}
      onDragOver={(e) => {
        if (!allowImageUpload) return
        e.preventDefault()
        setIsDragging(true)
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`border-t border-[#edf3fc] bg-white px-3.5 py-3 sm:px-4 space-y-2 transition-colors ${
        isDragging ? 'bg-[#eef5ff]' : ''
      } ${className}`.trim()}
      noValidate
    >
      {/* Khung thanh nhập kiểu Messenger / Instagram */}
      <div
        className={`rounded-2xl border transition-[border-color,box-shadow] duration-150 ${
          validationError || isOverLimit
            ? 'border-red-400 bg-white ring-2 ring-red-500/15'
            : isDragging
              ? 'border-primary-500 bg-white ring-2 ring-primary-500/20'
              : 'border-[#dce7f5] bg-[#f7faff] focus-within:border-primary-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-primary-500/15'
        }`}
      >
        {/* Dải xem trước ảnh đính kèm gọn gàng bên trong khung soạn thảo */}
        {(attachedImageUrl || isUploadingImage) && (
          <div className="px-3.5 pt-3 pb-1 flex items-center gap-3">
            {isUploadingImage ? (
              <div className="flex h-16 w-16 flex-col items-center justify-center gap-1 rounded-xl border border-[#dce7f5] bg-white text-primary-600 shadow-xs">
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span className="text-[10px] font-medium">Đang tải</span>
              </div>
            ) : (
              <div className="relative group inline-block">
                <img
                  src={attachedImageUrl}
                  alt="Ảnh đính kèm"
                  className="h-16 w-16 rounded-xl object-cover border border-black/10 shadow-xs"
                />
                <button
                  type="button"
                  onClick={() => setAttachedImageUrl('')}
                  disabled={isSending}
                  aria-label="Xóa ảnh đính kèm"
                  className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-neutral-900/90 text-white shadow-sm hover:bg-red-600 transition-colors cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex items-end gap-1.5 px-2 py-1.5">
          {allowImageUpload && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept={IMAGE_FILE_ACCEPT}
                onChange={handleFileChange}
                className="hidden"
                tabIndex={-1}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSending || isUploadingImage}
                title="Gửi ảnh (hoặc dán Ctrl+V / kéo thả)"
                aria-label="Đính kèm ảnh"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-primary-600 transition-colors hover:bg-primary-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25"
              >
                {isUploadingImage ? (
                  <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
                ) : (
                  <ImagePlus className="w-[18px] h-[18px]" aria-hidden="true" />
                )}
              </button>
            </>
          )}

          <div className="flex-1 min-w-0">
            <label htmlFor={textareaId} className="sr-only">
              Nội dung tin nhắn
            </label>
            <textarea
              id={textareaId}
              rows={1}
              value={body}
              disabled={isSending}
              onChange={(event) => {
                setBody(event.target.value)
                if (validationError) setValidationError('')
              }}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={
                attachedImageUrl
                  ? 'Thêm chú thích cho ảnh (tùy chọn)...'
                  : placeholder
              }
              aria-invalid={validationError ? 'true' : 'false'}
              className="block w-full max-h-28 resize-none bg-transparent py-2 px-1.5 text-sm font-sans text-ink placeholder:text-neutral-400 outline-none disabled:text-neutral-400 leading-snug"
            />
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            aria-label="Gửi tin nhắn"
            title="Gửi (Enter)"
            className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30 ${
              canSubmit
                ? 'bg-primary-600 text-white shadow-[0_6px_14px_-6px_rgba(17,99,237,0.55)] hover:bg-primary-700 active:scale-95 cursor-pointer'
                : 'bg-neutral-200/80 text-neutral-400 cursor-not-allowed'
            }`}
          >
            {isSending ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <>
                <SendHorizontal className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Gửi</span>
              </>
            )}
          </button>
        </div>
      </div>

      {(validationError || showCounter) && (
        <div className="flex items-center justify-between gap-2 px-1 text-xs">
          <span role="alert" className="text-red-600">
            {validationError}
          </span>
          {showCounter && (
            <span
              className={`ml-auto tabular-nums ${
                isOverLimit ? 'text-red-600 font-medium' : 'text-neutral-500'
              }`}
            >
              {body.length}/{MAX_MESSAGE_LENGTH}
            </span>
          )}
        </div>
      )}
    </form>
  )
}

export default ChatComposer
