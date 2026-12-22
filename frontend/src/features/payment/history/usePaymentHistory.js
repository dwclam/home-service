import { useQuery, useQueryClient } from '@tanstack/react-query'
import { parseLocalDateKey, toLocalDateInputValue } from '../../../lib/date'
import { useAuthStore } from '../../auth/authStore'
import {
  getCustomerBookingPayments,
  getCustomerPaymentOrders,
  getCustomerPaymentSummary,
} from '../customerPaymentApi'

const ORDERS_PER_PAGE = 5

export function readHistoryParams(params) {
  const bookingId = params.get('bookingId')?.trim()
  const page = Number(params.get('page'))
  const filters = {
    keyword: params.get('keyword')?.trim() || '',
    kind: params.get('kind') || '',
    status: params.get('status') || '',
    fromDate: params.get('fromDate') || '',
    toDate: params.get('toDate') || '',
  }

  let error = ''
  const { fromDate, toDate } = filters
  if (bookingId && (!/^[1-9]\d*$/.test(bookingId) || !Number.isSafeInteger(Number(bookingId)))) {
    error = 'Mã số đơn phải là số nguyên dương.'
  } else if ([fromDate, toDate].some(date => date && toLocalDateInputValue(date) !== date)) {
    error = 'Ngày lọc không hợp lệ.'
  } else if (fromDate && toDate && fromDate > toDate) {
    error = 'Ngày bắt đầu không được sau ngày kết thúc.'
  }

  return {
    filters,
    error,
    bookingId: !error && bookingId ? Number(bookingId) : null,
    page: Number.isSafeInteger(page) && page > 0 ? page : 0,
  }
}

function toRequest(filters, bookingId) {
  const { keyword, kind, status, fromDate, toDate } = filters
  const until = parseLocalDateKey(toDate)
  // The API's upper bound is exclusive, the date chosen by the customer is inclusive.
  if (until) until.setDate(until.getDate() + 1)
  return {
    bookingId, keyword, kind, status,
    createdFrom: parseLocalDateKey(fromDate)?.toISOString(),
    createdTo: until?.toISOString(),
  }
}

export function usePaymentHistory({ filters, page, bookingId, error }) {
  const client = useQueryClient()
  const accountId = useAuthStore(state => state.account?.id)
  const summary = useQuery({
    queryKey: ['payment-summary', accountId],
    queryFn: ({ signal }) => getCustomerPaymentSummary(signal),
  })
  const booking = useQuery({
    queryKey: ['booking-payments', accountId, bookingId],
    queryFn: ({ signal }) => getCustomerBookingPayments(bookingId, signal),
    enabled: Boolean(bookingId),
  })
  const filtered = Object.values(filters).some(Boolean)
  const showList = !bookingId || filtered
  const request = { ...toRequest(filters, bookingId), page, size: ORDERS_PER_PAGE }
  const orders = useQuery({
    queryKey: ['payment-orders', accountId, request],
    enabled: !error && showList,
    queryFn: ({ signal }) => getCustomerPaymentOrders(request, signal),
  })

  return { summary, booking, orders, showList, filtered, refresh: () => client.invalidateQueries() }
}
