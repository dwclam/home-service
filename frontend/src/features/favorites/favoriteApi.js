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

export const getFavoriteIds = async () => {
  const response = await http.get('/v1/customer/favorites/ids')
  const data = unwrapResponse(response.data)
  return {
    serviceIds: Array.isArray(data?.serviceIds) ? data.serviceIds : [],
    providerIds: Array.isArray(data?.providerIds) ? data.providerIds : [],
  }
}

export const getFavoriteServices = async () => {
  const response = await http.get('/v1/customer/favorites/services')
  const data = unwrapResponse(response.data)
  return Array.isArray(data) ? data : []
}

export const saveFavoriteService = async (serviceId) => {
  await http.post(`/v1/customer/favorites/services/${serviceId}`)
}

export const removeFavoriteService = async (serviceId) => {
  await http.delete(`/v1/customer/favorites/services/${serviceId}`)
}

export const getFavoriteProviders = async () => {
  const response = await http.get('/v1/customer/favorites/providers')
  const data = unwrapResponse(response.data)
  return Array.isArray(data) ? data : []
}

export const saveFavoriteProvider = async (providerId) => {
  await http.post(`/v1/customer/favorites/providers/${providerId}`)
}

export const removeFavoriteProvider = async (providerId) => {
  await http.delete(`/v1/customer/favorites/providers/${providerId}`)
}
