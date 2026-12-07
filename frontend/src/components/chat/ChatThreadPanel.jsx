import { AlertCircle } from 'lucide-react'
import { Button } from '../ui/Button'
import { ChatMessageList } from './ChatMessageList'
import { ChatComposer } from './ChatComposer'

/**
 * Khung hội thoại chat dùng chung (Header tùy chọn + ChatMessageList + ChatComposer).
 * Không phụ thuộc vai trò hay endpoint cụ thể; dùng kết hợp với hook useChatThread.
 *
 * @param {object} props
 * @param {string} [props.title] Tiêu đề phần đầu khung chat.
 * @param {import('react').ReactNode} [props.headerRight] Nội dung bên phải tiêu đề (vd: StatusText hoặc trạng thái đóng).
 * @param {Array<object>} [props.messages=[]] Danh sách tin nhắn MessageResponse[].
 * @param {number|string|null} [props.currentAccountId] Id tài khoản hiện tại.
 * @param {string} [props.currentAccountType] Vai trò tài khoản hiện tại dùng dự phòng khi thiếu currentAccountId.
 * @param {Record<string, string>} [props.roleLabelMap={}] Nhãn vai trò theo senderType.
 * @param {boolean} [props.canSendMessage=false] Có được phép gửi tin nhắn hay không.
 * @param {boolean} [props.hasMoreOlder=false] Còn tin nhắn cũ hơn để tải.
 * @param {boolean} [props.isLoadingInitial=false] Đang tải tin nhắn lần đầu.
 * @param {boolean} [props.isLoadingOlder=false] Đang tải tin nhắn cũ hơn.
 * @param {boolean} [props.isSending=false] Đang gửi tin nhắn.
 * @param {string} [props.error=''] Lỗi khi tải tin nhắn lần đầu.
 * @param {() => Promise<void>|void} [props.onLoadOlder] Callback tải thêm tin nhắn cũ hơn.
 * @param {() => void} [props.onReload] Callback thử tải lại khi có lỗi.
 * @param {(body: string) => Promise<{ ok?: boolean, error?: string }>|void} props.onSend Callback gửi tin nhắn.
 * @param {string} [props.composerPlaceholder] Placeholder ô nhập tin nhắn.
 * @param {string} [props.lockedMessage] Thông báo khi cuộc trò chuyện bị khóa gửi tin.
 * @param {string} [props.emptyText] Thông báo khi chưa có tin nhắn nào.
 * @param {string} [props.listClassName=''] Class tùy chỉnh cho danh sách tin nhắn.
 * @param {string} [props.className=''] Class bổ sung cho thẻ panel ngoài cùng.
 */
export const ChatThreadPanel = ({
  title,
  headerRight = null,
  messages = [],
  currentAccountId = null,
  currentAccountType = '',
  roleLabelMap = {},
  canSendMessage = false,
  hasMoreOlder = false,
  isLoadingInitial = false,
  isLoadingOlder = false,
  isSending = false,
  error = '',
  onLoadOlder,
  onReload,
  onSend,
  composerPlaceholder,
  lockedMessage,
  emptyText,
  renderBookingRef = null,
  showReadReceipt = false,
  listClassName = '',
  className = '',
}) => {
  const showHeader = Boolean(title || headerRight)
  const hasLoadErrorOnly = Boolean(
    error && !isLoadingInitial && messages.length === 0
  )

  return (
    <section
      className={`bg-white border border-neutral-200 rounded-md overflow-hidden flex flex-col ${className}`.trim()}
    >
      {showHeader && (
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-3">
          {title && (
            <h2 className="text-base font-semibold text-ink truncate min-w-0">
              {title}
            </h2>
          )}
          {headerRight && <div className="shrink-0">{headerRight}</div>}
        </div>
      )}

      {hasLoadErrorOnly ? (
        <div className="h-[420px] px-6 flex flex-col items-center justify-center text-center gap-3">
          <AlertCircle
            className="w-7 h-7 text-red-500"
            aria-hidden="true"
          />
          <p className="text-sm text-neutral-600 max-w-sm">{error}</p>
          {onReload && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onReload}
            >
              Thử tải lại
            </Button>
          )}
        </div>
      ) : (
        <ChatMessageList
          messages={messages}
          currentAccountId={currentAccountId}
          currentAccountType={currentAccountType}
          roleLabelMap={roleLabelMap}
          isLoadingInitial={isLoadingInitial}
          isLoadingOlder={isLoadingOlder}
          hasMoreOlder={hasMoreOlder}
          onLoadOlder={onLoadOlder}
          emptyText={emptyText}
          renderBookingRef={renderBookingRef}
          showReadReceipt={showReadReceipt}
          className={listClassName}
        />
      )}

      <ChatComposer
        canSendMessage={canSendMessage}
        isSending={isSending}
        onSend={onSend}
        placeholder={composerPlaceholder}
        lockedMessage={lockedMessage}
      />
    </section>
  )
}

export default ChatThreadPanel
