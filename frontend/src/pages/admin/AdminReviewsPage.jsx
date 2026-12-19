import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Inbox, RefreshCw, SearchX } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  getAdminReviewDetail,
  getAdminReviews,
  hideAdminReview,
  unhideAdminReview,
} from '../../features/admin/reviewModerationApi'
import { getAdminUserDetail } from '../../features/admin/userApi'
import { AdminPageHeading, DashboardLayout } from '../../features/admin/dashboard/DashboardNav'
import { DashboardDrawer } from '../../features/admin/dashboard/DashboardDrawer'
import { ReviewToolbar } from '../../features/admin/reviews/ReviewToolbar'
import { ReviewList } from '../../features/admin/reviews/ReviewList'
import { HideReviewDialog, ReviewPreviewDrawer } from '../../features/admin/reviews/ReviewDialogs'
import {
  DEFAULT_FILTERS,
  parseProviderId,
  readReviewFilters,
  writeReviewFilters,
} from '../../features/admin/reviews/reviewList'
import '../../features/admin/bookings/bookings.css'
import '../../features/admin/reviews/reviews.css'

const allTime = { preset: 'ALL' }

async function isHideConflict(error, review) {
  const { status, data } = error.response ?? {}
  if (status === 404 || status === 409) return true
  if (status !== 400 || data?.code !== 'BUSINESS_ERROR') return false

  // Chỉ đóng form khi xác nhận đánh giá đã đổi trạng thái hoặc bị xóa.
  try {
    const latest = await getAdminReviewDetail(review.id)
    return latest?.status === 'HIDDEN'
  } catch (detailError) {
    return detailError.response?.status === 404
  }
}

