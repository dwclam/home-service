import { useLayoutEffect, useRef, useState } from 'react'
import { Image as ImageIcon, Send } from 'lucide-react'
import { ImageLightbox } from '../../../components/ui/ImageLightbox'
import { formatDateTimeVi, formatDateVi, formatTimeVi } from '../../../lib/date'
import { sendSupportMessageSchema } from '../../support/schemas'
import { ComplaintStatus } from './ComplaintStatus'

function conversation(item, messages, hasOlder) {
  const first = messages[0]
  // Khi tạo khiếu nại, backend cũng ghi mô tả và ảnh đầu tiên vào cuộc trao đổi.
  const hasInitial = !hasOlder && first?.senderType === 'CUSTOMER' &&
    first.body?.trim() === item.description?.trim()
  const original = {
    id: 'original',
    senderType: 'CUSTOMER',
    senderDisplayName: item.customer?.displayName,
    body: item.description,
    createdAt: item.createdAt,
    urls: [...new Set([...(item.attachmentUrls || []), hasInitial && first.attachmentUrl].filter(Boolean))],
  }
  const rest = (hasInitial ? messages.slice(1) : messages).map(message => ({
    ...message, urls: message.attachmentUrl ? [message.attachmentUrl] : [],
  }))
  return original.body || original.urls.length ? [original, ...rest] : rest
}

function senderName(message, accountId) {
  if (message.senderType === 'ADMIN') {
    return message.senderId === accountId ? 'Bạn' : message.senderDisplayName || 'Quản trị viên'
  }
  return message.senderDisplayName || 'Khách hàng'
}

export function ComplaintConversation({ thread, accountId }) {
  const { item, messages, beforeId, loadOlder, loadingOlder } = thread
  const [gallery, setGallery] = useState(null)
  const box = useRef(null)
  const previous = useRef(null)
  const rows = conversation(item, messages, !!beforeId)
  const firstId = messages[0]?.id
  const lastId = messages.at(-1)?.id

  useLayoutEffect(() => {
    const el = box.current
    const prev = previous.current
    if (prev && firstId !== prev.firstId && prev.firstId != null) {
      el.scrollTop += el.scrollHeight - prev.height
    } else if (!prev || item.resolution || lastId !== prev.lastId) {
      el.scrollTop = el.scrollHeight
    }
    previous.current = { firstId, lastId, height: el.scrollHeight }
  }, [firstId, lastId, item.resolution, item.status])

  function showImage(row, index) {
    const images = rows.flatMap(message => message.urls.map((url, n) => ({
      id: message.id + '-' + n, url, sender: senderName(message, accountId),
      caption: message.body || '', timestamp: formatDateTimeVi(message.createdAt),
    })))
    setGallery({ images, index: images.findIndex(image => image.id === row.id + '-' + index) })
  }

  return (
    <div className="cp-chat" ref={box} role="log" aria-label="Trao đổi hỗ trợ" tabIndex={0}>
      {rows.map((row, index) => {
        const day = formatDateVi(row.createdAt)
        const agent = row.senderType === 'ADMIN'
        const name = senderName(row, accountId)
        return (
          <div key={row.id}>
            {(!index || day !== formatDateVi(rows[index - 1].createdAt)) && (
              <div className="cp-day">{day === formatDateVi(new Date()) ? 'Hôm nay, ' + day.slice(0, 5) : day}</div>
            )}
            <article className={'cp-message' + (agent ? ' agent' : '')}>
              {!agent && <span aria-hidden="true" className="cp-avatar">
                {name.trim().split(/\s+/).slice(-2).map(part => part[0]).join('').toUpperCase()}
              </span>}
              <div>
                <div className="cp-by">
                  <b>{name}</b><time title={formatDateTimeVi(row.createdAt)}>{formatTimeVi(row.createdAt)}</time>
                </div>
                <div className="cp-bubble">
                  {row.body && <p>{row.body}</p>}
                  {row.urls.map((url, n) => (
                    <button key={url} className="cp-proof" onClick={() => showImage(row, n)}>
                      <ImageIcon size={16} />{row.id === 'original' ? 'Ảnh bằng chứng' : 'Ảnh đính kèm'}
                      {row.urls.length > 1 && ' ' + (n + 1)}
                    </button>
                  ))}
                </div>
              </div>
            </article>
            {index === 0 && beforeId && (
              <button className="ov-link cp-older" disabled={loadingOlder} onClick={loadOlder}>
                {loadingOlder ? 'Đang tải…' : 'Tải tin nhắn cũ hơn'}
              </button>
            )}
          </div>
        )
      })}
      {item.resolution && (
        <div className="cp-resolution">
          <div><ComplaintStatus status={item.status} /><time>{formatDateTimeVi(item.resolvedAt)}</time></div>
          <p>{item.resolution}</p>
        </div>
      )}
      {gallery && <ImageLightbox isOpen images={gallery.images} initialIndex={gallery.index} onClose={() => setGallery(null)} />}
    </div>
  )
}

export function ReplyForm({ thread, draft, setDraft }) {
  const { item, busy, send } = thread
  const input = useRef(null)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const result = sendSupportMessageSchema.safeParse({ body: draft })
    if (!result.success) {
      setError(result.error.issues[0].message)
      return
    }
    if (await send(result.data.body)) setDraft('')
    input.current?.focus()
  }

  return (
    <form className="cp-answer" onSubmit={submit}>
      <textarea aria-label="Trả lời khách hàng" placeholder={'Trả lời ' + (item.customer?.displayName || 'khách hàng') + '…'}
        rows={2} ref={input} value={draft} maxLength={2000} readOnly={busy}
        onChange={event => { setDraft(event.target.value); setError('') }}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) submit(event)
        }} />
      <button disabled={busy || !draft.trim()} className="ov-btn ov-primary" title="Enter để gửi, Shift + Enter để xuống dòng">
        <Send size={16} />Gửi
      </button>
      {error && <span role="alert">{error}</span>}
    </form>
  )
}
