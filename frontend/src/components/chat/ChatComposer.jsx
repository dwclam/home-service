import { useId, useRef, useState } from 'react'
import { ImagePlus, Loader2, Lock, Send, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { Button } from '../ui/Button'
import {
  IMAGE_FILE_ACCEPT,
  uploadImageFile,
} from '../../features/uploads/uploadApi'

const MAX_MESSAGE_LENGTH = 2000
const COUNTER_THRESHOLD = 1600

/**
 * Ô soạn thảo và gửi tin nhắn an toàn với bộ gõ tiếng Việt (IME/Telex/VNI),
 * hỗ trợ đính kèm ảnh hiện trường (JPG/PNG/WEBP/GIF <= 5MB).
 */
export const ChatComposer = ({
  canSendMessage = false,
  isSending = false,
  onSend,
  allowImageUpload = true,
  placeholder = 'Nhập nội dung tin nhắn...',
  lockedMessage = 'Cuộc trò chuyện đã đóng nên không thể gửi thêm tin nhắn.',
  className = '',
}) => {
  const textareaId = useId()
  const fileInputRef = useRef(null)
  const [body, setBody] = useState('')
  const [attachedImageUrl, setAttachedImageUrl] = useState('')
  const [isUploadingImage, setIsUploadingImage] = useState(false)
  const [validationError, setValidationError] = useState('')

  if (!canSendMessage) {
    return (
      <div
        className={`border-t border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-500 flex items-center gap-2 ${className}`.trim()}
      >
        <Lock
          className="w-4 h-4 shrink-0 text-neutral-400"
          aria-hidden="true"
        />
        <span>{lockedMessage}</span>
      </div>
    )
  }

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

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
  const canSubmit = !isSending && !isUploadingImage && (Boolean(body.trim()) || Boolean(attachedImageUrl))

  return (
    <form
      onSubmit={handleSubmit}
      className={`border-t border-neutral-200 bg-white p-4 space-y-2.5 ${className}`.trim()}
      noValidate
    >
      {/* Xem trước ảnh đang đính kèm */}
      {(attachedImageUrl || isUploadingImage) && (
        <div className="flex items-center gap-2.5">
          {isUploadingImage ? (
            <div className="inline-flex items-center gap-2 rounded-lg border border-[#dce7f5] bg-[#f7faff] px-3 py-2 text-xs text-primary-700 font-medium">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Đang tải ảnh lên...</span>
            </div>
          ) : (
            <div className="relative inline-block">
              <img
                src={attachedImageUrl}
                alt="Ảnh đính kèm"
                className="h-16 w-16 rounded-lg object-cover border border-[#dce7f5] shadow-xs"
              />
              <button
                type="button"
                onClick={() => setAttachedImageUrl('')}
                disabled={isSending}
                aria-label="Xóa ảnh đính kèm"
                className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-white shadow hover:bg-red-600 transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      )}

      <div className="flex items-end gap-2">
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
              title="Đính kèm ảnh hiện trường (tối đa 5MB)"
              aria-label="Đính kèm ảnh"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-600 transition-colors hover:border-primary-300 hover:bg-[#f4f8ff] hover:text-primary-600 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
            >
              {isUploadingImage ? (
                <Loader2 className="w-4 h-4 animate-spin text-primary-600" aria-hidden="true" />
              ) : (
                <ImagePlus className="w-4 h-4" aria-hidden="true" />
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
            rows={2}
            value={body}
            disabled={isSending}
            onChange={(event) => {
              setBody(event.target.value)
              if (validationError) setValidationError('')
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              attachedImageUrl
                ? 'Thêm mô tả cho ảnh (không bắt buộc)...'
                : placeholder
            }
            aria-invalid={validationError ? 'true' : 'false'}
            className={`w-full rounded-md border px-3.5 py-2 text-sm font-sans text-ink placeholder:text-neutral-400 bg-white outline-none resize-none transition-colors disabled:bg-neutral-50 disabled:text-neutral-400 ${
              validationError || isOverLimit
                ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
                : 'border-neutral-200 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20'
            }`}
          />
        </div>
        <Button
          type="submit"
          variant="primary"
          size="md"
          isLoading={isSending}
          disabled={!canSubmit}
          leftIcon={<Send className="w-4 h-4" aria-hidden="true" />}
        >
          Gửi
        </Button>
      </div>

      {(validationError || showCounter) && (
        <div className="flex items-center justify-between gap-2 text-xs">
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
