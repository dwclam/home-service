import { useState, useEffect } from 'react'
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom'
import {
  MapPin,
  ShieldCheck,
  ArrowLeft,
  ArrowRight,
  MessageCircle,
  LogIn,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  getPublicProviderProfile,
  searchCustomerServices,
} from '../../features/catalog/customerCatalogApi'
import { openCustomerConversation } from '../../features/chat/customerChatApi'
import { useAuthStore } from '../../features/auth/authStore'
import { ROLES } from '../../constants/roles'
import { Button } from '../../components/ui/Button'
import { StatusText } from '../../components/ui/StatusText'
import {
  SpotlightCard,
  StaggerItem,
} from '../../components/motion/MotionPrimitives'

const formatVnd = (amount) => {
  return new Intl.NumberFormat('vi-VN').format(amount || 0) + ' đ'
}

function ProviderServiceCardMedia({ service, serviceId }) {
  const imageSrc =
    service.thumbnailUrl ||
    service.image ||
    service.images?.[0]?.imageUrl ||
    ''
  const [failedSrc, setFailedSrc] = useState('')
  const showImage = Boolean(imageSrc) && failedSrc !== imageSrc

  if (!showImage) {
    return null
  }

  return (
    <Link
      to={`/services/${serviceId}`}
      tabIndex={-1}
      aria-hidden="true"
      className="nestify-media-frame block aspect-[16/10] w-full border-b border-[#edf3fc] bg-[#f4f8ff]"
    >
      <img
        src={imageSrc}
        alt=""
        loading="lazy"
        onError={() => setFailedSrc(imageSrc)}
        className="nestify-media-img w-full h-full object-cover"
      />
    </Link>
  )
}

