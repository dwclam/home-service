/**
 * Chuẩn định dạng ngày/giờ tiếng Việt dùng chung toàn Frontend:
 * - Ngày: dd/MM/yyyy (ví dụ: 06/12/2026)
 * - Giờ: HH:mm (24 giờ, ví dụ: 23:30)
 * - Ngày giờ: dd/MM/yyyy HH:mm (ví dụ: 06/12/2026 23:30)
 * - Không phụ thuộc sự khác biệt thứ tự/dấu phẩy giữa Chrome/Firefox/Safari.
 */

const WEEKDAY_SHORT_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']

const pad2 = (n) => String(n).padStart(2, '0')

/**
 * Parse chuỗi YYYY-MM-DD theo giờ địa phương (tránh lỗi lệch 1 ngày khi new Date("YYYY-MM-DD") parse theo UTC).
 */
export const parseLocalDateKey = (dateKey) => {
  if (!dateKey || typeof dateKey !== 'string') return null
  const match = dateKey.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null
  const [, y, m, d] = match
  const dateObj = new Date(Number(y), Number(m) - 1, Number(d))
  return Number.isNaN(dateObj.getTime()) ? null : dateObj
}

const toValidDate = (input) => {
  if (!input) return null
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input
  }
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return parseLocalDateKey(input)
  }
  const d = new Date(input)
  return Number.isNaN(d.getTime()) ? null : d
}

/**
 * Định dạng dd/MM/yyyy
 */
export const formatDateVi = (input, emptyFallback = '—') => {
  const d = toValidDate(input)
  if (!d) return emptyFallback
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`
}

/**
 * Định dạng HH:mm (24 giờ)
 */
export const formatTimeVi = (input, emptyFallback = '—') => {
  const d = toValidDate(input)
  if (!d) return emptyFallback
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/**
 * Định dạng dd/MM/yyyy HH:mm (24 giờ)
 */
export const formatDateTimeVi = (input, emptyFallback = '—') => {
  const d = toValidDate(input)
  if (!d) return emptyFallback
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/**
 * Định dạng Thứ, dd/MM/yyyy (ví dụ: T2, 07/12/2026)
 */
export const formatWeekdayDateVi = (input, emptyFallback = '—') => {
  const d = toValidDate(input)
  if (!d) return emptyFallback
  const weekday = WEEKDAY_SHORT_VI[d.getDay()]
  return `${weekday}, ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`
}

/**
 * Trả về { weekday, dayMonth } cho các nút chọn ngày (ví dụ: { weekday: 'T2', dayMonth: '07/12' })
 */
export const formatWeekdayAndDayMonthVi = (input) => {
  const d = toValidDate(input)
  if (!d) return { weekday: '', dayMonth: '' }
  return {
    weekday: WEEKDAY_SHORT_VI[d.getDay()],
    dayMonth: `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`,
  }
}

/**
 * Chuyển Date thành chuỗi YYYY-MM-DD theo giờ địa phương (dùng cho input[type="date"] và query param LocalDate).
 */
export const toLocalDateInputValue = (date = new Date()) => {
  const d = toValidDate(date)
  if (!d) return ''
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}
