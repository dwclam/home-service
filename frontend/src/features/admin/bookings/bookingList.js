import { formatDateVi, formatTimeVi } from '../../../lib/date'
import { SETTLEMENT_STATUS_CONFIG } from '../../../constants/status'
import { bookingDates, statuses } from '../dashboard/dashboard'

export const initialFilters = { settlementStatus: 'ALL', dateFilterType: 'STARTS_AT', from: '', to: '' }
export const sorts = {
  'createdAt:DESC': 'Mới nhất',
  'createdAt:ASC': 'Cũ nhất',
  'startsAt:ASC': 'Giờ hẹn gần nhất',
  'totalAmountVnd:DESC': 'Giá trị cao nhất',
}
export const columns = {
  time: 'Lịch hẹn', customer: 'Khách hàng', provider: 'Nhà cung cấp',
  total: 'Tổng tiền', status: 'Trạng thái', settlement: 'Đối soát', created: 'Ngày tạo',
}
export const defaultColumns = ['time', 'customer', 'provider', 'total', 'status']
export const settlementLabel = value => SETTLEMENT_STATUS_CONFIG[value]?.label ?? '—'

export function initialQuery(params) {
  const status = params.get('status')
  const settlement = params.get('settlementStatus')
  return {
    ...initialFilters, page: 0, size: 8, bookingCode: '', sort: 'createdAt:DESC',
    status: statuses.includes(status) ? status : 'ALL',
    settlementStatus: Object.hasOwn(SETTLEMENT_STATUS_CONFIG, settlement) ? settlement : 'ALL',
  }
}

export function requestParams(query) {
  const { status, settlementStatus, page, size, bookingCode, sort, dateFilterType, from, to } = query
  const [sortBy, sortDir] = sort.split(':')
  return {
    status, settlementStatus, page, size, bookingCode, sortBy, sortDir,
    ...(from || to ? { ...bookingDates({ from, to }), dateFilterType } : {}),
  }
}

export function timeSlot(row) {
  const start = formatTimeVi(row.startsAt)
  if (!row.endsAt) return start
  const sameDay = formatDateVi(row.startsAt) === formatDateVi(row.endsAt)
  return start + ' – ' + formatTimeVi(row.endsAt) + (sameDay ? '' : ' ' + formatDateVi(row.endsAt))
}
