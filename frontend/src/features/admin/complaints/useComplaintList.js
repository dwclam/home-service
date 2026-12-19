import { useCallback, useEffect, useState } from 'react'
import { getAdminComplaints } from '../operationsApi'

export const pageSize = 6

export function useComplaintList(query, accountId, setQuery) {
  const [result, setResult] = useState(null)

  const updateLastMessage = useCallback((id, sentAt) => {
    setResult(current => {
      const data = current?.pageData
      const row = data?.items.find(item => String(item.id) === id)
      if (!row || (row.lastMessageAt && Date.parse(row.lastMessageAt) >= Date.parse(sentAt))) return current
      const items = data.items.map(item => item === row ? { ...item, lastMessageAt: sentAt } : item)
      return { ...current, pageData: { ...data, items } }
    })
  }, [])

  useEffect(() => {
    let active = true
    async function load() {
      const { page, status, category, scope, keyword } = query
      const { pageData } = await getAdminComplaints({
        status, category, keyword, page, size: pageSize,
        assignedAdminId: scope === 'MINE' ? accountId : undefined,
        unassignedOnly: scope === 'UNASSIGNED',
      })
      if (!active) return
      if (page >= pageData.totalPages && page > 0) {
        setQuery({ ...query, page: pageData.totalPages - 1 })
        return
      }
      setResult({ query, pageData, loadedAt: new Date() })
    }
    load().catch(error => {
      if (active) setResult({
        query, error: error?.response?.data?.message || 'Không thể tải danh sách khiếu nại.',
      })
    })
    return () => { active = false }
  }, [accountId, query, setQuery])

  return { result: result?.query === query ? result : null, updateLastMessage }
}
