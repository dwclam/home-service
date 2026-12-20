import { http } from '../../lib/http'

const unwrapResponse = (responseData) => {
  if (
    responseData &&
    typeof responseData === 'object' &&
    'data' in responseData &&
    'success' in responseData
  ) {
    return responseData.data
  }
  return responseData
}

const cleanParams = (raw = {}) => {
  const params = {}
  Object.entries(raw).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '' || value === 'ALL') {
      return
    }
    params[key] = value
  })
  return params
}

/* ============================================================================
 * UC33 — ADMIN XỬ LÝ KHIẾU NẠI & CHAT HỖ TRỢ
 * ========================================================================== */

export const getAdminComplaints = async (filter = {}) => {
  const params = cleanParams({
    status: filter.status,
    category: filter.category,
    assignedAdminId: filter.assignedAdminId,
    unassignedOnly: filter.unassignedOnly ? true : undefined,
    keyword: filter.keyword?.trim(),
    page: filter.page ?? 0,
    size: filter.size ?? 10,
    sortBy: filter.sortBy || 'createdAt',
    sortDir: filter.sortDir || 'DESC',
  })

  const response = await http.get('/v1/admin/complaints', { params })
  const unwrapped = unwrapResponse(response.data)
  const items = Array.isArray(unwrapped)
    ? unwrapped
    : unwrapped?.items || unwrapped?.content || []

  return {
    pageData: {
      items,
      page: unwrapped?.page ?? unwrapped?.number ?? (filter.page ?? 0),
      size: unwrapped?.size ?? (filter.size ?? 10),
      totalElements: unwrapped?.totalElements ?? items.length,
      totalPages: Math.max(1, unwrapped?.totalPages ?? 1),
    },
  }
}

export const getAdminComplaintDetail = async (complaintId) => {
  const response = await http.get(`/v1/admin/complaints/${complaintId}`)
  return unwrapResponse(response.data)
}

export const assignAdminComplaint = async (
  complaintId,
  { targetAdminId, reason } = {}
) => {
  const body = {}
  if (targetAdminId) body.targetAdminId = Number(targetAdminId)
  if (reason?.trim()) body.reason = reason.trim()

  const response = await http.post(`/v1/admin/complaints/${complaintId}/assign`, body)
  return {
    data: unwrapResponse(response.data),
    message: response.data?.message || 'Đã tiếp nhận xử lý khiếu nại.',
  }
}

export const resolveAdminComplaint = async (complaintId, { resolution }) => {
  const response = await http.post(`/v1/admin/complaints/${complaintId}/resolve`, {
    resolution: resolution.trim(),
  })
  return {
    data: unwrapResponse(response.data),
    message: response.data?.message || 'Đã kết luận giải quyết khiếu nại.',
  }
}

export const rejectAdminComplaint = async (complaintId, { resolution }) => {
  const response = await http.post(`/v1/admin/complaints/${complaintId}/reject`, {
    resolution: resolution.trim(),
  })
  return {
    data: unwrapResponse(response.data),
    message: response.data?.message || 'Đã từ chối khiếu nại.',
  }
}

export const getAdminComplaintMessages = async (
  complaintId,
  { beforeId, afterId, limit = 30 } = {}
) => {
  const params = cleanParams({ beforeId, afterId, limit })
  const response = await http.get(`/v1/admin/complaints/${complaintId}/messages`, {
    params,
  })
  return unwrapResponse(response.data)
}

export const sendAdminComplaintMessage = async (
  complaintId,
  { body, bookingId } = {}
) => {
  const payload = {
    body: body.trim(),
    ...(bookingId ? { bookingId: Number(bookingId) } : {}),
  }
  const response = await http.post(
    `/v1/admin/complaints/${complaintId}/messages`,
    payload
  )
  return unwrapResponse(response.data)
}

/* ============================================================================
 * UC32 — DASHBOARD ADMIN
 * ========================================================================== */

export const getAdminDashboard = async ({ from, to } = {}) => {
  const params = cleanParams({ from, to })
  const response = await http.get('/v1/admin/dashboard', { params })
  return unwrapResponse(response.data)
}

/* ============================================================================
 * UC34 — BÁO CÁO & XUẤT CSV ADMIN
 * ========================================================================== */

export const reportCsvFilename = (report, { from, to }) =>
  `${report}_${from || 'all'}_${to || 'all'}.csv`

export const getCompletedBookingsReport = async ({
  from,
  to,
  settlementStatus,
  providerId,
  page = 0,
  size = 15,
} = {}, { signal } = {}) => {
  const params = cleanParams({
    from,
    to,
    settlementStatus,
    providerId,
    page,
    size,
  })
  const response = await http.get('/v1/admin/reports/completed-bookings', {
    params,
    signal,
  })
  return unwrapResponse(response.data)
}

export const exportCompletedBookingsCsv = async ({
  from,
  to,
  settlementStatus,
  providerId,
} = {}) => {
  const params = cleanParams({ from, to, settlementStatus, providerId })
  const response = await http.get('/v1/admin/reports/completed-bookings/export', {
    params,
    responseType: 'blob',
  })
  const filename = reportCsvFilename('completed-bookings', { from, to })
  return { blob: response.data, filename }
}

export const getMoneyTransactionsReport = async ({
  from,
  to,
  type,
  page = 0,
  size = 15,
} = {}, { signal } = {}) => {
  const params = cleanParams({ from, to, type, page, size })
  const response = await http.get('/v1/admin/reports/money-transactions', {
    params,
    signal,
  })
  return unwrapResponse(response.data)
}

export const exportMoneyTransactionsCsv = async ({ from, to, type } = {}) => {
  const params = cleanParams({ from, to, type })
  const response = await http.get('/v1/admin/reports/money-transactions/export', {
    params,
    responseType: 'blob',
  })
  const filename = reportCsvFilename('money-transactions', { from, to })
  return { blob: response.data, filename }
}