export function AdminReviewsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = readReviewFilters(searchParams)
  const { status, rating, providerId } = filters
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(8)
  const [reloadTick, setReloadTick] = useState(0)
  const [providerNames, setProviderNames] = useState({})
  const [result, setResult] = useState(null)
  const [drawerTarget, setDrawerTarget] = useState(null)
  const [hidingReview, setHidingReview] = useState(null)
  const [unhidingId, setUnhidingId] = useState(null)
  const [view, setView] = useState(null)

  const query = useMemo(
    () => ({ status, rating, providerId, page, size, reloadTick }),
    [status, rating, providerId, page, size, reloadTick]
  )
  const activeQuery = useRef(null)
  const current = result?.query === query ? result : null
  const data = current?.data
  const hasFilter = status !== 'ALL' || rating !== 'ALL' || Boolean(providerId)

  const drawerIndex = drawerTarget && data
    ? data.items.findIndex((item) => item.id === drawerTarget.id)
    : -1

  const providerName = providerNames[providerId] || data?.items.find(
    (item) => String(item.providerId) === providerId
  )?.providerName
  const { data: provider } = useQuery({
    queryKey: ['admin', 'review-provider', providerId],
    queryFn: ({ signal }) => getAdminUserDetail(providerId, { signal }),
    enabled: Boolean(providerId && current && !providerName),
  })
  const providerLabel = providerName || provider?.displayName || provider?.email

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    activeQuery.current = query
    getAdminReviews(query, { signal })
      .then((pageData) => {
        if (signal.aborted) return
        if (query.page > 0 && query.page >= pageData.totalPages) {
          setPage(Math.max(0, pageData.totalPages - 1))
          return
        }
        // Khi chuyển trang, chọn đầu/cuối trang mới. Khi tải lại, giữ đúng ID đang xem.
        setDrawerTarget((target) => {
          if (!target) return null
          const row = target.offset != null
            ? pageData.items.at(target.offset)
            : pageData.items.find((item) => item.id === target.id)
          return row ? { id: row.id } : null
        })
        setResult({ query, data: pageData, loadedAt: new Date() })
      })
      .catch((error) => {
        if (signal.aborted) return
        setResult({
          query,
          error: error.response?.data?.message || 'Không thể tải danh sách đánh giá lúc này.',
        })
      })

    return () => {
      activeQuery.current = null
      controller.abort()
    }
  }, [query])

  function changeFilters(patch) {
    setDrawerTarget(null)
    setPage(0)
    setSearchParams(writeReviewFilters(searchParams, { ...filters, ...patch }), { replace: true })
  }

  function changePage({ page = 0, size: nextSize }) {
    setDrawerTarget(null)
    if (nextSize) setSize(nextSize)
    setPage(page)
  }

  function selectProvider(id, name) {
    const providerId = parseProviderId(id)
    if (providerId && name) {
      setProviderNames((prev) => ({ ...prev, [providerId]: name }))
    }
    changeFilters({ providerId })
  }

  function clearFilters() {
    changeFilters(DEFAULT_FILTERS)
  }

  function refresh() {
    setReloadTick((tick) => tick + 1)
  }

  function preview(index) {
    if (!data) return
    if (index < 0 || index >= data.items.length) {
      const previous = index < 0
      setPage((prev) => prev + (previous ? -1 : 1))
      setDrawerTarget({ offset: previous ? -1 : 0 })
      return
    }
    setDrawerTarget({ id: data.items[index].id })
  }

  function applyModeration({ data: updated, message }) {
    toast.success(message)
    // Sau khi đổi tab hoặc bộ lọc, chỉ danh sách hiện tại mới biết đúng tổng số.
    if (activeQuery.current !== query || status !== 'ALL' || !updated) {
      refresh()
      return
    }
    setResult((prev) => {
      if (prev?.query !== query || !prev.data) return prev
      return {
        ...prev,
        data: {
          ...prev.data,
          items: prev.data.items.map((item) => item.id === updated.id ? updated : item),
        },
      }
    })
  }

  async function handleConfirmHide(values) {
    if (!hidingReview?.id) return
    try {
      const response = await hideAdminReview(hidingReview.id, values)
      setHidingReview(null)
      applyModeration(response)
    } catch (error) {
      if (!(await isHideConflict(error, hidingReview))) throw error
      toast.error('Đánh giá đã thay đổi. Đang tải lại danh sách.')
      setHidingReview(null)
      setDrawerTarget(null)
      refresh()
    }
  }

  async function handleUnhide(review) {
    setUnhidingId(review.id)
    try {
      applyModeration(await unhideAdminReview(review.id))
    } catch (error) {
      toast.error(error.response?.data?.message || 'Không thể hiện lại đánh giá lúc này.')
      refresh()
    } finally {
      setUnhidingId(null)
    }
  }

  return (
    <DashboardLayout show={(key) => setView({ key })}>
      <div className="bk-page rv-page">
        <AdminPageHeading title="Kiểm duyệt đánh giá" updatedAt={current?.loadedAt}>
          <button
            type="button"
            className="ov-btn bk-scan"
            disabled={!current}
            onClick={refresh}
            aria-label="Làm mới"
            title="Làm mới danh sách"
          >
            <RefreshCw size={16} className={!current ? 'rv-spin' : ''} aria-hidden="true" />
            <span>Làm mới</span>
          </button>
        </AdminPageHeading>

        <div className="bk-list">
          <ReviewToolbar
            filters={filters}
            providerLabel={providerLabel}
            onChange={changeFilters}
            onSelectProvider={selectProvider}
            onClearFilters={clearFilters}
          />

          {!current ? (
            <div className="ov-empty" role="status">Đang tải danh sách đánh giá…</div>
          ) : current.error ? (
            <div className="ov-empty" role="alert">
              {current.error}
              <button type="button" className="ov-link" onClick={refresh}>
                Thử lại
              </button>
            </div>
          ) : !data.items.length ? (
            <div className="ov-empty" role="status">
              {hasFilter ? <SearchX size={32} aria-hidden="true" /> : <Inbox size={32} aria-hidden="true" />}
              <b>{hasFilter ? 'Không tìm thấy đánh giá phù hợp.' : 'Chưa có đánh giá nào.'}</b>
              {hasFilter && (
                <button type="button" className="ov-link" onClick={clearFilters}>
                  Xóa bộ lọc
                </button>
              )}
            </div>
          ) : (
            <ReviewList
              data={data}
              onChange={changePage}
              onPreview={preview}
              onFilterProvider={selectProvider}
            />
          )}
        </div>

        {drawerIndex >= 0 && (
          <ReviewPreviewDrawer
            data={data}
            index={drawerIndex}
            move={preview}
            onClose={() => setDrawerTarget(null)}
            onRequestHide={setHidingReview}
            onUnhide={handleUnhide}
            unhidingId={unhidingId}
            onFilterProvider={selectProvider}
          />
        )}

        {hidingReview && (
          <HideReviewDialog
            key={hidingReview.id}
            review={hidingReview}
            onClose={() => setHidingReview(null)}
            onConfirm={handleConfirmHide}
          />
        )}
      </div>

      {view && (
        <DashboardDrawer
          view={view}
          range={allTime}
          onClose={() => setView(null)}
        />
      )}
    </DashboardLayout>
  )
}

export default AdminReviewsPage
