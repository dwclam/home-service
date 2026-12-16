import { useState, useEffect, useMemo, useCallback } from 'react'
import { useSearchParams, Link, useNavigate, useLocation } from 'react-router-dom'
import {
  Search,
  X,
  MapPin,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  LogIn,
  ArrowRight,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  searchCustomerServices,
  getPublicCategoryTree,
} from '../../features/catalog/customerCatalogApi'
import { useAuthStore } from '../../features/auth/authStore'
import { ROLES } from '../../constants/roles'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import {
  SpotlightCard,
  StaggerItem,
} from '../../components/motion/MotionPrimitives'

const CITIES = [
  { value: '', label: 'Tất cả khu vực' },
  { value: 'Hà Nội', label: 'Hà Nội' },
  { value: 'TP. Hồ Chí Minh', label: 'TP. Hồ Chí Minh' },
  { value: 'Đà Nẵng', label: 'Đà Nẵng' },
]

const SORT_OPTIONS = [
  { value: 'NEWEST', label: 'Mới nhất' },
  { value: 'PRICE_ASC', label: 'Giá thấp đến cao' },
  { value: 'PRICE_DESC', label: 'Giá cao đến thấp' },
]

const PRICE_SLIDER_MIN = 0
const PRICE_SLIDER_MAX = 2000000
const PRICE_SLIDER_STEP = 50000

const clampPrice = (raw, fallback) => {
  if (raw === '' || raw === null || raw === undefined) return fallback
  const num = Number(raw)
  if (!Number.isFinite(num)) return fallback
  return Math.min(PRICE_SLIDER_MAX, Math.max(PRICE_SLIDER_MIN, num))
}

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

function ServiceCardMedia({ service, serviceId }) {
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
        className="nestify-media-img h-full w-full object-cover"
      />
    </Link>
  )
}

