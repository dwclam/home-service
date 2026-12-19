import { useState } from 'react'
import { ArrowLeft, Info, LockKeyhole, UserRound, UserRoundCheck } from 'lucide-react'
import { COMPLAINT_CATEGORY_LABELS } from '../../constants/status'
import { AdminCloseComplaintModal } from '../../features/admin/components/AdminCloseComplaintModal'
import { ComplaintConversation, ReplyForm } from '../../features/admin/complaints/ComplaintConversation'
import { ComplaintInfo, OrderLink } from '../../features/admin/complaints/ComplaintInfo'
import { ComplaintStatus } from '../../features/admin/complaints/ComplaintStatus'
import { useComplaintThread } from '../../features/admin/complaints/useComplaintThread'

export function AdminComplaintDetailPage({ id, accountId, back, showBack, draft, setDraft, onUpdated, onMessage }) {
  const [panel, setPanel] = useState(null)
  const thread = useComplaintThread(id, onUpdated, onMessage)
  const { item, error, retry, assign, busy, canSend, canClose } = thread

  if (!item) return (
    <div className="cp-empty" role={error ? 'alert' : 'status'}>
      {error || 'Đang tải cuộc trao đổi…'}
      {error && <button className="ov-link" onClick={retry}>Thử lại</button>}
      {showBack && <button className="ov-link" onClick={back}>Quay lại danh sách</button>}
    </div>
  )

  const owner = item.assignedAdmin?.id === accountId ? 'Bạn' : item.assignedAdmin?.displayName
  const close = () => setPanel(null)
  async function finish(values) {
    await thread.finish(values)
    setDraft('')
    close()
  }

  return (
    <section className="cp-ticket" aria-label="Nội dung khiếu nại">
      <header className="cp-topic">
        <div className="cp-subject">
          {showBack && <button className="cp-return" aria-label="Quay lại danh sách" onClick={back}><ArrowLeft size={19} /></button>}
          <h2 className="font-display">{item.subject}</h2>
          <button className="cp-info" onClick={() => setPanel('info')} aria-label="Chi tiết yêu cầu" title="Chi tiết yêu cầu">
            <Info size={17} /><span>Chi tiết</span>
          </button>
        </div>
        <div className="cp-meta">
          <ComplaintStatus status={item.status} /><i />{COMPLAINT_CATEGORY_LABELS[item.category] || item.category}
          {item.booking && <><i className="cp-sep" /><OrderLink booking={item.booking} /></>}
        </div>
      </header>

      <ComplaintConversation thread={thread} accountId={accountId} />
      {canSend && <ReplyForm thread={thread} draft={draft} setDraft={setDraft} />}

      <footer className="cp-actions">
        {item.status === 'OPEN' ? (
          <>
            <span><UserRound size={17} />Chưa phân công</span>
            <button className="ov-btn ov-primary" disabled={busy} onClick={assign}>
              {busy ? 'Đang tiếp nhận…' : 'Tiếp nhận xử lý'}
            </button>
          </>
        ) : canClose ? (
          <>
            <span><UserRoundCheck size={17} />Bạn phụ trách</span>
            <button className="ov-btn cp-reject" disabled={busy} onClick={() => setPanel('REJECT')}>Từ chối</button>
            <button className="ov-btn ov-primary" disabled={busy} onClick={() => setPanel('RESOLVE')}>Giải quyết</button>
          </>
        ) : (
          <>
            <span>
              <LockKeyhole size={16} />
              {item.status === 'IN_REVIEW' ? (owner || 'Quản trị viên khác') + ' đang phụ trách' : 'Đã đóng trao đổi'}
            </span>
            <button className="ov-link" onClick={() => setPanel('info')}>Xem lịch sử</button>
          </>
        )}
      </footer>

      {panel === 'info' && <ComplaintInfo item={item} owner={owner} onClose={close} />}
      {canClose && (panel === 'RESOLVE' || panel === 'REJECT') && (
        <AdminCloseComplaintModal mode={panel} complaint={item} onClose={close} onConfirm={finish} />
      )}
    </section>
  )
}

export default AdminComplaintDetailPage
