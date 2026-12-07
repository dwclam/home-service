import { useState, useEffect } from 'react'
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom'
import {
  MapPin,
  ShieldCheck,
  Clock,
  ArrowLeft,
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

const formatVnd = (amount) => {
  return new Intl.NumberFormat('vi-VN').format(amount || 0) + ' đ'
}

export const ProviderPublicProfilePage = () => {
  const { providerId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { isInitialized, isAuthenticated, account } = useAuthStore()

  const [provider, setProvider] = useState(null)
  const [services, setServices] = useState([])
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
        setServices(svcRes?.items || [])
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
      <div className="min-h-screen flex items-center justify-center bg-neutral-50 font-sans">
        <p className="text-sm text-neutral-500">Đang tải hồ sơ nhà cung cấp...</p>
      </div>
    )
  }

  if (needsCustomerLogin) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 px-4 font-sans text-center">
        <div className="max-w-md w-full bg-white p-8 rounded-md border border-neutral-200 shadow-xs space-y-4">
          <LogIn className="w-8 h-8 text-primary-500 mx-auto" aria-hidden="true" />
          <h2 className="text-xl font-bold font-display text-ink">
            Đăng nhập để xem hồ sơ nhà cung cấp
          </h2>
          <p className="text-sm text-neutral-500 leading-relaxed">
            Vui lòng đăng nhập bằng tài khoản Khách hàng để xem hồ sơ đối tác và danh sách dịch vụ đang cung cấp.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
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
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 px-4 font-sans text-center space-y-4">
        <h2 className="text-xl font-bold font-display text-ink">
          Không tìm thấy Nhà cung cấp
        </h2>
        <p className="text-sm text-neutral-500 max-w-sm">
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
    )
  }

  const initialLetter = (provider.businessName || 'N').trim().charAt(0).toUpperCase()

  return (
    <div className="min-h-screen bg-neutral-50 py-8 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Navigation Breadcrumb */}
        <div>
          <Link
            to="/services"
            className="inline-flex items-center gap-1.5 text-xs text-neutral-500 hover:text-primary-600 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại danh sách dịch vụ</span>
          </Link>
        </div>

        {/* Provider Profile Header Card */}
        <div className="bg-white p-6 sm:p-8 rounded-md border border-neutral-200 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 min-w-0 flex-1">
              {/* Avatar / Logo */}
              <div className="w-20 h-20 rounded-full bg-primary-500 text-white font-display font-bold text-3xl flex items-center justify-center shrink-0">
                {initialLetter}
              </div>

              {/* Provider Basic Info */}
              <div className="space-y-1.5 flex-1 min-w-0">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink">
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
                    <MapPin className="w-4 h-4 text-neutral-400 shrink-0" />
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
            <div className="border-t border-neutral-100 pt-4 text-sm text-neutral-700 leading-relaxed whitespace-pre-line">
              <p>{provider.bio}</p>
            </div>
          )}
        </div>

        {/* Danh sách các gói dịch vụ của NCC này */}
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
            <div>
              <h2 className="text-xl font-display font-bold text-ink">
                Các gói dịch vụ đang cung cấp ({services.length})
              </h2>
            </div>
          </div>

          {services.length === 0 ? (
            <div className="bg-white p-8 rounded-md border border-neutral-200 text-center text-sm text-neutral-500">
              Nhà cung cấp hiện chưa có gói dịch vụ nào đang mở bán.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {services.map((service) => {
                const sId = service.id || service.serviceId
                return (
                  <article
                    key={sId}
                    className="bg-white rounded-md border border-neutral-200 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between overflow-hidden"
                  >
                    <div className="relative h-44 overflow-hidden bg-neutral-100">
                      <img
                        src={service.image || service.images?.[0]?.imageUrl || 'https://images.unsplash.com/photo-1581092918056-0c4c3acd3789?w=600&q=80'}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-3 left-3 px-2 py-0.5 rounded-full bg-white/95 text-[11px] font-semibold text-primary-700 shadow-xs">
                        {service.categoryName}
                      </span>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                      <div className="space-y-1">
                        <Link
                          to={`/services/${sId}`}
                          className="font-semibold text-ink text-sm hover:text-primary-600 transition-colors line-clamp-2"
                        >
                          {service.title}
                        </Link>
                        <p className="text-xs text-neutral-400 flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          <span>~{service.durationMinutes} phút</span>
                        </p>
                      </div>

                      <div className="pt-3 border-t border-neutral-100 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-[11px] text-neutral-400 font-medium">Đơn giá</p>
                          <p className="text-base font-bold text-primary-600 font-display tabular-nums">
                            {formatVnd(service.basePriceVnd)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <Link
                            to={`/services/${sId}`}
                            className="inline-flex h-9 items-center justify-center rounded-md border border-neutral-200 bg-white px-3 text-xs font-medium text-ink shadow-xs hover:bg-neutral-50 active:bg-neutral-100 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-neutral-200"
                          >
                            Chi tiết
                          </Link>
                          <Link
                            to={`/booking/new?serviceId=${sId}`}
                            className="inline-flex h-9 items-center justify-center rounded-md bg-primary-500 px-3 text-xs font-medium text-white shadow-sm hover:bg-primary-600 active:bg-primary-700 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25"
                          >
                            Đặt lịch
                          </Link>
                        </div>
                      </div>
                    </div>
                  </article>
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