export const ServiceSearchPage = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { isInitialized, isAuthenticated, account } = useAuthStore()

  // Đọc params từ URL
  const keywordParam = searchParams.get('keyword') || ''
  const categoryIdParam = searchParams.get('categoryId') || ''
  const cityParam = searchParams.get('city') || ''
  const minPriceParam = searchParams.get('minPrice') || ''
  const maxPriceParam = searchParams.get('maxPrice') || ''
  const sortParam = searchParams.get('sort') || 'NEWEST'
  const pageParam = Number(searchParams.get('page')) || 0

  // Local state cho ô tìm kiếm (đồng bộ khi URL thay đổi từ ngoài)
  const [keywordInput, setKeywordInput] = useState(keywordParam)
  const [prevKeywordParam, setPrevKeywordParam] = useState(keywordParam)

  if (keywordParam !== prevKeywordParam) {
    setPrevKeywordParam(keywordParam)
    setKeywordInput(keywordParam)
  }

  // Local state cho thanh kéo khoảng giá (đồng bộ khi URL thay đổi từ ngoài)
  const urlMinVal = clampPrice(minPriceParam, PRICE_SLIDER_MIN)
  const urlMaxVal = Math.max(
    urlMinVal,
    clampPrice(maxPriceParam, PRICE_SLIDER_MAX)
  )
  const priceSyncKey = `${minPriceParam}|${maxPriceParam}`
  const [prevPriceSyncKey, setPrevPriceSyncKey] = useState(priceSyncKey)
  const [priceRange, setPriceRange] = useState([urlMinVal, urlMaxVal])

  if (priceSyncKey !== prevPriceSyncKey) {
    setPrevPriceSyncKey(priceSyncKey)
    setPriceRange([urlMinVal, urlMaxVal])
  }

  const [categories, setCategories] = useState([])
  const [servicesData, setServicesData] = useState({
    items: [],
    page: 0,
    size: 9,
    totalElements: 0,
    totalPages: 1,
  })
  const [loadedQueryKey, setLoadedQueryKey] = useState('')
  const [authRequired, setAuthRequired] = useState(false)

  const canQueryCustomerCatalog =
    isInitialized &&
    isAuthenticated &&
    (!account?.accountType || account.accountType === ROLES.CUSTOMER)

  const needsCustomerLogin =
    isInitialized &&
    (!isAuthenticated ||
      (account?.accountType && account.accountType !== ROLES.CUSTOMER) ||
      authRequired)

  const currentQueryKey = `${keywordParam}|${categoryIdParam}|${cityParam}|${minPriceParam}|${maxPriceParam}|${sortParam}|${pageParam}`
  const isLoading = canQueryCustomerCatalog && loadedQueryKey !== currentQueryKey
  const showLoading = !isInitialized || (!needsCustomerLogin && isLoading)

  // Tải cây danh mục (chỉ gọi khi bootstrap xong và đúng phiên Khách hàng để tránh 401 kích hoạt refresh trùng)
  useEffect(() => {
    if (!canQueryCustomerCatalog) return undefined
    let isMounted = true
    getPublicCategoryTree()
      .then((data) => {
        if (isMounted) setCategories(data || [])
      })
      .catch((err) => {
        console.warn('Lỗi lấy cây danh mục:', err)
      })
    return () => {
      isMounted = false
    }
  }, [canQueryCustomerCatalog])

  // Cập nhật URL Search Params
  const updateParams = useCallback(
    (newParams) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev)
        Object.entries(newParams).forEach(([k, v]) => {
          if (v === '' || v === undefined || v === null) {
            next.delete(k)
          } else {
            next.set(k, String(v))
          }
        })
        return next
      })
    },
    [setSearchParams]
  )

  // Commit giá trị thanh kéo lên URL (tránh bắn API liên tục khi đang kéo)
  const commitPriceRange = useCallback(
    (nextMin, nextMax) => {
      const normalizedMin = nextMin > PRICE_SLIDER_MIN ? String(nextMin) : ''
      const normalizedMax = nextMax < PRICE_SLIDER_MAX ? String(nextMax) : ''
      if (normalizedMin !== minPriceParam || normalizedMax !== maxPriceParam) {
        updateParams({
          minPrice: normalizedMin,
          maxPrice: normalizedMax,
          page: 0,
        })
      }
    },
    [minPriceParam, maxPriceParam, updateParams]
  )

  // Tải danh sách dịch vụ (chỉ gọi khi bootstrap xong và đúng phiên Khách hàng)
  useEffect(() => {
    if (!canQueryCustomerCatalog) return undefined

    let isMounted = true

    const params = {
      keyword: keywordParam,
      categoryId: categoryIdParam,
      city: cityParam,
      minPrice: minPriceParam,
      maxPrice: maxPriceParam,
      sort: sortParam,
      page: pageParam,
      size: 9,
    }

    searchCustomerServices(params)
      .then((res) => {
        if (!isMounted) return
        setAuthRequired(false)
        setServicesData(res)
        setLoadedQueryKey(currentQueryKey)
      })
      .catch((err) => {
        if (!isMounted) return
        const status = err?.response?.status
        if (status === 401 || status === 403) {
          setAuthRequired(true)
          setServicesData({
            items: [],
            page: 0,
            size: 9,
            totalElements: 0,
            totalPages: 1,
          })
          setLoadedQueryKey(currentQueryKey)
          return
        }
        toast.error(
          err?.response?.data?.message || 'Không thể tải danh sách dịch vụ.'
        )
        setLoadedQueryKey(currentQueryKey)
      })

    return () => {
      isMounted = false
    }
  }, [
    canQueryCustomerCatalog,
    keywordParam,
    categoryIdParam,
    cityParam,
    minPriceParam,
    maxPriceParam,
    sortParam,
    pageParam,
    currentQueryKey,
  ])

  const handleSearchSubmit = (e) => {
    e.preventDefault()
    updateParams({ keyword: keywordInput.trim(), page: 0 })
  }

  const handleClearKeyword = () => {
    setKeywordInput('')
    updateParams({ keyword: '', page: 0 })
  }

  const handleResetFilters = () => {
    setKeywordInput('')
    setPriceRange([PRICE_SLIDER_MIN, PRICE_SLIDER_MAX])
    setSearchParams({})
  }

  // Cây danh mục phẳng cho Select gọn (gồm cả danh mục cha & con)
  const { categoryOptions, categoryNameById } = useMemo(() => {
    const options = []
    const nameMap = new Map()

    const traverse = (cats, depth = 0) => {
      cats.forEach((c) => {
        const prefix = depth > 0 ? `${'— '.repeat(depth)}` : ''
        options.push({
          id: String(c.id),
          label: `${prefix}${c.name}`,
        })
        nameMap.set(String(c.id), c.name)
        if (Array.isArray(c.children) && c.children.length > 0) {
          traverse(c.children, depth + 1)
        }
      })
    }

    traverse(categories)
    return {
      categoryOptions: options,
      categoryNameById: nameMap,
    }
  }, [categories])

  const hasPriceFilter = Boolean(minPriceParam || maxPriceParam)
  const isFiltering = Boolean(
    keywordParam ||
      categoryIdParam ||
      cityParam ||
      minPriceParam ||
      maxPriceParam
  )

  const activeCategoryLabel =
    categoryNameById.get(String(categoryIdParam)) || categoryIdParam

  const [sliderMin, sliderMax] = priceRange
  const minPercent =
    ((sliderMin - PRICE_SLIDER_MIN) / (PRICE_SLIDER_MAX - PRICE_SLIDER_MIN)) *
    100
  const maxPercent =
    ((sliderMax - PRICE_SLIDER_MIN) / (PRICE_SLIDER_MAX - PRICE_SLIDER_MIN)) *
    100

  return (
    <div
      className={`flex-1 px-4 sm:px-6 lg:px-8 font-sans ${
        needsCustomerLogin ? 'py-14' : 'py-10'
      }`}
    >
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Page Header */}
        <div className="nestify-section-enter flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-ink sm:text-3xl">
              Danh sách dịch vụ
            </h1>
            <p className="mt-1 text-sm text-neutral-600">
              Tìm gói dịch vụ theo nhu cầu, khu vực và khoảng giá minh bạch.
            </p>
          </div>
          {!needsCustomerLogin && !showLoading && (
            <p className="text-xs text-neutral-500 tabular-nums">
              Tìm thấy{' '}
              <strong className="font-semibold text-ink">
                {servicesData.totalElements}
              </strong>{' '}
              dịch vụ · Trang {servicesData.page + 1} /{' '}
              {servicesData.totalPages || 1}
            </p>
          )}
        </div>

        {/* Thanh tìm kiếm & lọc gọn trực tiếp (không nút Bộ lọc, không chip thừa) */}
        {!needsCustomerLogin && (
          <div className="nestify-card nestify-section-enter space-y-4 p-5 sm:p-6">
            {/* Hàng 1: Ô tìm kiếm + Danh mục + Khu vực + Sắp xếp */}
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
              <form onSubmit={handleSearchSubmit} className="flex flex-1 gap-2">
                <div className="relative flex-1">
                  <Input
                    value={keywordInput}
                    onChange={(e) => setKeywordInput(e.target.value)}
                    placeholder="Tìm tên dịch vụ, nhu cầu hoặc nhà cung cấp..."
                    leftIcon={<Search className="h-4 w-4 text-primary-500/75" />}
                    rightIcon={
                      keywordInput ? (
                        <button
                          type="button"
                          onClick={handleClearKeyword}
                          className="cursor-pointer text-neutral-400 hover:text-ink"
                          title="Xóa từ khóa"
                          aria-label="Xóa từ khóa tìm kiếm"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      ) : null
                    }
                  />
                </div>
                <Button type="submit" variant="primary" size="md">
                  Tìm kiếm
                </Button>
              </form>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:items-center lg:shrink-0">
                <div className="lg:w-48">
                  <Select
                    aria-label="Danh mục dịch vụ"
                    value={categoryIdParam}
                    onChange={(e) =>
                      updateParams({ categoryId: e.target.value, page: 0 })
                    }
                  >
                    <option value="">Tất cả danh mục</option>
                    {categoryOptions.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="lg:w-44">
                  <Select
                    aria-label="Khu vực phục vụ"
                    value={cityParam}
                    onChange={(e) =>
                      updateParams({ city: e.target.value, page: 0 })
                    }
                  >
                    {CITIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="lg:w-48">
                  <Select
                    aria-label="Sắp xếp dịch vụ"
                    value={sortParam}
                    onChange={(e) =>
                      updateParams({ sort: e.target.value, page: 0 })
                    }
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </div>

            {/* Hàng 2: Thanh kéo khoảng giá gọn gàng */}
            <div className="flex flex-col gap-2.5 border-t border-[#edf3fc] pt-4 sm:flex-row sm:items-center sm:gap-5">
              <div className="flex items-center justify-between gap-3 sm:shrink-0">
                <span className="text-xs font-semibold text-neutral-600">
                  Khoảng giá
                </span>
                <span className="text-xs font-semibold text-primary-700 tabular-nums whitespace-nowrap">
                  {formatVnd(sliderMin)} –{' '}
                  {sliderMax >= PRICE_SLIDER_MAX
                    ? `${formatVnd(PRICE_SLIDER_MAX)}+`
                    : formatVnd(sliderMax)}
                </span>
              </div>

              <div className="relative flex h-6 flex-1 items-center">
                <div className="h-1.5 w-full rounded-[2px] bg-[#e6effc]" />
                <div
                  className="pointer-events-none absolute h-1.5 rounded-[2px] bg-primary-600 transition-[left,width] duration-75"
                  style={{
                    left: `${minPercent}%`,
                    width: `${Math.max(0, maxPercent - minPercent)}%`,
                  }}
                />
                <input
                  type="range"
                  aria-label="Mức giá tối thiểu"
                  min={PRICE_SLIDER_MIN}
                  max={PRICE_SLIDER_MAX}
                  step={PRICE_SLIDER_STEP}
                  value={sliderMin}
                  onChange={(e) => {
                    const nextMin = Math.min(Number(e.target.value), sliderMax)
                    setPriceRange([nextMin, sliderMax])
                  }}
                  onMouseUp={() => commitPriceRange(sliderMin, sliderMax)}
                  onTouchEnd={() => commitPriceRange(sliderMin, sliderMax)}
                  onKeyUp={() => commitPriceRange(sliderMin, sliderMax)}
                  className="price-range-input absolute inset-0 h-6 w-full"
                />
                <input
                  type="range"
                  aria-label="Mức giá tối đa"
                  min={PRICE_SLIDER_MIN}
                  max={PRICE_SLIDER_MAX}
                  step={PRICE_SLIDER_STEP}
                  value={sliderMax}
                  onChange={(e) => {
                    const nextMax = Math.max(Number(e.target.value), sliderMin)
                    setPriceRange([sliderMin, nextMax])
                  }}
                  onMouseUp={() => commitPriceRange(sliderMin, sliderMax)}
                  onTouchEnd={() => commitPriceRange(sliderMin, sliderMax)}
                  onKeyUp={() => commitPriceRange(sliderMin, sliderMax)}
                  className="price-range-input absolute inset-0 h-6 w-full"
                />
              </div>
            </div>

            {/* Thanh bộ lọc đang áp dụng */}
            {isFiltering && (
              <div className="flex flex-wrap items-center gap-2 border-t border-[#edf3fc] pt-3.5 text-xs">
                <span className="font-medium text-neutral-500">Đang lọc:</span>

                {keywordParam && (
                  <span className="nestify-chip-enter inline-flex items-center gap-1.5 rounded-[5px] border border-[#dce7f5] bg-[#f8fbff] px-2.5 py-1 font-medium text-ink">
                    Từ khóa: &quot;{keywordParam}&quot;
                    <button
                      type="button"
                      onClick={() => updateParams({ keyword: '', page: 0 })}
                      className="cursor-pointer text-neutral-400 hover:text-ink transition-colors"
                      aria-label="Xóa bộ lọc từ khóa"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}

                {categoryIdParam && (
                  <span className="nestify-chip-enter inline-flex items-center gap-1.5 rounded-[5px] border border-[#dce7f5] bg-[#f8fbff] px-2.5 py-1 font-medium text-ink">
                    Danh mục: {activeCategoryLabel}
                    <button
                      type="button"
                      onClick={() => updateParams({ categoryId: '', page: 0 })}
                      className="cursor-pointer text-neutral-400 hover:text-ink transition-colors"
                      aria-label="Xóa bộ lọc danh mục"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}

                {cityParam && (
                  <span className="nestify-chip-enter inline-flex items-center gap-1.5 rounded-[5px] border border-[#dce7f5] bg-[#f8fbff] px-2.5 py-1 font-medium text-ink">
                    Khu vực: {cityParam}
                    <button
                      type="button"
                      onClick={() => updateParams({ city: '', page: 0 })}
                      className="cursor-pointer text-neutral-400 hover:text-ink transition-colors"
                      aria-label="Xóa bộ lọc khu vực"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}

                {hasPriceFilter && (
                  <span className="nestify-chip-enter inline-flex items-center gap-1.5 rounded-[5px] border border-[#dce7f5] bg-[#f8fbff] px-2.5 py-1 font-medium text-ink tabular-nums">
                    Giá: {minPriceParam ? formatVnd(minPriceParam) : '0 đ'} –{' '}
                    {maxPriceParam ? formatVnd(maxPriceParam) : 'Không giới hạn'}
                    <button
                      type="button"
                      onClick={() =>
                        updateParams({ minPrice: '', maxPrice: '', page: 0 })
                      }
                      className="cursor-pointer text-neutral-400 hover:text-ink transition-colors"
                      aria-label="Xóa bộ lọc khoảng giá"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}

                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="ml-1 inline-flex cursor-pointer items-center gap-1 font-semibold text-primary-700 underline underline-offset-2 transition-colors hover:text-primary-900"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Đặt lại tất cả</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Grid Dịch vụ / Skeletons / Login Prompt / Empty */}
        {showLoading ? (
          <div
            aria-busy="true"
            aria-label="Đang tải danh sách dịch vụ"
            className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="nestify-card overflow-hidden p-5 space-y-3 animate-pulse"
              >
                <div className="h-3.5 w-1/3 rounded-[4px] bg-[#eef4fd]" />
                <div className="h-5 w-4/5 rounded-[4px] bg-[#eef4fd]" />
                <div className="h-3.5 w-1/2 rounded-[4px] bg-[#eef4fd]" />
                <div className="flex items-center justify-between border-t border-[#edf3fc] pt-4">
                  <div className="h-5 w-24 rounded-[4px] bg-[#eef4fd]" />
                  <div className="h-9 w-24 rounded-[6px] bg-[#eef4fd]" />
                </div>
              </div>
            ))}
          </div>
        ) : needsCustomerLogin ? (
          <div className="nestify-card nestify-section-enter mx-auto max-w-lg space-y-4 p-8 sm:p-10 text-center">
            <div className="nestify-icon-tile mx-auto flex h-12 w-12 items-center justify-center">
              <LogIn className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="font-display text-xl font-bold text-ink">
              Đăng nhập để xem danh sách dịch vụ
            </h2>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-neutral-600">
              Vui lòng đăng nhập bằng tài khoản Khách hàng để tìm kiếm và đặt các gói dịch vụ trên hệ thống.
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
              <Link
                to="/register"
                className="inline-flex h-10 w-full sm:w-auto items-center justify-center rounded-[6px] border border-[#dce7f5] bg-white px-5 text-sm font-semibold text-ink transition-colors hover:bg-[#f4f8ff]"
              >
                Đăng ký tài khoản
              </Link>
            </div>
          </div>
        ) : servicesData.items.length === 0 ? (
          <div className="nestify-card nestify-section-enter space-y-4 p-12 text-center">
            <div className="nestify-icon-tile mx-auto flex h-12 w-12 items-center justify-center">
              <Search className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="font-display text-lg font-bold text-ink">
              Không tìm thấy dịch vụ phù hợp
            </h2>
            <p className="mx-auto max-w-md text-sm text-neutral-600">
              Chưa có gói dịch vụ nào khớp với tiêu chí hiện tại. Thử đổi từ khóa ngắn hơn hoặc đặt lại bộ lọc để xem toàn bộ dịch vụ.
            </p>
            {isFiltering && (
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={handleResetFilters}
              >
                Xóa toàn bộ bộ lọc
              </Button>
            )}
          </div>
        ) : (
          <div
            key={currentQueryKey}
            className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
          >
            {servicesData.items.map((service, index) => {
              const serviceId = service.id || service.serviceId
              return (
                <StaggerItem key={serviceId} index={index}>
                  <SpotlightCard
                    as="article"
                    topAccent
                    className="group flex h-full flex-col overflow-hidden"
                  >
                    {/* Ảnh sạch aspect-[16/10] nếu có ảnh thật */}
                    <ServiceCardMedia service={service} serviceId={serviceId} />

                    {/* Thông tin cô đọng dễ quét */}
                    <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-semibold text-primary-600">
                            {service.categoryName || 'Dịch vụ'}
                          </span>
                        </div>

                        <h2 className="line-clamp-2 min-h-[2.75rem] text-base font-bold leading-snug text-ink">
                          <Link
                            to={`/services/${serviceId}`}
                            className="transition-colors hover:text-primary-600"
                          >
                            {service.title}
                          </Link>
                        </h2>

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-500">
                          <Link
                            to={`/providers/${service.providerId}`}
                            className="truncate font-medium text-neutral-700 transition-colors hover:text-primary-600"
                          >
                            {service.providerName}
                          </Link>
                          <span className="inline-flex items-center gap-1">
                            <MapPin
                              className="h-3.5 w-3.5 text-primary-500/75"
                              aria-hidden="true"
                            />
                            {service.providerCity || 'Toàn quốc'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 border-t border-[#edf3fc] pt-4">
                        <p className="text-base font-bold text-ink whitespace-nowrap shrink-0 tabular-nums">
                          {formatVnd(service.basePriceVnd)}
                        </p>

                        <Link
                          to={`/booking/new?serviceId=${serviceId}`}
                          className="group/cta nestify-btn-sheen inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] bg-primary-600 px-3.5 text-xs font-semibold text-white shadow-[0_6px_14px_-6px_rgba(17,99,237,0.45)] transition-colors hover:bg-primary-700 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30"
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

        {/* Pagination */}
        {!needsCustomerLogin && !showLoading && servicesData.totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 pt-4">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={servicesData.page <= 0}
              onClick={() => updateParams({ page: servicesData.page - 1 })}
              leftIcon={<ChevronLeft className="h-4 w-4" />}
            >
              Trang trước
            </Button>

            <span className="rounded-[6px] border border-[#dce7f5] bg-white px-3.5 py-1.5 text-xs font-semibold text-ink tabular-nums shadow-xs">
              {servicesData.page + 1} / {servicesData.totalPages}
            </span>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={servicesData.page >= servicesData.totalPages - 1}
              onClick={() => updateParams({ page: servicesData.page + 1 })}
              rightIcon={<ChevronRight className="h-4 w-4" />}
            >
              Trang sau
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

export default ServiceSearchPage
