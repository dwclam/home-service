import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'

import { useAuthStore } from '../auth/authStore'
import { ROLES } from '../../constants/roles'
import { getProviderApplications } from '../admin/providerApplicationApi'
import { getAdminComplaints } from '../admin/operationsApi'
import { getAdminPayments } from '../admin/paymentReconciliationApi'
import { getAdminRefunds } from '../admin/refundApi'
import {
  getAdminPayouts,
  getAdminProviderBankAccounts,
} from '../admin/settlementAndPayoutApi'
import {
  getAdminBookings,
  getMyCustomerBookings,
  getMyProviderBookings,
} from '../booking/api'
import {
  isChatSocketConnected,
  subscribeChatEvents,
} from '../../lib/chatSocket'

const NAV_BADGES_REFRESH_EVENT = 'nestify:nav-badges-refresh'
const POLL_INTERVAL_MS = 60000
const POLL_PAGE_SIZE = 20
const MAX_SEEN_PER_SECTION = 300

export const notifyNavBadgesRefresh = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NAV_BADGES_REFRESH_EVENT))
  }
}

const getStorageKey = (accountId, scope) =>
  `nestify:nav-seen:${scope}:${accountId}`

const readSeenMap = (accountId, scope) => {
  if (typeof window === 'undefined' || !accountId) return {}
  try {
    const raw = window.localStorage.getItem(getStorageKey(accountId, scope))
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

const writeSeenMap = (accountId, scope, map) => {
  if (typeof window === 'undefined' || !accountId) return
  try {
    window.localStorage.setItem(
      getStorageKey(accountId, scope),
      JSON.stringify(map)
    )
  } catch {
    // Bỏ qua nếu trình duyệt chặn storage
  }
}

const markKeysSeen = (seenMap, section, keys = []) => {
  if (!keys.length) return seenMap
  const prevList = Array.isArray(seenMap[section]) ? seenMap[section] : []
  const mergedSet = new Set(prevList)
  let changed = false
  for (const key of keys) {
    if (!mergedSet.has(key)) {
      mergedSet.add(key)
      changed = true
    }
  }
  if (!changed) return seenMap
  const nextList = Array.from(mergedSet).slice(-MAX_SEEN_PER_SECTION)
  return {
    ...seenMap,
    [section]: nextList,
  }
}

const computeUnreadCount = (seenMap, section, entry) => {
  const keys = entry?.keys || []
  const overflow = Number(entry?.overflow || 0)
  const seenSet = new Set(
    Array.isArray(seenMap[section]) ? seenMap[section] : []
  )
  let unseen = 0
  for (const key of keys) {
    if (!seenSet.has(key)) unseen += 1
  }
  return unseen + overflow
}

const extractIds = (items = [], prefix = '', idSelector = (item) => item?.id) =>
  (Array.isArray(items) ? items : [])
    .map((item) => idSelector(item))
    .filter((id) => id !== undefined && id !== null && id !== '')
    .map((id) => `${prefix}${id}`)

/**
 * Hook quản lý số thông báo chưa xem theo từng mục menu:
 * - Lưu danh sách ID đã xem trong localStorage theo accountId.
 * - Khi người dùng bấm vào trang của mục đó, toàn bộ mục hiện tại được đánh dấu đã xem ngay lập tức (badge biến mất).
 * - Khi có đơn / hồ sơ / khiếu nại mới phát sinh (ID mới chưa nằm trong danh sách đã xem), badge tự động hiện lại và in đậm.
 */
const useSeenAwareBadgePoller = ({
  isEnabled,
  accountId,
  scope,
  routeMatchers,
  fetchSnapshot,
  initialCounts,
}) => {
  const location = useLocation()
  const pathnameRef = useRef(location.pathname)
  const latestSnapshotRef = useRef({})
  const [counts, setCounts] = useState(initialCounts)

  const syncVisibleCounts = useCallback(
    (snapshot, currentPathname) => {
      if (!accountId) return
      let seenMap = readSeenMap(accountId, scope)
      let seenChanged = false

      const nextCounts = { ...initialCounts }
      for (const [section, matcher] of Object.entries(routeMatchers)) {
        const entry = snapshot[section] || { keys: [], overflow: 0 }
        const isViewingSection = matcher(currentPathname)

        if (isViewingSection) {
          if (entry.keys.length > 0) {
            const updatedMap = markKeysSeen(seenMap, section, entry.keys)
            if (updatedMap !== seenMap) {
              seenMap = updatedMap
              seenChanged = true
            }
          }
          nextCounts[section] = 0
        } else {
          nextCounts[section] = computeUnreadCount(seenMap, section, entry)
        }
      }

      if (seenChanged) {
        writeSeenMap(accountId, scope, seenMap)
      }
      setCounts(nextCounts)
    },
    [accountId, scope, routeMatchers, initialCounts]
  )

  const runFetch = useCallback(async (force = false) => {
    if (!isEnabled || !accountId) return
    try {
      const snapshot = await fetchSnapshot(force)
      if (!snapshot) return
      latestSnapshotRef.current = snapshot
      syncVisibleCounts(snapshot, pathnameRef.current)
    } catch {
      // Giữ nguyên số hiện tại nếu mất mạng thoáng qua
    }
  }, [isEnabled, accountId, fetchSnapshot, syncVisibleCounts])

  // Khi chuyển sang trang thuộc mục nào, đánh dấu đã xem NGAY LẬP TỨC (0ms)
  useEffect(() => {
    pathnameRef.current = location.pathname
    if (!isEnabled || !accountId) return
    const timer = setTimeout(() => {
      syncVisibleCounts(latestSnapshotRef.current, location.pathname)
      runFetch()
    }, 0)
    return () => clearTimeout(timer)
  }, [location.pathname, isEnabled, accountId, syncVisibleCounts, runFetch])

  useEffect(() => {
    if (!isEnabled || !accountId) return undefined

    const isRealtimeDriven = scope === 'customer' || scope === 'provider'

    const intervalId = setInterval(() => {
      if (isRealtimeDriven && isChatSocketConnected()) {
        return
      }
      if (
        typeof document === 'undefined' ||
        document.visibilityState === 'visible'
      ) {
        runFetch()
      }
    }, POLL_INTERVAL_MS)

    const unsubscribeSocket = isRealtimeDriven
      ? subscribeChatEvents({
          onNotification: () => {
            runFetch()
          },
          onReconnect: () => {
            runFetch()
          },
        })
      : null

    const handleRefresh = event => {
      runFetch(event.type === NAV_BADGES_REFRESH_EVENT)
    }

    const handleVisibility = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible'
      ) {
        runFetch()
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener(NAV_BADGES_REFRESH_EVENT, handleRefresh)
      window.addEventListener('focus', handleRefresh)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility)
    }

    return () => {
      clearInterval(intervalId)
      unsubscribeSocket?.()
      if (typeof window !== 'undefined') {
        window.removeEventListener(NAV_BADGES_REFRESH_EVENT, handleRefresh)
        window.removeEventListener('focus', handleRefresh)
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility)
      }
    }
  }, [isEnabled, accountId, scope, runFetch])

  return isEnabled ? counts : initialCounts
}

