import { Image as ImageIcon, Pencil, Trash2 } from 'lucide-react'
import { StatusBadge } from '../../../components/ui/StatusBadge'
import { SERVICE_STATUS, SERVICE_STATUS_CONFIG } from '../../../constants/status'
import { formatVndShort } from '../utils/availabilityTimeline'

function ServiceName({ service }) {
  const cover = service.thumbnailUrl || service.images?.[0]?.imageUrl

  return (
    <div className="psv-name">
      <div className="psv-cover">
        <ImageIcon size={19} aria-hidden="true" />
        {cover && (
          <img key={cover} src={cover} alt="" onError={event => { event.currentTarget.hidden = true }} />
        )}
      </div>
      <div className="min-w-0">
        <strong title={service.title}>{service.title}</strong>
        <span className="block truncate" title={service.categoryName}>
          {service.categoryName || 'Danh mục dịch vụ'}
        </span>
      </div>
    </div>
  )
}

function ServiceActions({ service, onEdit, onStatusChange, onDelete }) {
  return (
    <div className="psv-actions">
      {service.status !== SERVICE_STATUS.PUBLISHED && (
        <button className="psv-publish" onClick={() => onStatusChange(service, SERVICE_STATUS.PUBLISHED)}>
          Công khai
        </button>
      )}
      {service.status !== SERVICE_STATUS.ARCHIVED && (
        <button onClick={() => onStatusChange(service, SERVICE_STATUS.ARCHIVED)}>Lưu trữ</button>
      )}
      <button className="psv-edit" onClick={() => onEdit(service)}>
        <Pencil size={14} /> Sửa
      </button>
      <button className="psv-delete" title="Xóa gói dịch vụ" aria-label="Xóa" onClick={() => onDelete(service)}>
        <Trash2 size={16} />
      </button>
    </div>
  )
}

export function ServiceTable({ items, onEdit, onStatusChange, onDelete }) {
  return (
    <table className="psv-table" aria-label="Gói dịch vụ">
      <thead>
        <tr>
          <th scope="col">Gói dịch vụ</th>
          <th scope="col" className="psv-duration">Thời lượng</th>
          <th scope="col" className="psv-price">Giá <span>niêm yết</span><span className="psv-combined">/ Thời lượng</span></th>
          <th scope="col" className="psv-status">Trạng thái</th>
          <th scope="col" className="psv-options">Thao tác</th>
        </tr>
      </thead>
      <tbody>
        {items.map(service => (
          <tr key={service.id}>
            <td><ServiceName service={service} /></td>
            <td className="psv-duration">{service.durationMinutes} phút</td>
            <td className="psv-price">{formatVndShort(service.basePriceVnd)}</td>
            <td className="psv-status">
              <StatusBadge status={service.status} configMap={SERVICE_STATUS_CONFIG} />
            </td>
            <td className="psv-options">
              <ServiceActions service={service} onEdit={onEdit} onStatusChange={onStatusChange} onDelete={onDelete} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
