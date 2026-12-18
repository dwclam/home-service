import { create } from 'zustand'
import {
  getFavoriteIds,
  saveFavoriteService,
  removeFavoriteService,
  saveFavoriteProvider,
  removeFavoriteProvider,
} from './favoriteApi'

const normalizeId = (value) => {
  const num = Number(value)
  return Number.isFinite(num) && num > 0 ? num : null
}

export const useFavoriteStore = create((set, get) => ({
  serviceIds: [],
  providerIds: [],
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
      set({
        serviceIds: data.serviceIds.map(Number).filter(Boolean),
        providerIds: data.providerIds.map(Number).filter(Boolean),
        loadedForAccountId: safeAccountId,
      })
    } catch {
      // Bỏ qua lỗi mạng thoáng qua; người dùng vẫn có thể bấm lưu bình thường
    } finally {
      set({ isLoadingIds: false })
    }
  },

  resetFavorites: () =>
    set({
      serviceIds: [],
      providerIds: [],
      loadedForAccountId: null,
      isLoadingIds: false,
    }),

  toggleServiceFavorite: async (rawServiceId) => {
    const serviceId = normalizeId(rawServiceId)
    if (!serviceId) return { saved: false }

    const prevIds = get().serviceIds
    const wasSaved = prevIds.includes(serviceId)
    const nextIds = wasSaved
      ? prevIds.filter((id) => id !== serviceId)
      : [serviceId, ...prevIds]

    // Optimistic UI update tức thì (chuẩn Airbnb / TaskRabbit)
    set({ serviceIds: nextIds })

    try {
      if (wasSaved) {
        await removeFavoriteService(serviceId)
      } else {
        await saveFavoriteService(serviceId)
      }
      return { saved: !wasSaved }
    } catch (error) {
      // Rollback nếu lỗi mạng/server
      set({ serviceIds: prevIds })
      throw error
    }
  },

  toggleProviderFavorite: async (rawProviderId) => {
    const providerId = normalizeId(rawProviderId)
    if (!providerId) return { saved: false }

    const prevIds = get().providerIds
    const wasSaved = prevIds.includes(providerId)
    const nextIds = wasSaved
      ? prevIds.filter((id) => id !== providerId)
      : [providerId, ...prevIds]

    set({ providerIds: nextIds })

    try {
      if (wasSaved) {
        await removeFavoriteProvider(providerId)
      } else {
        await saveFavoriteProvider(providerId)
      }
      return { saved: !wasSaved }
    } catch (error) {
      set({ providerIds: prevIds })
      throw error
    }
  },
}))
