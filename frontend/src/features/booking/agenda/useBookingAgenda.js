import { useEffect, useState } from 'react'
import { keepPreviousData, QueryClient, useQuery } from '@tanstack/react-query'
import { isChatSocketConnected, subscribeChatEvents } from '../../../lib/chatSocket'
import { getCustomerAgenda } from '../api'

const initial = { view: 'ALL', status: '', keyword: '', page: 0 }

function needsSync(data) {
  return data?.paymentsDue.length > 0 || data?.bookings.items.some(booking =>
    ['PENDING_PROVIDER', 'PENDING_DEPOSIT', 'CONFIRMED', 'IN_PROGRESS'].includes(booking.status))
}

// Keep the clock aligned with the server even when the customer's clock is off.
function useAgendaClock(data, refresh) {
  const [tick, setTick] = useState(() => Date.now())
  const active = needsSync(data)
  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), active ? 1000 : 60000)
    return () => clearInterval(timer)
  }, [active])

  useEffect(() => {
    if (!data) return
    const deadlines = [
      ...data.paymentsDue.map(due => Date.parse(due.dueAt)),
      ...data.bookings.items.filter(b => b.status === 'PENDING_PROVIDER').map(b => Date.parse(b.requestExpiresAt)),
    ]
    const next = Math.min(...deadlines.filter(at => at > data.serverMs))
    if (!Number.isFinite(next) || next - data.serverMs > 2_147_483_647) return
    const delay = next - data.serverMs - (Date.now() - data.receivedAt) + 1
    const timer = setTimeout(() => refresh(), Math.max(0, delay))
    return () => clearTimeout(timer)
  }, [data, refresh])

  return data ? data.serverMs + Math.max(0, tick - data.receivedAt) : tick
}

export function useBookingAgenda() {
  const [client] = useState(() => new QueryClient())
  const [filters, setFilters] = useState(initial)
  const [search, setSearch] = useState('')
  const { status, keyword, view, page } = filters

  useEffect(() => {
    if (search.trim() === keyword) return
    const timer = setTimeout(() => {
      setFilters(current => ({ ...current, page: 0, keyword: search.trim() }))
    }, 250)
    return () => clearTimeout(timer)
  }, [search, keyword])

  const params = { view, page, size: 5, status: status || undefined, keyword: keyword || undefined }
  const query = useQuery({
    queryKey: ['customer-agenda', params],
    queryFn: async ({ signal }) => {
      const result = await getCustomerAgenda(params, signal)
      return { ...result, serverMs: Date.parse(result.serverTime), receivedAt: Date.now() }
    },
    retry: false,
    gcTime: 0,
    placeholderData: keepPreviousData,
  }, client)
  const { data, refetch } = query
  const now = useAgendaClock(data, refetch)
  const active = needsSync(data)

  useEffect(() => {
    const sync = () => {
      if (document.visibilityState === 'visible') refetch({ cancelRefetch: false })
    }
    const unsubscribe = subscribeChatEvents({
      onNotification: event => {
        if (['BOOKING', 'REFUND', 'PAYMENT'].includes(event?.notification?.entityType)) sync()
      },
      onReconnect: sync,
    })
    const timer = active && setInterval(() => {
      if (!isChatSocketConnected()) sync()
    }, 60000)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      clearInterval(timer)
      unsubscribe()
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [active, refetch])

  function select(view, status = '') {
    setFilters(current => ({ ...current, view, status, page: 0 }))
  }

  function reset(view = 'ALL') {
    setSearch('')
    setFilters({ ...initial, view })
  }

  const dues = (data?.paymentsDue ?? []).filter(due =>
    due.status === 'COMPLETED' || Date.parse(due.dueAt) > now)
  const overdue = dues.filter(due => due.status === 'COMPLETED' && Date.parse(due.dueAt) < now)
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))

  return {
    query, now, overdue, dues, filters, search, setSearch, select, reset,
    setPage: page => setFilters(current => ({ ...current, page })),
  }
}