export const ProviderPublicProfilePage = () => {
  const { providerId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { isInitialized, isAuthenticated, account } = useAuthStore()

  const [provider, setProvider] = useState(null)
  const [services, setServices] = useState([])
  const [failedLogoUrl, setFailedLogoUrl] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [authRequired, setAuthRequired] = useState(false)
  const [isOpeningChat, setIsOpeningChat] = useState(false)

  const canFetchProviderProfile =
    isInitialized &&
    isAuthenticated &&
    (!account?.accountType || account.accountType === ROLES.CUSTOMER)

  const needsCustomerLogin =
    isInitialized &&
    (!isAuthenticated ||
      (account?.accountType && account.accountType !== ROLES.CUSTOMER) ||
      authRequired)

  const showLoading = !isInitialized || (!needsCustomerLogin && isLoading)

  useEffect(() => {
    if (!canFetchProviderProfile) return

    let isMounted = true

    Promise.resolve().then(() => {
      if (isMounted) {
        setAuthRequired(false)
        setIsLoading(true)
      }
    })

    Promise.all([
      getPublicProviderProfile(providerId),
      searchCustomerServices({ providerId, size: 20 }),
    ])
      .then(([prov, svcRes]) => {
        if (!isMounted) return
        setAuthRequired(false)
        setProvider(prov)
        const rawItems = Array.isArray(svcRes?.items) ? svcRes.items : []
        const filteredItems = rawItems.filter(
          (item) =>
            item?.providerId == null ||
            Number(item.providerId) === Number(providerId)
        )
        setServices(filteredItems)
      })
      .catch((err) => {
        if (!isMounted) return
        const status = err?.response?.status
        if (status === 401 || status === 403) {
          setAuthRequired(true)
          setProvider(null)
          setServices([])
          return
        }
        console.warn('Lỗi tải hồ sơ nhà cung cấp:', err)
        toast.error('Không thể tải hồ sơ nhà cung cấp.')
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [providerId, canFetchProviderProfile])

  const handleOpenChat = async () => {
    const targetProviderId = provider?.accountId || provider?.id || providerId
    if (!targetProviderId) return
    if (!isAuthenticated) {
      navigate('/login', { state: { from: location } })
      return
    }
    if (account?.accountType !== ROLES.CUSTOMER) {
      toast.error('Chỉ tài khoản Khách hàng mới có thể nhắn tin trực tiếp với nhà cung cấp.')
      return
    }
    setIsOpeningChat(true)
    try {
      const conversation = await openCustomerConversation({
        providerId: targetProviderId,
      })
      navigate(`/customer/messages/${conversation.id}`)
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể mở cuộc trò chuyện lúc này.'
      )
    } finally {
      setIsOpeningChat(false)
    }
  }

  if (showLoading) {
    return (
      <div className="flex-1 flex items-center justify-center py-24 font-sans">
        <p className="text-sm text-neutral-500">Đang tải hồ sơ nhà cung cấp...</p>
      </div>
    )
  }

  if (needsCustomerLogin) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-16 px-4 font-sans text-center">
        <div className="nestify-card nestify-section-enter max-w-md w-full p-8 sm:p-10 space-y-4">
          <div className="nestify-icon-tile mx-auto flex h-12 w-12 items-center justify-center">
            <LogIn className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="text-xl font-bold font-display text-ink">
            Đăng nhập để xem hồ sơ nhà cung cấp
          </h2>
          <p className="text-sm text-neutral-600 leading-relaxed">
            Vui lòng đăng nhập bằng tài khoản Khách hàng để xem hồ sơ đối tác và danh sách dịch vụ đang cung cấp.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
            <Button
              type="button"
              variant="primary"
              size="md"
              className="w-full sm:w-auto"
              onClick={() => navigate('/login', { state: { from: location } })}
            >
              Đăng nhập Khách hàng
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              className="w-full sm:w-auto"
              onClick={() => navigate('/services')}
            >
              Quay lại danh sách
            </Button>
          </div>
        </div>
      </div>
    )
  }

  if (!provider) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-20 px-4 font-sans text-center">
        <div className="nestify-card nestify-section-enter max-w-md w-full p-8 space-y-4">
          <h2 className="text-xl font-bold font-display text-ink">
            Không tìm thấy Nhà cung cấp
          </h2>
          <p className="text-sm text-neutral-600">
            Nhà cung cấp không tồn tại hoặc đã tạm dừng hoạt động trên hệ thống.
          </p>
          <Button
            type="button"
            variant="primary"
            onClick={() => navigate('/services')}
          >
            Khám phá dịch vụ khác
          </Button>
        </div>
      </div>
    )
  }

  const initialLetter = (provider.businessName || 'N').trim().charAt(0).toUpperCase()

  return (
    <div className="flex-1 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-7">
        {/* Navigation Breadcrumb */}
        <div className="nestify-section-enter">
          <Link
            to="/services"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-primary-600 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại danh sách dịch vụ</span>
          </Link>
        </div>

        {/* Provider Profile Header Card */}
        <SpotlightCard
          interactive={false}
          topAccent
          className="is-active nestify-section-enter p-6 sm:p-8 space-y-5"
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 min-w-0 flex-1">
              {/* Avatar / Logo */}
              {(() => {
                const logoSrc = provider.logoUrl || ''
                const showLogo = Boolean(logoSrc) && failedLogoUrl !== logoSrc
                return (
                  <div className="w-20 h-20 rounded-[6px] overflow-hidden bg-primary-600 text-white font-display font-bold text-3xl flex items-center justify-center shrink-0 ring-1 ring-[#dce7f5]">
                    {showLogo ? (
                      <img
                        src={logoSrc}
                        alt={provider.businessName || 'Logo nhà cung cấp'}
                        onError={() => setFailedLogoUrl(logoSrc)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      initialLetter
                    )}
                  </div>
                )
              })()}

              {/* Provider Basic Info */}
              <div className="space-y-1.5 flex-1 min-w-0">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-[-0.02em] text-ink">
                    {provider.businessName}
                  </h1>
                  <StatusText
                    icon={ShieldCheck}
                    label="Đối tác Nestify chính thức"
                    tone="success"
                  />
                </div>

                {provider.address && (
                  <p className="text-sm text-neutral-600 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-primary-500/80 shrink-0" />
                    <span>{provider.address}</span>
                    {provider.city && <span className="text-neutral-400">({provider.city})</span>}
                  </p>
                )}
              </div>
            </div>

            {(!isAuthenticated || account?.accountType === ROLES.CUSTOMER) && (
              <Button
                type="button"
                variant="secondary"
                size="md"
                isLoading={isOpeningChat}
                leftIcon={<MessageCircle className="w-4 h-4" aria-hidden="true" />}
                onClick={handleOpenChat}
                className="shrink-0"
              >
                Nhắn tin
              </Button>
            )}
          </div>

          {/* Bio / Giới thiệu năng lực */}
          {provider.bio && (
            <div className="border-t border-[#edf3fc] pt-4 text-sm text-neutral-700 leading-relaxed whitespace-pre-line">
              <p>{provider.bio}</p>
            </div>
          )}
        </SpotlightCard>

        {/* Danh sách các gói dịch vụ của NCC này */}
        <div className="space-y-5 nestify-section-enter" style={{ animationDelay: '70ms' }}>
          <div className="flex items-center justify-between border-b border-[#e1ebf7] pb-3.5">
            <div>
              <h2 className="text-xl font-display font-bold text-ink tabular-nums">
                Các gói dịch vụ đang cung cấp ({services.length})
              </h2>
            </div>
          </div>

          {services.length === 0 ? (
            <div className="nestify-card p-10 text-center text-sm text-neutral-500">
              Nhà cung cấp hiện chưa có gói dịch vụ nào đang mở bán.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {services.map((service, index) => {
                const sId = service.id || service.serviceId
                return (
                  <StaggerItem key={sId} index={index}>
                    <SpotlightCard
                      as="article"
                      topAccent
                      className="group flex h-full flex-col overflow-hidden"
                    >
                      <ProviderServiceCardMedia service={service} serviceId={sId} />

                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-semibold text-primary-600">
                              {service.categoryName || 'Dịch vụ'}
                            </span>
                          </div>

                          <h3 className="line-clamp-2 min-h-[2.75rem] text-base font-bold leading-snug text-ink">
                            <Link
                              to={`/services/${sId}`}
                              className="hover:text-primary-600 transition-colors"
                            >
                              {service.title}
                            </Link>
                          </h3>
                        </div>

                        <div className="pt-4 border-t border-[#edf3fc] flex items-center justify-between gap-3">
                          <p className="text-base font-bold text-ink whitespace-nowrap shrink-0 tabular-nums">
                            {formatVnd(service.basePriceVnd)}
                          </p>

                          <Link
                            to={`/booking/new?serviceId=${sId}`}
                            className="group/cta nestify-btn-sheen inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] bg-primary-600 px-3.5 text-xs font-semibold text-white shadow-[0_6px_14px_-6px_rgba(17,99,237,0.45)] hover:bg-primary-700 active:scale-[0.985] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25"
                          >
                            <span>Đặt lịch</span>
                            <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover/cta:translate-x-0.5" aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    </SpotlightCard>
                  </StaggerItem>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default ProviderPublicProfilePage
