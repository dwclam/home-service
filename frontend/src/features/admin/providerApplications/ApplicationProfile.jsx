import { useEffect, useState } from 'react'
import {
  ArrowLeft, ArrowUpRight, BadgeCheck, Check, ChevronLeft, ChevronRight, Clock3,
  FileText, Mail, MailCheck, MailWarning, RotateCw,
} from 'lucide-react'
import { formatDateTimeVi, formatDateVi, formatTimeVi } from '../../../lib/date'
import { getProviderApplicationDetail } from '../providerApplicationApi'
import { canReissue, deliveryLabels, documentLink, statusLabels } from './applications'
import { ApplicationDecision } from './ApplicationDecision'
import shop from './shop.svg'

function ApplicationInfo({ item }) {
  const document = documentLink(item.documentUrl)
  const verifiedAt = formatDateTimeVi(item.emailVerifiedAt)
  return (
    <>
      <div className="pa-intro">
        <img className="pa-shop" src={shop} alt="" />
        <div>
          <h2>{item.businessName}</h2>
          <p>Nộp lúc {formatTimeVi(item.createdAt)} ngày {formatDateVi(item.createdAt)}</p>
        </div>
      </div>
      <dl className="pa-facts">
        <div><dt>Người đại diện</dt><dd>{item.applicantName || '—'}</dd></div>
        <div><dt>Số điện thoại</dt><dd>{item.phone || '—'}</dd></div>
        <div>
          <dt>Email liên hệ</dt>
          <dd className="pa-mail">
            <span>{item.email}</span>
            {item.emailVerifiedAt && (
              <span className="pa-tooltip" tabIndex={0} role="img" aria-label={'Email đã xác thực lúc ' + verifiedAt}>
                <BadgeCheck size={19} fill="#12845e" color="white" strokeWidth={2.2} />
                <small role="tooltip">Đã xác thực lúc {verifiedAt}</small>
              </span>
            )}
          </dd>
        </div>
        <div><dt>Khu vực hoạt động</dt><dd>{item.city || '—'}</dd></div>
      </dl>
      <section className="pa-business">
        <h3>Dịch vụ và kinh nghiệm</h3>
        <p>{item.description || '—'}</p>
      </section>
      {document ? (
        <a className="pa-doc" href={document.href} title={document.href} target="_blank" rel="noopener noreferrer">
          <span className="pa-paper"><FileText size={22} strokeWidth={1.8} /></span>
          <span><b>Tài liệu năng lực</b><small>{document.host}</small></span>
          <span className="pa-open">Xem tài liệu <ArrowUpRight size={17} /></span>
        </a>
      ) : (
        <p className="ov-note">{item.documentUrl ? 'Đường dẫn tài liệu không hợp lệ.' : 'Chưa có tài liệu năng lực.'}</p>
      )}
    </>
  )
}

function DecisionStatus({ item }) {
  const delivery = item.credentialsEmailStatus
  const Icon = { SENT: MailCheck, FAILED: MailWarning, UNCONFIRMED: Clock3 }[delivery] || Mail
  if (item.status === 'PENDING_EMAIL' || (item.status === 'PENDING_REVIEW' && !item.emailVerifiedAt)) {
    return (
      <div className="pa-decision pa-explain">
        <Mail size={18} /> Chờ đối tác xác thực email trước khi xét duyệt.
      </div>
    )
  }
  if (item.status === 'PENDING_REVIEW') return null
  return (
    <section className="pa-decision">
      <div className="pa-when">
        <strong>{statusLabels[item.status]}</strong><span>{formatDateTimeVi(item.decidedAt)}</span>
      </div>
      {item.status === 'APPROVED' && (
        <div className={'pa-explain ' + delivery}>
          <Icon size={17} />{deliveryLabels[delivery] || 'Chưa có thông tin gửi thư'}
        </div>
      )}
      {item.status === 'REJECTED' && (
        <div className="pa-reason"><h4>Lý do từ chối</h4><p>{item.rejectionReason || '—'}</p></div>
      )}
    </section>
  )
}

export function ApplicationProfile({ id, status, position, total, back, move, refresh, onSuccess }) {
  const [item, setItem] = useState(null)
  const [error, setError] = useState('')
  const [action, setAction] = useState(null)

  useEffect(() => {
    let active = true
    getProviderApplicationDetail(id).then(detail => {
      if (!active) return
      if (detail.id !== id || detail.status !== status) {
        setError('Hồ sơ đã thay đổi. Vui lòng tải lại danh sách.')
      } else {
        setItem(detail)
      }
    }).catch(err => {
      if (active) setError(err.response?.data?.message || 'Không thể tải chi tiết hồ sơ.')
    })
    return () => { active = false }
  }, [id, status])

  const reviewable = item?.status === 'PENDING_REVIEW' && item.emailVerifiedAt
  const reissue = item && canReissue(item)

  return (
    <article className="pa-profile" aria-label="Chi tiết hồ sơ">
      <div className="pa-back">
        <button onClick={back}><ArrowLeft size={16} />Danh sách</button>
        {position != null && (
          <div>
            <button aria-label="Hồ sơ trước" disabled={position <= 1} onClick={() => move(-1)}>
              <ChevronLeft size={18} />
            </button>
            <span>{position} / {total}</span>
            <button aria-label="Hồ sơ sau" disabled={position >= total} onClick={() => move(1)}>
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </div>
      <div className="pa-body">
        {error ? (
          <div role="alert" className="ov-empty">{error}<button className="ov-link" onClick={refresh}>Tải lại</button></div>
        ) : item ? (
          <>
            <ApplicationInfo item={item} />
            <DecisionStatus item={item} />
          </>
        ) : <p role="status">Đang tải hồ sơ…</p>}
      </div>
      {(reviewable || reissue) && (
        <footer className="pa-actions">
          {reviewable ? (
            <>
              <button className="ov-btn pa-decline" onClick={() => setAction('reject')}>Từ chối</button>
              <button className="ov-btn ov-primary" onClick={() => setAction('approve')}>
                <Check size={17} />Duyệt hồ sơ
              </button>
            </>
          ) : (
            <button className="ov-btn ov-primary" onClick={() => setAction('reissue')}>
              <RotateCw size={16} />Cấp lại mật khẩu tạm
            </button>
          )}
        </footer>
      )}
      {action && (
        <ApplicationDecision item={item} action={action} onClose={() => setAction(null)}
          onSuccess={onSuccess} onConflict={refresh} />
      )}
    </article>
  )
}