const ADMIN_INITIAL_BADGES = {
  bookings: 0,
  payments: 0,
  refunds: 0,
  payouts: 0,
  complaints: 0,
  providerApplications: 0,
}

const ADMIN_ROUTE_MATCHERS = {
  bookings: (p) => p.startsWith('/admin/bookings'),
  payments: (p) => p.startsWith('/admin/payments'),
  refunds: (p) => p.startsWith('/admin/refunds'),
  payouts: (p) => p.startsWith('/admin/payouts'),
  complaints: (p) => p.startsWith('/admin/complaints'),
  providerApplications: (p) => p.startsWith('/admin/provider-applications'),
}

export const useAdminNavBadges = (onPendingChange) => {
  const client = useQueryClient()
  const { isAuthenticated, account } = useAuthStore()
  const isEnabled =
    isAuthenticated &&
    Boolean(account?.id) &&
    account?.accountType === ROLES.ADMIN

  const loadSnapshot = useCallback(async ({ signal }) => {
    // Cho mục Cần xử lý hiển thị ngay khi đủ 3 nguồn, không chờ 6 mục còn lại.
    const tasks = Promise.allSettled([
      getProviderApplications({ status: 'PENDING_REVIEW', page: 0, size: POLL_PAGE_SIZE }),
      getAdminComplaints({ status: 'OPEN', page: 0, size: POLL_PAGE_SIZE }),
      getAdminRefunds({ status: 'PENDING', page: 0, size: POLL_PAGE_SIZE }),
    ])
    const otherBadges = Promise.allSettled([
      getAdminBookings({ status: 'PENDING_PROVIDER', page: 0, size: POLL_PAGE_SIZE }),
      getAdminBookings({ settlementStatus: 'ON_HOLD', page: 0, size: POLL_PAGE_SIZE }),
      getAdminPayments({ needsAttention: true, page: 0, size: POLL_PAGE_SIZE }),
      getAdminPayments({ pendingRefundObligation: true, page: 0, size: POLL_PAGE_SIZE }),
      getAdminPayouts({ status: 'PENDING', page: 0, size: POLL_PAGE_SIZE }),
      getAdminProviderBankAccounts({ status: 'PENDING', page: 0, size: POLL_PAGE_SIZE }),
    ])

    const [pendingAppsRes, openComplaintsRes, pendingRefundsRes] = await tasks
    const appItems =
      pendingAppsRes.status === 'fulfilled'
        ? pendingAppsRes.value?.items || []
        : []
    const appTotal =
      pendingAppsRes.status === 'fulfilled'
        ? Number(pendingAppsRes.value?.totalElements ?? appItems.length)
        : 0

    const complaintItems =
      openComplaintsRes.status === 'fulfilled'
        ? openComplaintsRes.value?.pageData?.items || []
        : []
    const complaintTotal =
      openComplaintsRes.status === 'fulfilled'
        ? Number(
            openComplaintsRes.value?.pageData?.totalElements ??
              complaintItems.length
          )
        : 0

    const pendingRefundItems =
      pendingRefundsRes.status === 'fulfilled' ? pendingRefundsRes.value?.items || [] : []
    const refundTotal = pendingRefundsRes.status === 'fulfilled'
      ? Number(pendingRefundsRes.value?.totalElements ?? pendingRefundItems.length)
      : null
    const refundOverflow = Math.max(0, (refundTotal ?? 0) - pendingRefundItems.length)

    if (signal.aborted) return null
    onPendingChange({
      applications: pendingAppsRes.status === 'fulfilled' ? appTotal : null,
      complaints: openComplaintsRes.status === 'fulfilled' ? complaintTotal : null,
      refunds: refundTotal === null ? null : {
        count: refundTotal,
        // Chỉ cộng tiền khi đã lấy đủ tất cả phiếu.
        amountVnd: refundTotal === pendingRefundItems.length
          ? pendingRefundItems.reduce((total, item) => total + item.amountVnd, 0)
          : null,
      },
    })

    const [
      pendingBookingsRes, heldBookingsRes, attentionPaymentsRes,
      refundObligationsRes, pendingPayoutsRes, pendingBanksRes,
    ] = await otherBadges
    const pendingBookingItems =
      pendingBookingsRes.status === 'fulfilled'
        ? pendingBookingsRes.value?.pageData?.items || []
        : []
    const heldBookingItems =
      heldBookingsRes.status === 'fulfilled'
        ? heldBookingsRes.value?.pageData?.items || []
        : []
    const bookingOverflow =
      (pendingBookingsRes.status === 'fulfilled'
        ? Math.max(
            0,
            Number(pendingBookingsRes.value?.pageData?.totalElements ?? 0) -
              pendingBookingItems.length
          )
        : 0) +
      (heldBookingsRes.status === 'fulfilled'
        ? Math.max(
            0,
            Number(heldBookingsRes.value?.pageData?.totalElements ?? 0) -
              heldBookingItems.length
          )
        : 0)

    const paymentItems =
      attentionPaymentsRes.status === 'fulfilled'
        ? attentionPaymentsRes.value?.items || []
        : []
    const paymentTotal =
      attentionPaymentsRes.status === 'fulfilled'
        ? Number(attentionPaymentsRes.value?.totalElements ?? paymentItems.length)
        : 0

    const awaitingRefundItems =
      refundObligationsRes.status === 'fulfilled'
        ? (refundObligationsRes.value?.items || []).filter(
            (item) => !item.hasPendingRefund
          )
        : []

    const payoutItems =
      pendingPayoutsRes.status === 'fulfilled'
        ? pendingPayoutsRes.value?.items || []
        : []
    const pendingBankItems =
      pendingBanksRes.status === 'fulfilled'
        ? pendingBanksRes.value?.items || []
        : []
    const payoutOverflow =
      (pendingPayoutsRes.status === 'fulfilled'
        ? Math.max(
            0,
            Number(pendingPayoutsRes.value?.totalElements ?? 0) -
              payoutItems.length
          )
        : 0) +
      (pendingBanksRes.status === 'fulfilled'
        ? Math.max(
            0,
            Number(pendingBanksRes.value?.totalElements ?? 0) -
              pendingBankItems.length
          )
        : 0)

    return {
      providerApplications: {
        keys: extractIds(appItems, 'app:'),
        overflow: Math.max(0, appTotal - appItems.length),
      },
      complaints: {
        keys: extractIds(complaintItems, 'cmp:'),
        overflow: Math.max(0, complaintTotal - complaintItems.length),
      },
      bookings: {
        keys: [
          ...extractIds(pendingBookingItems, 'bk-p:'),
          ...extractIds(heldBookingItems, 'bk-h:'),
        ],
        overflow: bookingOverflow,
      },
      payments: {
        keys: extractIds(
          paymentItems,
          'pay:',
          (item) => `${item?.id}:${item?.status || ''}`
        ),
        overflow: Math.max(0, paymentTotal - paymentItems.length),
      },
      refunds: {
        keys: [
          ...extractIds(pendingRefundItems, 'rf:'),
          ...extractIds(awaitingRefundItems, 'rf-ob:'),
        ],
        overflow: refundOverflow,
      },
      payouts: {
        keys: [
          ...extractIds(payoutItems, 'po:'),
          ...extractIds(
            pendingBankItems,
            'bk-bank:',
            (item) => item?.providerId ?? item?.id
          ),
        ],
        overflow: payoutOverflow,
      },
    }
  }, [onPendingChange])

  const fetchAdminSnapshot = useCallback(force => client.fetchQuery({
    queryKey: ['admin', 'badges', account?.id],
    queryFn: loadSnapshot,
    ...(force && { staleTime: 0 }),
  }), [client, account?.id, loadSnapshot])

  return useSeenAwareBadgePoller({
    isEnabled,
    accountId: account?.id,
    scope: 'admin',
    routeMatchers: ADMIN_ROUTE_MATCHERS,
    fetchSnapshot: fetchAdminSnapshot,
    initialCounts: ADMIN_INITIAL_BADGES,
  })
}

