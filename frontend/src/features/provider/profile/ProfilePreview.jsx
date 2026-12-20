import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MapPin, Maximize2, ShieldCheck, X } from 'lucide-react'

export function ProfileLogo({ logoUrl, businessName }) {
  const [failedUrl, setFailedUrl] = useState(null)
  const initial = (businessName.trim() || 'Tên cơ sở của bạn').charAt(0).toUpperCase()

  return (
    <div className="prf-logo" aria-hidden="true">
      {logoUrl && logoUrl !== failedUrl ? (
        <img src={logoUrl} alt="" onError={() => setFailedUrl(logoUrl)} />
      ) : initial}
    </div>
  )
}

function ProfileDetails({ profile }) {
  const { businessName, logoUrl, address, city, bio } = profile
  const location = [address.trim(), city.trim()].filter(Boolean).join(', ')

  return (
    <div className="prf-details">
      <div className="prf-identity">
        <ProfileLogo logoUrl={logoUrl} businessName={businessName} />
        <div className="min-w-0">
          <h3 className="font-display font-bold text-ink">{businessName.trim() || 'Tên cơ sở của bạn'}</h3>
          <div className="prf-verified">
            <ShieldCheck size={16} /> Đối tác Nestify chính thức
          </div>
        </div>
      </div>
      <div className="prf-location">
        <MapPin size={16} />
        <span>{location || 'Chưa cập nhật thành phố'}</span>
      </div>
      {bio.trim() && <p className="prf-intro">{bio.trim()}</p>}
    </div>
  )
}

export function ProfilePreview({ profile, onOpen }) {
  const panel = useRef(null)
  const [truncated, setTruncated] = useState(false)

  useEffect(() => {
    const fields = panel.current.querySelectorAll('h3, .prf-location span, .prf-intro')
    const observer = new ResizeObserver(() => {
      setTruncated(Array.from(fields).some(field => field.scrollHeight > field.clientHeight + 1))
    })
    fields.forEach(field => observer.observe(field))
    return () => observer.disconnect()
  }, [profile.businessName, profile.address, profile.city, profile.bio])

  return (
    <aside className="np-box prf-preview" ref={panel} aria-label="Xem trước hồ sơ">
      <header className="prf-cap">
        <h2>Xem trước hồ sơ</h2>
        <button className="np-icon" aria-label="Mở rộng bản xem trước" aria-haspopup="dialog" onClick={onOpen}>
          <Maximize2 size={16} />
        </button>
      </header>
      <ProfileDetails profile={profile} />
      {truncated && (
        <button className="np-link prf-more" aria-haspopup="dialog" onClick={onOpen}>Xem đầy đủ</button>
      )}
    </aside>
  )
}

export function ProfilePreviewDialog({ profile, onClose }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog className="np-dialog prf-dialog" ref={ref} aria-labelledby="profile-preview-title"
      onCancel={onClose} onClick={event => { if (event.target === ref.current) onClose() }}>
      <header className="prf-cap">
        <h2 id="profile-preview-title">Xem trước hồ sơ</h2>
        <button type="button" className="np-icon" aria-label="Đóng" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      <ProfileDetails profile={profile} />
    </dialog>
  )
}
