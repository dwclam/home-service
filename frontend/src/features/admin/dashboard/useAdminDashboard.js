import { useEffect, useState } from 'react'
import { QueryClient, useQuery } from '@tanstack/react-query'
import { http } from '../../../lib/http'
import { getAdminDashboard } from '../operationsApi'

// Bộ nhớ chỉ tồn tại trong khu vực quản trị của một tài khoản.
export function useAdminQueries() {
  const [client] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        gcTime: 60_000,
        retry: false,
        refetchOnWindowFocus: false,
        networkMode: 'always',
      },
    },
  }))

  useEffect(() => {
    // Sau thao tác ghi, không dùng lại số liệu hoặc thông báo trước thao tác đó.
    const id = http.interceptors.response.use(response => {
      const { method, url } = response.config
      if (/^(post|patch|put|delete)$/i.test(method) && /^\/(v1\/)?admin\//.test(url)) {
        client.resetQueries({ queryKey: ['admin'] })
      }
      return response
    })
    return () => http.interceptors.response.eject(id)
  }, [client])

  return client
}

export function useAdminDashboard({ from, to }, enabled = true) {
  return useQuery({
    queryKey: ['admin', 'dashboard', from || null, to || null],
    queryFn: () => getAdminDashboard({ from, to }),
    enabled,
  })
}