const PROVIDER_INITIAL_BADGES = {
  bookings: 0,
}

const PROVIDER_ROUTE_MATCHERS = {
  bookings: (p) => p.startsWith('/provider/bookings'),
}

export const useProviderNavBadges = () => {
  const { isAuthenticated, account } = useAuthStore()
  const isEnabled =
    isAuthenticated &&
    Boolean(account?.id) &&
    account?.accountType === ROLES.PROVIDER

  const fetchProviderSnapshot = useCallback(async () => {
    const res = await getMyProviderBookings({
      status: 'PENDING_PROVIDER',
      page: 0,
      size: POLL_PAGE_SIZE,
    })
    const items = res?.pageData?.items || []
    const total = Number(res?.pageData?.totalElements ?? items.length)
    return {
      bookings: {
        keys: extractIds(items, 'p-bk:'),
        overflow: Math.max(0, total - items.length),
      },
    }
  }, [])

  return useSeenAwareBadgePoller({
    isEnabled,
    accountId: account?.id,
    scope: 'provider',
    routeMatchers: PROVIDER_ROUTE_MATCHERS,
    fetchSnapshot: fetchProviderSnapshot,
    initialCounts: PROVIDER_INITIAL_BADGES,
  })
}

const CUSTOMER_INITIAL_BADGES = {
  bookings: 0,
}

