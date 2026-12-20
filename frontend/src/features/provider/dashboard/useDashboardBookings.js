import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BOOKING_STATUS } from '../../../constants/status'
import { isChatSocketConnected, subscribeChatEvents } from '../../../lib/chatSocket'
import { getMyProviderBookings } from '../../booking/api'
import { startOfDay } from './schedule'

// Lịch trả theo giờ hẹn, yêu cầu trả theo ngày tạo mới nhất.
// Đọc hết các trang trước khi chọn những yêu cầu có hạn phản hồi gần nhất.
async function loadBookings(params) {
  const bookings = []
  let page = 0
  let totalPages
  do {
    const { pageData } = await getMyProviderBookings({ ...params, page, size: 200 })
    bookings.push(...pageData.items)
    totalPages = pageData.totalPages
    page += 1
  } while (page < totalPages)
  return bookings
}

function deadlineOf(booking) {
  return booking.requestExpiresAt ? Date.parse(booking.requestExpiresAt) : Infinity
}

export function useDashboardBookings() {
  const client = useQueryClient()
  const [connected, setConnected] = useState(isChatSocketConnected)
  const refetchInterval = connected ? false : 60_000
  const [now, setNow] = useState(() => new Date())
  const [picked, setPicked] = useState(null)
  const selected = picked ?? now
  const sunday = startOfDay(selected, -selected.getDay())
  const from = sunday.toISOString()
  const to = startOfDay(sunday, 7).toISOString()

  const calendar = useQuery({
    queryKey: ['bookings', 'week', from, to],
    queryFn: () => loadBookings({ from, to }),
    refetchInterval,
  })
  const pending = useQuery({
    queryKey: ['bookings', BOOKING_STATUS.PENDING_PROVIDER],
    queryFn: async () => {
      const requests = await loadBookings({ status: BOOKING_STATUS.PENDING_PROVIDER })
      return requests.sort((a, b) => deadlineOf(a) - deadlineOf(b))
    },
    refetchInterval,
  })
  const deposits = useQuery({
    queryKey: ['bookings', BOOKING_STATUS.PENDING_DEPOSIT],
    queryFn: async () => {
      const { pageData } = await getMyProviderBookings({ status: BOOKING_STATUS.PENDING_DEPOSIT, size: 1 })
      return pageData.totalElements
    },
    refetchInterval,
  })

  useEffect(() => {
    const refresh = () => client.invalidateQueries({ queryKey: ['bookings'] })
    return subscribeChatEvents({
      onNotification: refresh,
      onReconnect: refresh,
      onConnectionChange: setConnected,
    })
  }, [client])

  // Cập nhật vào đầu phút hoặc ngay khi tới hạn, không đếm ngược mỗi giây.
  const nextDeadline = pending.data?.find(item => deadlineOf(item) > now)?.requestExpiresAt
  useEffect(() => {
    const minute = 60_000
    const nextMinute = (Math.floor(now.getTime() / minute) + 1) * minute
    const deadline = nextDeadline ? Date.parse(nextDeadline) : Infinity
    const timer = setTimeout(() => {
      const current = new Date()
      setNow(current)
      if (current >= deadline) client.invalidateQueries({ queryKey: ['bookings', BOOKING_STATUS.PENDING_PROVIDER] })
    }, Math.min(nextMinute, deadline) - Date.now())
    return () => clearTimeout(timer)
  }, [client, now, nextDeadline])

  return { calendar, pending, deposits, sunday, selected, setPicked, now }
}
