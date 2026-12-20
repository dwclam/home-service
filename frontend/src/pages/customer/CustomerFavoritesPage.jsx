import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  CheckCircle2,
  Heart,
  Loader2,
  MapPin,
  MessageCircle,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getFavoriteServices,
  getFavoriteProviders,
} from '../../features/favorites/favoriteApi'
import { useFavoriteStore } from '../../features/favorites/favoriteStore'
import { FavoriteButton } from '../../features/favorites/components/FavoriteButton'
import { ServiceCard } from '../../features/catalog/components/ServiceCard'
import { openCustomerConversation } from '../../features/chat/customerChatApi'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { EmptyState } from '../../components/ui/EmptyState'
import {
  SpotlightCard,
  SlidingTabs,
  StaggerItem,
} from '../../components/motion/MotionPrimitives'

const normalizeSearchText = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim()

export const CustomerFavoritesPage = () => {
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState('SERVICES')
  const [searchInput, setSearchInput] = useState('')
  const [services, setServices] = useState([])
  const [providers, setProviders] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [openingChatProviderId, setOpeningChatProviderId] = useState(null)
  const [failedLogos, setFailedLogos] = useState({})

  const syncFavoritesSnapshot = useFavoriteStore((s) => s.syncFavoritesSnapshot)

  useEffect(() => {
    let isMounted = true

    Promise.all([getFavoriteServices(), getFavoriteProviders()])
      .then(([svcList, provList]) => {
        if (!isMounted) return
        setServices(svcList)
        setProviders(provList)
        syncFavoritesSnapshot(
          svcList.map((item) => Number(item.serviceId || item.id)),
          provList.map((item) => Number(item.providerId))
        )
      })
      .catch((error) => {
        if (!isMounted) return
        toast.error(
          error?.response?.data?.message ||
            'Không thể tải danh sách yêu thích lúc này.'
        )
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [syncFavoritesSnapshot])

  const trimmedKeyword = searchInput.trim()
  const normalizedKeyword = normalizeSearchText(trimmedKeyword)

  const filteredServices = useMemo(() => {
    if (!normalizedKeyword) return services
    return services.filter((item) => {
      const fields = [
        item.title,
        item.categoryName,
        item.providerName,
        item.providerCity,
      ]
      return fields.some((field) =>
        normalizeSearchText(field).includes(normalizedKeyword)
      )
    })
  }, [services, normalizedKeyword])

  const filteredProviders = useMemo(() => {
    if (!normalizedKeyword) return providers
    return providers.filter((item) => {
      const fields = [item.businessName, item.city, item.address, item.bio]
      return fields.some((field) =>
        normalizeSearchText(field).includes(normalizedKeyword)
      )
    })
  }, [providers, normalizedKeyword])

  const handleServiceToggled = (serviceId, isNowSaved) => {
    if (!isNowSaved) {
      setServices((prev) =>
        prev.filter((item) => Number(item.serviceId || item.id) !== Number(serviceId))
      )
    }
  }

  const handleProviderToggled = (providerId, isNowSaved) => {
    if (!isNowSaved) {
      setProviders((prev) =>
        prev.filter((item) => Number(item.providerId) !== Number(providerId))
      )
    }
  }

  const handleOpenChat = async (providerId) => {
    if (!providerId || openingChatProviderId) return
    setOpeningChatProviderId(providerId)
    try {
      const conversation = await openCustomerConversation({ providerId })
      navigate(`/customer/messages/${conversation.id}`)
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể mở cuộc trò chuyện với nhà cung cấp lúc này.'
      )
    } finally {
      setOpeningChatProviderId(null)
    }
  }

  const tabItems = [
    {
      key: 'SERVICES',
      label: 'Dịch vụ',
      count: services.length,
    },
    {
      key: 'PROVIDERS',
      label: 'Thợ quen',
      count: providers.length,
    },
  ]

  const activeTotalCount =
    activeTab === 'SERVICES' ? services.length : providers.length
  const activeFilteredCount =
    activeTab === 'SERVICES'
      ? filteredServices.length
      : filteredProviders.length
  const activeUnitLabel = activeTab === 'SERVICES' ? 'dịch vụ' : 'thợ quen'

  return (
    <div className="flex-1 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Page Header */}
        <div className="nestify-section-enter flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-[-0.025em] text-ink">
              Dịch vụ &amp; Thợ quen của tôi
            </h1>
            <p className="mt-1 text-sm text-neutral-600">
              Lưu lại các gói dịch vụ ưng ý và đối tác tin cậy để đặt lịch nhanh chỉ
              trong một chạm.
            </p>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="md"
            rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
            onClick={() => navigate('/services')}
          >
            Khám phá thêm dịch vụ
          </Button>
        </div>

        {/* Bộ lọc phân loại + Ô tìm kiếm giống trang Đơn đặt của tôi */}
        <div className="nestify-card nestify-section-enter p-4 sm:px-5 sm:py-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <SlidingTabs
              items={tabItems}
              value={activeTab}
              onChange={setActiveTab}
              variant="underline"
              ariaLabel="Lọc theo dịch vụ hoặc thợ quen"
              className="border-b-0 flex-1 min-w-0"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2.5 border-t border-[#edf3fc]">
            <div className="flex-1 max-w-md">
              <Input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  activeTab === 'SERVICES'
                    ? 'Tìm tên dịch vụ, danh mục, tên nhà cung cấp...'
                    : 'Tìm tên thợ quen, khu vực, địa chỉ...'
                }
                aria-label="Tìm kiếm trong mục đã lưu"
                leftIcon={
                  <Search
                    className="w-4 h-4 text-primary-500/75"
                    aria-hidden="true"
                  />
                }
                rightIcon={
                  searchInput ? (
                    <button
                      type="button"
                      onClick={() => setSearchInput('')}
                      aria-label="Xóa từ khóa tìm kiếm"
                      className="text-neutral-400 hover:text-ink cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : null
                }
              />
            </div>

            {!isLoading && (
              <p className="text-xs text-neutral-500 tabular-nums shrink-0">
                {trimmedKeyword ? (
                  <>
                    Tìm thấy{' '}
                    <strong className="text-ink">{activeFilteredCount}</strong>{' '}
                    {activeUnitLabel} phù hợp
                  </>
                ) : (
                  <>
                    Tổng cộng{' '}
                    <strong className="text-ink">{activeTotalCount}</strong>{' '}
                    {activeUnitLabel}
                  </>
                )}
              </p>
            )}
          </div>
        </div>

        {/* Content */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-[#e1ebf7] bg-white overflow-hidden animate-pulse"
              >
                <div className="aspect-[3/2] bg-[#edf3fc]" />
                <div className="p-3.5 space-y-2.5">
                  <div className="h-4 w-4/5 rounded bg-[#e1ebf7]" />
                  <div className="h-3 w-2/3 rounded bg-[#edf3fc]" />
                  <div className="h-3 w-1/2 rounded bg-[#edf3fc]" />
                </div>
              </div>
            ))}
          </div>
        ) : activeTab === 'SERVICES' ? (
          services.length === 0 ? (
            <EmptyState
              icon={Heart}
              title="Chưa có dịch vụ yêu thích nào"
              description="Bấm biểu tượng trái tim trên bất kỳ thẻ dịch vụ nào để lưu lại cho những lần sửa chữa, vệ sinh tiếp theo."
              action={
                <Button
                  type="button"
                  variant="primary"
                  leftIcon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => navigate('/services')}
                >
                  Tìm dịch vụ ngay
                </Button>
              }
            />
          ) : filteredServices.length === 0 ? (
            <EmptyState
              icon={Search}
              title="Không tìm thấy dịch vụ phù hợp"
              description={`Không có dịch vụ đã lưu nào khớp với "${trimmedKeyword}".`}
              action={
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setSearchInput('')}
                >
                  Xóa từ khóa tìm kiếm
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredServices.map((service, index) => {
                const sId = service.serviceId || service.id
                return (
                  <StaggerItem key={sId} index={index}>
                    <ServiceCard
                      service={service}
                      available={Boolean(service.available)}
                      actionHref={`/services/${sId}`}
                      onFavoriteToggled={(saved) =>
                        handleServiceToggled(sId, saved)
                      }
                    />
                  </StaggerItem>
                )
              })}
            </div>
          )
        ) : providers.length === 0 ? (
          <EmptyState
            icon={Heart}
            title="Chưa lưu thợ / đối tác quen nào"
            description="Khi hài lòng với một nhà cung cấp, hãy bấm 'Lưu thợ quen' trên hồ sơ của họ để dễ dàng gọi lại cho lần sau."
            action={
              <Button
                type="button"
                variant="primary"
                leftIcon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
                onClick={() => navigate('/services')}
              >
                Khám phá đối tác
              </Button>
            }
          />
        ) : filteredProviders.length === 0 ? (
          <EmptyState
            icon={Search}
            title="Không tìm thấy thợ quen phù hợp"
            description={`Không có thợ quen nào khớp với "${trimmedKeyword}".`}
            action={
              <Button
                type="button"
                variant="secondary"
                onClick={() => setSearchInput('')}
              >
                Xóa từ khóa tìm kiếm
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredProviders.map((provider, index) => {
              const pId = provider.providerId
              const showLogo = Boolean(provider.logoUrl) && !failedLogos[pId]
              const initial = (provider.businessName || 'N')
                .trim()
                .charAt(0)
                .toUpperCase()
              const isChatBusy = openingChatProviderId === pId

              return (
                <StaggerItem key={pId} index={index}>
                  <SpotlightCard
                    as="article"
                    topAccent
                    className="p-5 sm:p-6 flex flex-col justify-between gap-4 h-full"
                  >
                    <div className="space-y-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3.5 min-w-0">
                          <Link
                            to={`/providers/${pId}`}
                            className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-primary-600 text-white font-display text-xl font-bold flex items-center justify-center ring-1 ring-[#dce7f5]"
                          >
                            {showLogo ? (
                              <img
                                src={provider.logoUrl}
                                alt={provider.businessName}
                                onError={() =>
                                  setFailedLogos((prev) => ({
                                    ...prev,
                                    [pId]: true,
                                  }))
                                }
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              initial
                            )}
                          </Link>

                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="text-base font-bold text-ink truncate">
                                <Link
                                  to={`/providers/${pId}`}
                                  className="hover:text-primary-600 transition-colors"
                                >
                                  {provider.businessName}
                                </Link>
                              </h2>
                              {provider.available ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                  <ShieldCheck className="h-3 w-3" />
                                  Đang hoạt động
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-full bg-neutral-100 border border-neutral-200 px-2 py-0.5 text-[11px] font-semibold text-neutral-500">
                                  Tạm ẩn
                                </span>
                              )}
                            </div>

                            {provider.city && (
                              <p className="text-xs text-neutral-500 flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5 shrink-0 text-primary-500/80" />
                                <span className="truncate">
                                  {provider.address
                                    ? `${provider.address} (${provider.city})`
                                    : provider.city}
                                </span>
                              </p>
                            )}
                          </div>
                        </div>

                        <FavoriteButton
                          type="provider"
                          itemId={pId}
                          variant="overlay"
                          className="shrink-0 !border-[#dce7f5] !bg-white !text-rose-500 hover:!bg-rose-50"
                          onToggled={(saved) =>
                            handleProviderToggled(pId, saved)
                          }
                        />
                      </div>

                      {/* Trust Metrics */}
                      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#edf3fc] bg-[#f8fbff] px-3.5 py-2.5 text-xs">
                        <span className="inline-flex items-center gap-1 font-semibold text-ink tabular-nums">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          {provider.averageRating != null
                            ? Number(provider.averageRating).toFixed(1)
                            : 'Mới'}
                          {Number(provider.reviewCount || 0) > 0 && (
                            <span className="font-normal text-neutral-500">
                              ({provider.reviewCount} đánh giá)
                            </span>
                          )}
                        </span>
                        <span className="text-neutral-300">·</span>
                        <span className="inline-flex items-center gap-1 text-neutral-600 tabular-nums">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          {provider.completedBookingCount || 0} đơn hoàn thành
                        </span>
                        <span className="text-neutral-300">·</span>
                        <span className="text-neutral-600 tabular-nums">
                          {provider.activeServiceCount || 0} gói dịch vụ
                        </span>
                      </div>

                      {provider.bio && (
                        <p className="text-xs text-neutral-600 leading-relaxed line-clamp-2">
                          {provider.bio}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#edf3fc] pt-3.5">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isChatBusy}
                        leftIcon={
                          isChatBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <MessageCircle className="h-3.5 w-3.5" />
                          )
                        }
                        onClick={() => handleOpenChat(pId)}
                      >
                        Nhắn tin
                      </Button>

                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={!provider.available}
                        rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                        onClick={() => navigate(`/providers/${pId}`)}
                      >
                        Xem &amp; Đặt dịch vụ
                      </Button>
                    </div>
                  </SpotlightCard>
                </StaggerItem>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

export default CustomerFavoritesPage