const CUSTOMER_ROUTE_MATCHERS = {
  bookings: (p) => p.startsWith('/customer/bookings'),
}

export const useCustomerNavBadges = () => {
  const { isAuthenticated, account } = useAuthStore()
  const isEnabled =
    isAuthenticated &&
    Boolean(account?.id) &&
    account?.accountType === ROLES.CUSTOMER

  const fetchCustomerSnapshot = useCallback(async () => {
    const res = await getMyCustomerBookings({
      status: 'PENDING_DEPOSIT',
      page: 0,
      size: POLL_PAGE_SIZE,
    })
    const nowMs = Date.now()
    const rawItems = res?.pageData?.items || []
    const items = rawItems.filter((item) => {
      if (!item?.depositDueAt) return true
      const dueMs = new Date(item.depositDueAt).getTime()
      return Number.isNaN(dueMs) || dueMs > nowMs
    })
    const expiredInPage = rawItems.length - items.length
    const total = Math.max(
      0,
      Number(res?.pageData?.totalElements ?? rawItems.length) - expiredInPage
    )
    return {
      bookings: {
        keys: extractIds(items, 'c-bk:'),
        overflow: Math.max(0, total - items.length),
      },
    }
  }, [])

  return useSeenAwareBadgePoller({
    isEnabled,
    accountId: account?.id,
    scope: 'customer',
    routeMatchers: CUSTOMER_ROUTE_MATCHERS,
    fetchSnapshot: fetchCustomerSnapshot,
    initialCounts: CUSTOMER_INITIAL_BADGES,
  })
}
