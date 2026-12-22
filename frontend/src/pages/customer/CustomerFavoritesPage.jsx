import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertCircle, ArrowRight, ChevronLeft, ChevronRight, Heart, Search, SearchX, X } from 'lucide-react'
import toast from 'react-hot-toast'

import favoritesCat from '../../assets/favorites-cat.svg'
import { HistoryHeader } from '../../components/customer/HistoryLayout'
import { openCustomerConversation } from '../../features/chat/customerChatApi'
import { SavedProviderCard, SavedServiceCard } from '../../features/favorites/components/FavoriteCards'
import { getFavoriteProviders, getFavoriteServices } from '../../features/favorites/favoriteApi'
import { useFavoriteStore } from '../../features/favorites/favoriteStore'
import '../../features/favorites/favorites.css'

const PAGE_SIZE = 4
const tabs = {
  service: { label: 'Dịch vụ', placeholder: 'Tìm dịch vụ, đối tác, khu vực' },
  provider: { label: 'Thợ quen', placeholder: 'Tìm tên thợ, khu vực, chuyên môn' },
}

const serviceId = item => Number(item.serviceId || item.id)
const providerId = item => Number(item.providerId)

const normalizeSearchText = value =>
  String(value || '')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim()

function matches(item, type, keyword) {
  const fields = type === 'service'
    ? [item.title, item.categoryName, item.providerName, item.providerCity]
    : [item.businessName, item.city, item.address, item.bio]
  return fields.some(field => normalizeSearchText(field).includes(keyword))
}

function useRemovalUndo(removal, setFavorites) {
  useEffect(() => {
    if (!removal) return
    const { item, type, index } = removal

    async function restore() {
      toast.remove(toastId)
      const store = useFavoriteStore.getState()
      const isService = type === 'service'
      const id = isService ? serviceId(item) : providerId(item)
      const ids = isService ? store.serviceIds : store.providerIds
      const toggle = isService ? store.toggleServiceFavorite : store.toggleProviderFavorite
      try {
        // Never toggle an item off if it has already been saved again.
        if (!ids.includes(id)) await toggle(id)
        store.markFavoritesSeen()
        setFavorites(prev => {
          const restored = [...prev[type]]
          restored.splice(index, 0, item)
          return { ...prev, [type]: restored }
        })
      } catch (error) {
        toast.error(error?.response?.data?.message || 'Không thể lưu lại mục này.')
      }
    }

    const toastId = toast(
      <div className="flex items-center gap-3">
        <span className="line-clamp-2 [overflow-wrap:anywhere]">Đã bỏ lưu {item.title || item.businessName}</span>
        <button type="button" className="shrink-0 font-semibold text-blue-200" onClick={restore}>Hoàn tác</button>
        <button type="button" aria-label="Đóng thông báo" onClick={() => toast.dismiss(toastId)}><X size={16} /></button>
      </div>,
      { position: 'bottom-center', duration: 8000, style: { background: '#112949', color: 'white' } }
    )
    return () => toast.remove(toastId)
  }, [removal, setFavorites])
}

function FavoritesEmpty({ type, filtered, onClear }) {
  const isService = type === 'service'
  return (
    <div className="ph-empty" role="status">
      {filtered ? <SearchX /> : <Heart />}
      <h2 className="font-semibold">
        {filtered
          ? 'Không tìm thấy ' + tabs[type].label.toLowerCase() + ' phù hợp'
          : isService ? 'Bạn chưa lưu dịch vụ nào' : 'Bạn chưa lưu thợ nào'}
      </h2>
      {filtered ? (
        <button type="button" className="ph-link" onClick={onClear}>Xóa từ khóa tìm kiếm</button>
      ) : (
        <p className="ph-meta">
          Nhấn vào trái tim trên {isService ? 'thẻ dịch vụ' : 'hồ sơ đối tác'} để dễ dàng tìm lại.
        </p>
      )}
    </div>
  )
}

