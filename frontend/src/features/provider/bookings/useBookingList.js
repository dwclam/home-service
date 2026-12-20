import { useEffect, useRef, useState } from 'react'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { getMyProviderBookings } from '../../booking/api'
import { notifyNavBadgesRefresh } from '../../notifications/useNavBadges'
import { bookingRange, dueAt, mainStatuses, preset, statuses } from './bookingList'

const PAGE_SIZE = 10

export function useBookingList() {
  const client = useQueryClient()
  const [params, setParams] = useSearchParams()
  const status = statuses.includes(params.get('status')) ? params.get('status') : 'ALL'
  const [range, setRange] = useState(() => preset('ALL'))
  const [page, setPage] = useState(0)
  const [keyword, setKeyword] = useState('')
  const [search, setSearch] = useState('')
  const dates = bookingRange(range)

  useEffect(() => {
    if (keyword.trim() === search) return
    // getMyProviderBookings lọc từ khóa trên trang API trả về.
    const timer = setTimeout(() => setSearch(keyword.trim()), 300)
    return () => clearTimeout(timer)
  }, [keyword, search])

  const request = { status, ...dates, keyword: search, page, size: PAGE_SIZE }
  const list = useQuery({
    queryKey: ['bookings', 'list', request],
    queryFn: async () => (await getMyProviderBookings(request)).pageData,
    staleTime: 0,
  })

  const counts = useQueries({
    queries: mainStatuses.map(key => ({
      queryKey: ['bookings', 'count', key, dates],
      queryFn: async () => {
        const { pageData } = await getMyProviderBookings({ status: key, ...dates, size: 1 })
        return pageData.totalElements
      },
    })),
  })

  // Nếu xử lý đơn cuối trên một trang, quay về trang cuối còn dữ liệu.
  if (list.data && page >= list.data.totalPages) setPage(list.data.totalPages - 1)

  // Đặt hẹn theo hạn của đơn, độc lập với nhịp cập nhật đồng hồ trên giao diện.
  const reloaded = useRef(new Set())
  useEffect(() => {
    const deadlines = (list.data?.items ?? []).map(booking => ({
      key: booking.id + '-' + booking.status,
      at: Date.parse(dueAt(booking)),
    })).filter(({ key, at }) => Number.isFinite(at) && !reloaded.current.has(key))
    if (!deadlines.length) return
    const first = Math.min(...deadlines.map(item => item.at))
    const timer = setTimeout(() => {
      for (const item of deadlines) {
        if (item.at <= Date.now()) reloaded.current.add(item.key)
      }
      client.invalidateQueries({ queryKey: ['bookings'] })
      notifyNavBadgesRefresh()
    }, Math.max(0, first - Date.now()) + 1500)
    return () => clearTimeout(timer)
  }, [client, list.data, list.dataUpdatedAt])

  function selectStatus(next) {
    setPage(0)
    setParams(next === 'ALL' ? {} : { status: next }, { replace: true })
  }

  function selectRange(next) {
    setPage(0)
    setRange(next)
  }

  function reset() {
    selectStatus('ALL')
    selectRange(preset('ALL'))
    setSearch('')
    setKeyword('')
  }

  return {
    list, status, selectStatus, range, selectRange, keyword, setKeyword, search, setPage, reset,
    counts: Object.fromEntries(mainStatuses.map((key, index) => [key, counts[index].data])),
  }
}
