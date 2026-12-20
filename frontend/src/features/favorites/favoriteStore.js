import { create } from 'zustand'
import {
  getFavoriteIds,
  saveFavoriteService,
  removeFavoriteService,
  saveFavoriteProvider,
  removeFavoriteProvider,
} from './favoriteApi'

const SEEN_STORAGE_PREFIX = 'nestify_favorites_seen_v1_'

const normalizeId = (value) => {
  const num = Number(value)
  return Number.isFinite(num) && num > 0 ? num : null
}

const makeFavoriteKey = (type, id) => `${type}:${id}`

const buildFavoriteKeys = (serviceIds = [], providerIds = []) => [
  ...serviceIds.map((id) => makeFavoriteKey('s', id)),
  ...providerIds.map((id) => makeFavoriteKey('p', id)),
]

const readSeenKeys = (accountId) => {
  if (!accountId || typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(`${SEEN_STORAGE_PREFIX}${accountId}`)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.filter((item) => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

const writeSeenKeys = (accountId, keys) => {
  if (!accountId || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      `${SEEN_STORAGE_PREFIX}${accountId}`,
      JSON.stringify(keys)
    )
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
}

export const useFavoriteStore = create((set, get) => ({
  serviceIds: [],
  providerIds: [],
  seenKeys: [],
  loadedForAccountId: null,
  isLoadingIds: false,

  loadFavorites: async (accountId) => {
    const safeAccountId = normalizeId(accountId)
    if (!safeAccountId) return
    const state = get()
    if (state.loadedForAccountId === safeAccountId || state.isLoadingIds) {
      return
    }
    set({ isLoadingIds: true })
    try {
      const data = await getFavoriteIds()
      const nextServiceIds = data.serviceIds.map(Number).filter(Boolean)
      const nextProviderIds = data.providerIds.map(Number).filter(Boolean)
      const allCurrentKeys = buildFavoriteKeys(nextServiceIds, nextProviderIds)
      const isOnFavoritesPage =
        typeof window !== 'undefined' &&
        window.location?.pathname === '/customer/favorites'

      let nextSeenKeys
      if (isOnFavoritesPage) {
        nextSeenKeys = allCurrentKeys
      } else {
        const currentKeySet = new Set(allCurrentKeys)
        nextSeenKeys = readSeenKeys(safeAccountId).filter((key) =>
          currentKeySet.has(key)
        )
      }
      writeSeenKeys(safeAccountId, nextSeenKeys)

      set({
        serviceIds: nextServiceIds,
        providerIds: nextProviderIds,
        seenKeys: nextSeenKeys,
        loadedForAccountId: safeAccountId,
      })
    } catch {
      // Bỏ qua lỗi mạng thoáng qua; người dùng vẫn có thể bấm lưu bình thường
    } finally {
      set({ isLoadingIds: false })
    }
  },

  markFavoritesSeen: () => {
    const { serviceIds, providerIds, loadedForAccountId } = get()
    const nextSeenKeys = buildFavoriteKeys(serviceIds, providerIds)
    writeSeenKeys(loadedForAccountId, nextSeenKeys)
    set({ seenKeys: nextSeenKeys })
  },

  syncFavoritesSnapshot: (nextServiceIds = [], nextProviderIds = []) => {
    const normalizedServiceIds = nextServiceIds.map(normalizeId).filter(Boolean)
    const normalizedProviderIds = nextProviderIds.map(normalizeId).filter(Boolean)
    const { loadedForAccountId } = get()
    const nextSeenKeys = buildFavoriteKeys(
      normalizedServiceIds,
      normalizedProviderIds
    )
    writeSeenKeys(loadedForAccountId, nextSeenKeys)
    set({
      serviceIds: normalizedServiceIds,
      providerIds: normalizedProviderIds,
      seenKeys: nextSeenKeys,
    })
  },

  resetFavorites: () =>
    set({
      serviceIds: [],
      providerIds: [],
      seenKeys: [],
      loadedForAccountId: null,
      isLoadingIds: false,
    }),

  toggleServiceFavorite: async (rawServiceId) => {
    const serviceId = normalizeId(rawServiceId)
    if (!serviceId) return { saved: false }

    const { serviceIds: prevIds, seenKeys: prevSeenKeys, loadedForAccountId } = get()
    const wasSaved = prevIds.includes(serviceId)
    const nextIds = wasSaved
      ? prevIds.filter((id) => id !== serviceId)
      : [serviceId, ...prevIds]
    const favKey = makeFavoriteKey('s', serviceId)
    const nextSeenKeys = prevSeenKeys.filter((key) => key !== favKey)

    // Optimistic UI update tức thì (chuẩn Airbnb / TaskRabbit)
    set({ serviceIds: nextIds, seenKeys: nextSeenKeys })
    writeSeenKeys(loadedForAccountId, nextSeenKeys)

    try {
      if (wasSaved) {
        await removeFavoriteService(serviceId)
      } else {
        await saveFavoriteService(serviceId)
      }
      return { saved: !wasSaved }
    } catch (error) {
      // Rollback nếu lỗi mạng/server
      set({ serviceIds: prevIds, seenKeys: prevSeenKeys })
      writeSeenKeys(loadedForAccountId, prevSeenKeys)
      throw error
    }
  },

  toggleProviderFavorite: async (rawProviderId) => {
    const providerId = normalizeId(rawProviderId)
    if (!providerId) return { saved: false }

    const { providerIds: prevIds, seenKeys: prevSeenKeys, loadedForAccountId } = get()
    const wasSaved = prevIds.includes(providerId)
    const nextIds = wasSaved
      ? prevIds.filter((id) => id !== providerId)
      : [providerId, ...prevIds]
    const favKey = makeFavoriteKey('p', providerId)
    const nextSeenKeys = prevSeenKeys.filter((key) => key !== favKey)

    set({ providerIds: nextIds, seenKeys: nextSeenKeys })
    writeSeenKeys(loadedForAccountId, nextSeenKeys)

    try {
      if (wasSaved) {
        await removeFavoriteProvider(providerId)
      } else {
        await saveFavoriteProvider(providerId)
      }
      return { saved: !wasSaved }
    } catch (error) {
      set({ providerIds: prevIds, seenKeys: prevSeenKeys })
      writeSeenKeys(loadedForAccountId, prevSeenKeys)
      throw error
    }
  },
}))