export const CustomerFavoritesPage = () => {
  const navigate = useNavigate()
  const [type, setType] = useState('service')
  const [searchInput, setSearchInput] = useState('')
  const [page, setPage] = useState(0)
  const [favorites, setFavorites] = useState(null)
  const [removal, setRemoval] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [openingChatProviderId, setOpeningChatProviderId] = useState(null)
  const syncFavoritesSnapshot = useFavoriteStore(s => s.syncFavoritesSnapshot)

  useRemovalUndo(removal, setFavorites)

  useEffect(() => {
    let isMounted = true
    Promise.all([getFavoriteServices(), getFavoriteProviders()])
      .then(([services, providers]) => {
        if (!isMounted) return
        setFavorites({ service: services, provider: providers })
        syncFavoritesSnapshot(services.map(serviceId), providers.map(providerId))
      })
      .catch(error => {
        if (!isMounted) return
        setLoadError(error?.response?.data?.message || 'Không thể tải danh sách yêu thích lúc này.')
      })

    return () => {
      isMounted = false
    }
  }, [syncFavoritesSnapshot])

  const keyword = normalizeSearchText(searchInput)
  const items = favorites?.[type] || []
  const filtered = keyword ? items.filter(item => matches(item, type, keyword)) : items
  const total = filtered.length
  const currentPage = Math.min(page, Math.max(0, Math.ceil(total / PAGE_SIZE) - 1))
  const start = currentPage * PAGE_SIZE
  const visible = filtered.slice(start, start + PAGE_SIZE)
  const unit = tabs[type].label.toLowerCase()

  function search(value) {
    setSearchInput(value)
    setPage(0)
  }

  function handleRemoved(item) {
    setRemoval({ item, type, index: items.indexOf(item) })
    setFavorites(prev => ({ ...prev, [type]: prev[type].filter(entry => entry !== item) }))
  }

  async function handleOpenChat(providerId) {
    if (!providerId || openingChatProviderId) return
    setOpeningChatProviderId(providerId)
    try {
      const conversation = await openCustomerConversation({ providerId })
      navigate(`/customer/messages/${conversation.id}`)
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Không thể mở cuộc trò chuyện với nhà cung cấp lúc này.')
    } finally {
      setOpeningChatProviderId(null)
    }
  }

  function renderResults() {
    if (loadError) return <div className="ph-empty" role="alert"><AlertCircle />{loadError}</div>
    if (!favorites) {
      return (
        <div className="favorite-grid" role="status" aria-label="Đang tải danh sách đã lưu">
          {Array.from({ length: PAGE_SIZE }, (_, index) => (
            <div key={index} className="favorite-card min-h-32 animate-pulse justify-center gap-3" aria-hidden="true">
              <div className="h-4 w-2/3 rounded bg-neutral-100" />
              <div className="h-3 w-1/2 rounded bg-neutral-100" />
            </div>
          ))}
        </div>
      )
    }
    if (!total) {
      return <FavoritesEmpty type={type} filtered={Boolean(items.length)} onClear={() => search('')} />
    }
    return (
      <div className="favorite-grid">
        {visible.map(item => type === 'service' ? (
          <SavedServiceCard key={serviceId(item)} service={item} onRemove={() => handleRemoved(item)} />
        ) : (
          <SavedProviderCard
            key={item.providerId}
            provider={item}
            onRemove={() => handleRemoved(item)}
            openingChat={openingChatProviderId === item.providerId}
            onChat={() => handleOpenChat(item.providerId)}
          />
        ))}
      </div>
    )
  }

  return (
    <div className="ph-history favorites-page nestify-section-enter">
      <HistoryHeader title="Đã lưu & Thợ quen" artwork={favoritesCat} />
      <section className="ph-sheet" aria-label="Mục đã lưu">
        <div className="ph-tools">
          <div className="favorite-tabs" role="group" aria-label="Loại đã lưu">
            {Object.entries(tabs).map(([key, tab]) => (
              <button
                type="button"
                key={key}
                aria-pressed={type === key}
                onClick={() => {
                  setType(key)
                  setPage(0)
                }}
              >
                {tab.label} <span>{favorites?.[key].length ?? '–'}</span>
              </button>
            ))}
          </div>
          <div className="ph-search">
            <Search size={17} className="shrink-0" aria-hidden="true" />
            <input
              type="text"
              aria-label="Tìm kiếm trong mục đã lưu"
              placeholder={tabs[type].placeholder}
              value={searchInput}
              onChange={event => search(event.target.value)}
              onKeyDown={event => { if (event.key === 'Escape') search('') }}
            />
            {searchInput && (
              <button type="button" aria-label="Xóa từ khóa" onClick={() => search('')}><X size={16} /></button>
            )}
          </div>
        </div>

        {renderResults()}

        <footer className="ph-foot">
          <Link to="/services" className="ph-link inline-flex items-center gap-1.5">
            Khám phá thêm dịch vụ <ArrowRight size={16} aria-hidden="true" />
          </Link>
          {total > 0 && (
            <div className="flex items-center gap-2">
              <span aria-live="polite" className="tabular-nums">
                {total > PAGE_SIZE && `${start + 1}–${start + visible.length} trong `}{total} {unit}
              </span>
              {total > PAGE_SIZE && (
                <>
                  <button className="ph-icon-btn ph-page-btn" aria-label="Trang trước" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>
                    <ChevronLeft size={16} />
                  </button>
                  <button className="ph-icon-btn ph-page-btn" aria-label="Trang sau" disabled={start + PAGE_SIZE >= total} onClick={() => setPage(currentPage + 1)}>
                    <ChevronRight size={16} />
                  </button>
                </>
              )}
            </div>
          )}
        </footer>
      </section>
    </div>
  )
}

export default CustomerFavoritesPage
