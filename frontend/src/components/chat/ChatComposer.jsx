import { useId, useState } from 'react'
import { Lock, Send } from 'lucide-react'
import { Button } from '../ui/Button'

const MAX_MESSAGE_LENGTH = 2000
const COUNTER_THRESHOLD = 1600

/**
 * Ô soạn thảo và gửi tin nhắn an toàn với bộ gõ tiếng Việt (IME/Telex/VNI).
 *
 * @param {object} props
 * @param {boolean} [props.canSendMessage=false] Cho phép gửi tin nhắn hay hiển thị thanh khóa.
 * @param {boolean} [props.isSending=false] Trạng thái đang gửi tin nhắn.
 * @param {(body: string) => Promise<{ ok?: boolean, error?: string }>|void} props.onSend Callback gửi tin nhắn đã trim.
 * @param {string} [props.placeholder='Nhập nội dung tin nhắn...'] Placeholder của ô nhập liệu.
 * @param {string} [props.lockedMessage='Cuộc trò chuyện đã đóng nên không thể gửi thêm tin nhắn.'] Thông báo khi canSendMessage = false.
 * @param {string} [props.className=''] Class bổ sung cho vùng composer.
 */
export const ChatComposer = ({
  canSendMessage = false,
  isSending = false,
  onSend,
  placeholder = 'Nhập nội dung tin nhắn...',
  lockedMessage = 'Cuộc trò chuyện đã đóng nên không thể gửi thêm tin nhắn.',
  className = '',
}) => {
  const textareaId = useId()
  const [body, setBody] = useState('')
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

  const submitMessage = async () => {
    if (isSending) return

    const trimmed = body.trim()
    if (!trimmed) {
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
    const result = await onSend?.(trimmed)
    if (result?.ok !== false) {
      setBody('')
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

  return (
    <form
      onSubmit={handleSubmit}
      className={`border-t border-neutral-200 bg-white p-4 space-y-2 ${className}`.trim()}
      noValidate
    >
      <div className="flex items-end gap-2.5">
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
            placeholder={placeholder}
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
          disabled={isSending || !body.trim()}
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
