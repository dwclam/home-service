import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Search,
  X,
  Star,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  ChevronDown,
  MapPin,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  searchCustomerServices,
  getPublicCategoryTree,
} from '../../features/catalog/customerCatalogApi'
import { ServiceCard } from '../../features/catalog/components/ServiceCard'
import { Button } from '../../components/ui/Button'
import { StaggerItem } from '../../components/motion/MotionPrimitives'

const PAGE_SIZE = 12

const CITIES = [
  { value: '', label: 'Tất cả khu vực' },
  { value: 'Hà Nội', label: 'Hà Nội' },
  { value: 'TP. Hồ Chí Minh', label: 'TP. Hồ Chí Minh' },
  { value: 'Đà Nẵng', label: 'Đà Nẵng' },
]

const SORT_OPTIONS = [
  { value: 'NEWEST', label: 'Mới nhất' },
  { value: 'POPULAR_DESC', label: 'Phổ biến nhất' },
  { value: 'RATING_DESC', label: 'Đánh giá cao nhất' },
  { value: 'PRICE_ASC', label: 'Giá thấp đến cao' },
  { value: 'PRICE_DESC', label: 'Giá cao đến thấp' },
]

const PRICE_SLIDER_MIN = 0
const PRICE_SLIDER_MAX = 2000000
const PRICE_SLIDER_STEP = 50000

const PRICE_PRESETS = [
  { label: 'Dưới 300k', min: 0, max: 300000 },
  { label: '300k – 700k', min: 300000, max: 700000 },
  { label: '700k – 1,5tr', min: 700000, max: 1500000 },
  { label: 'Trên 1,5tr', min: 1500000, max: PRICE_SLIDER_MAX },
]

const clampPrice = (raw, fallback) => {
  if (raw === '' || raw === null || raw === undefined) return fallback
  const num = Number(raw)
  if (!Number.isFinite(num)) return fallback
  return Math.min(PRICE_SLIDER_MAX, Math.max(PRICE_SLIDER_MIN, num))
}

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

const formatCompactPrice = (amount) => {
  const num = Number(amount || 0)
  if (num >= 1000000) {
    const tr = num / 1000000
    return `${Number.isInteger(tr) ? tr : tr.toFixed(1).replace('.', ',')}tr`
  }
  if (num >= 1000) return `${Math.round(num / 1000)}k`
  return `${num}đ`
}

export const ServiceSearchPage = () => {
  const [searchParams, setSearchParams] = useSearchParams()

  const keywordParam = searchParams.get('keyword') || ''
  const categoryIdParam = searchParams.get('categoryId') || ''
  const cityParam = searchParams.get('city') || ''
  const minPriceParam = searchParams.get('minPrice') || ''
  const maxPriceParam = searchParams.get('maxPrice') || ''
  const minRatingParam = searchParams.get('minRating') || ''
  const sortParam = searchParams.get('sort') || 'NEWEST'
  const pageParam = Number(searchParams.get('page')) || 0

  const [keywordInput, setKeywordInput] = useState(keywordParam)
  const [prevKeywordParam, setPrevKeywordParam] = useState(keywordParam)
  if (keywordParam !== prevKeywordParam) {
    setPrevKeywordParam(keywordParam)
    setKeywordInput(keywordParam)
  }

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

  const [pricePopoverOpen, setPricePopoverOpen] = useState(false)
  const pricePopoverRef = useRef(null)

  const [categories, setCategories] = useState([])
  const [servicesData, setServicesData] = useState({
    items: [],
    page: 0,
    size: PAGE_SIZE,
    totalElements: 0,
    totalPages: 1,
  })
  const [loadedQueryKey, setLoadedQueryKey] = useState('')

  const currentQueryKey = `${keywordParam}|${categoryIdParam}|${cityParam}|${minPriceParam}|${maxPriceParam}|${minRatingParam}|${sortParam}|${pageParam}`
  const showLoading = loadedQueryKey !== currentQueryKey

  // Đóng popover khoảng giá khi bấm ra ngoài hoặc nhấn Escape
  useEffect(() => {
    if (!pricePopoverOpen) return undefined
    const handlePointerDown = (event) => {
      if (
        pricePopoverRef.current &&
        !pricePopoverRef.current.contains(event.target)
      ) {
        setPricePopoverOpen(false)
      }
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setPricePopoverOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [pricePopoverOpen])

  useEffect(() => {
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
  }, [])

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

  const commitPriceRange = (nextMin, nextMax) => {
    const normalizedMin = nextMin > PRICE_SLIDER_MIN ? String(nextMin) : ''
    const normalizedMax = nextMax < PRICE_SLIDER_MAX ? String(nextMax) : ''
    if (normalizedMin !== minPriceParam || normalizedMax !== maxPriceParam) {
      updateParams({
        minPrice: normalizedMin,
        maxPrice: normalizedMax,
        page: 0,
      })
    }
  }

  useEffect(() => {
    let isMounted = true

    const params = {
      keyword: keywordParam,
      categoryId: categoryIdParam,
      city: cityParam,
      minPrice: minPriceParam,
      maxPrice: maxPriceParam,
      minRating: minRatingParam,
      sort: sortParam,
      page: pageParam,
      size: PAGE_SIZE,
    }

    searchCustomerServices(params)
      .then((res) => {
        if (!isMounted) return
        setServicesData(res)
        setLoadedQueryKey(currentQueryKey)
      })
      .catch((err) => {
        if (!isMounted) return
        toast.error(
          err?.response?.data?.message || 'Không thể tải danh sách dịch vụ.'
        )
        setLoadedQueryKey(currentQueryKey)
      })

    return () => {
      isMounted = false
    }
  }, [
    keywordParam,
    categoryIdParam,
    cityParam,
    minPriceParam,
    maxPriceParam,
    minRatingParam,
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
    setPricePopoverOpen(false)
    setSearchParams({})
  }

  // Cây danh mục: dải danh mục cha + map tra tên + danh mục con nếu đang chọn cha
  const { categoryNameById, activeRootCategory } = useMemo(() => {
    const nameMap = new Map()
    let matchedRoot = null

    const collectNames = (cats, rootRef = null) => {
      cats.forEach((c) => {
        const idStr = String(c.id)
        const currentRoot = rootRef || c
        nameMap.set(idStr, c.name)
        if (categoryIdParam && idStr === String(categoryIdParam)) {
          matchedRoot = currentRoot
        }
        if (Array.isArray(c.children) && c.children.length > 0) {
          collectNames(c.children, currentRoot)
        }
      })
    }

    collectNames(categories)
    return {
      categoryNameById: nameMap,
      activeRootCategory: matchedRoot,
    }
  }, [categories, categoryIdParam])

  const hasPriceFilter = Boolean(minPriceParam || maxPriceParam)
  const isFiltering = Boolean(
    keywordParam ||
      categoryIdParam ||
      cityParam ||
      minPriceParam ||
      maxPriceParam ||
      minRatingParam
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

  const priceButtonLabel = hasPriceFilter
    ? `${formatCompactPrice(urlMinVal)} – ${
        urlMaxVal >= PRICE_SLIDER_MAX
          ? `${formatCompactPrice(PRICE_SLIDER_MAX)}+`
          : formatCompactPrice(urlMaxVal)
      }`
    : 'Khoảng giá'

  return (
    <div className="flex-1 py-7 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Header gọn 1 hàng */}
        <div className="nestify-section-enter flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-xl font-bold tracking-[-0.02em] text-ink sm:text-2xl">
              Danh sách dịch vụ
            </h1>
            <p className="text-xs sm:text-sm text-neutral-500">
              Giá niêm yết rõ ràng, xem lịch rảnh trực tiếp và đặt nhanh theo khu vực.
            </p>
          </div>
          {!showLoading && (
            <p className="text-xs text-neutral-500 tabular-nums">
              <strong className="font-semibold text-ink">
                {servicesData.totalElements}
              </strong>{' '}
              dịch vụ · Trang {servicesData.page + 1}/
              {servicesData.totalPages || 1}
            </p>
          )}
        </div>

        {/* Dải danh mục cuộn ngang 1 chạm (Airbnb / Klook pattern) */}
        {categories.length > 0 && (
          <div className="nestify-section-enter space-y-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => updateParams({ categoryId: '', page: 0 })}
                className={`h-8 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                  !categoryIdParam
                    ? 'border-primary-600 bg-primary-600 text-white shadow-2xs'
                    : 'border-[#dce7f5] bg-white text-neutral-700 hover:border-primary-300 hover:bg-[#f4f8ff] hover:text-primary-700'
                }`}
              >
                Tất cả
              </button>

              {categories.map((cat) => {
                const isRootActive =
                  String(activeRootCategory?.id || '') === String(cat.id)
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() =>
                      updateParams({
                        categoryId:
                          String(categoryIdParam) === String(cat.id)
                            ? ''
                            : String(cat.id),
                        page: 0,
                      })
                    }
                    className={`h-8 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                      isRootActive
                        ? 'border-primary-600 bg-primary-600 text-white shadow-2xs'
                        : 'border-[#dce7f5] bg-white text-neutral-700 hover:border-primary-300 hover:bg-[#f4f8ff] hover:text-primary-700'
                    }`}
                  >
                    {cat.name}
                  </button>
                )
              })}
            </div>

            {/* Danh mục con (nếu danh mục đang chọn có nhánh con) */}
            {Array.isArray(activeRootCategory?.children) &&
              activeRootCategory.children.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pl-1">
                  <button
                    type="button"
                    onClick={() =>
                      updateParams({
                        categoryId: String(activeRootCategory.id),
                        page: 0,
                      })
                    }
                    className={`h-7 shrink-0 rounded-md px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      String(categoryIdParam) === String(activeRootCategory.id)
                        ? 'bg-primary-50 text-primary-700 border border-primary-200'
                        : 'bg-neutral-100/80 text-neutral-600 hover:bg-neutral-200/70'
                    }`}
                  >
                    Tất cả {activeRootCategory.name}
                  </button>
                  {activeRootCategory.children.map((child) => {
                    const isChildActive =
                      String(categoryIdParam) === String(child.id)
                    return (
                      <button
                        key={child.id}
                        type="button"
                        onClick={() =>
                          updateParams({
                            categoryId: String(child.id),
                            page: 0,
                          })
                        }
                        className={`h-7 shrink-0 rounded-md px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                          isChildActive
                            ? 'bg-primary-50 text-primary-700 border border-primary-200'
                            : 'bg-neutral-100/80 text-neutral-600 hover:bg-neutral-200/70'
                        }`}
                      >
                        {child.name}
                      </button>
                    )
                  })}
                </div>
              )}
          </div>
        )}

        {/* Thanh tìm kiếm & lọc gọn đúng 1 hàng */}
        <div className="nestify-section-enter relative z-30 rounded-xl border border-[#e1ebf7] bg-white p-2.5 shadow-[0_2px_10px_-6px_rgba(17,63,142,0.14)]">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            {/* Ô tìm kiếm */}
            <form
              onSubmit={handleSearchSubmit}
              className="relative flex flex-1 items-center"
            >
              <Search
                className="pointer-events-none absolute left-3 h-4 w-4 text-primary-500/80"
                aria-hidden="true"
              />
              <input
                type="text"
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                placeholder="Tìm dịch vụ, nhu cầu hoặc tên đối tác..."
                className="h-9 w-full rounded-lg border border-[#dce7f5] bg-[#f8fbff] pl-9 pr-20 text-xs sm:text-sm text-ink outline-none transition-colors placeholder:text-neutral-400 focus:border-primary-500 focus:bg-white focus:ring-2 focus:ring-primary-500/15"
              />
              {keywordInput && (
                <button
                  type="button"
                  onClick={handleClearKeyword}
                  className="absolute right-[66px] cursor-pointer p-1 text-neutral-400 hover:text-ink"
                  aria-label="Xóa từ khóa"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="submit"
                className="absolute right-1 h-7 rounded-md bg-primary-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-primary-700 cursor-pointer"
              >
                Tìm
              </button>
            </form>

            {/* Nhóm lọc gọn bên phải */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Khu vực */}
              <div className="relative flex items-center">
                <MapPin
                  className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-primary-500/80"
                  aria-hidden="true"
                />
                <select
                  aria-label="Khu vực phục vụ"
                  value={cityParam}
                  onChange={(e) =>
                    updateParams({ city: e.target.value, page: 0 })
                  }
                  className={`h-9 appearance-none rounded-lg border pl-8 pr-7 text-xs font-semibold outline-none transition-colors cursor-pointer ${
                    cityParam
                      ? 'border-primary-300 bg-primary-50/70 text-primary-800'
                      : 'border-[#dce7f5] bg-white text-neutral-700 hover:border-primary-300'
                  }`}
                >
                  {CITIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-neutral-400"
                  aria-hidden="true"
                />
              </div>

              {/* Popover Khoảng giá */}
              <div className="relative" ref={pricePopoverRef}>
                <button
                  type="button"
                  onClick={() => setPricePopoverOpen((prev) => !prev)}
                  aria-expanded={pricePopoverOpen}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    hasPriceFilter || pricePopoverOpen
                      ? 'border-primary-300 bg-primary-50/80 text-primary-800'
                      : 'border-[#dce7f5] bg-white text-neutral-700 hover:border-primary-300 hover:bg-[#f8fbff]'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                  <span className="tabular-nums">{priceButtonLabel}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      pricePopoverOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {pricePopoverOpen && (
                  <div className="nestify-modal-pop absolute left-0 sm:left-auto sm:right-0 top-full z-50 mt-2 w-72 sm:w-80 rounded-xl border border-[#dce7f5] bg-white p-4 shadow-[0_18px_38px_-14px_rgba(17,63,142,0.24)] space-y-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-ink">
                        Khoảng giá mong muốn
                      </span>
                      <span className="font-bold text-primary-700 tabular-nums">
                        {formatVnd(sliderMin)} –{' '}
                        {sliderMax >= PRICE_SLIDER_MAX
                          ? `${formatVnd(PRICE_SLIDER_MAX)}+`
                          : formatVnd(sliderMax)}
                      </span>
                    </div>

                    {/* Chọn nhanh */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {PRICE_PRESETS.map((preset) => {
                        const active =
                          sliderMin === preset.min && sliderMax === preset.max
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setPriceRange([preset.min, preset.max])
                              commitPriceRange(preset.min, preset.max)
                              setPricePopoverOpen(false)
                            }}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                              active
                                ? 'border-primary-500 bg-primary-50 text-primary-700'
                                : 'border-[#e1ebf7] bg-[#f8fbff] text-neutral-700 hover:border-primary-300'
                            }`}
                          >
                            {preset.label}
                          </button>
                        )
                      })}
                    </div>

                    {/* Thanh kéo 2 đầu */}
                    <div className="relative flex h-6 items-center">
                      <div className="h-1.5 w-full rounded-[2px] bg-[#e6effc]" />
                      <div
                        className="pointer-events-none absolute h-1.5 rounded-[2px] bg-primary-600"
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
                          const nextMin = Math.min(
                            Number(e.target.value),
                            sliderMax
                          )
                          setPriceRange([nextMin, sliderMax])
                        }}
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
                          const nextMax = Math.max(
                            Number(e.target.value),
                            sliderMin
                          )
                          setPriceRange([sliderMin, nextMax])
                        }}
                        className="price-range-input absolute inset-0 h-6 w-full"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-[#edf3fc] pt-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPriceRange([PRICE_SLIDER_MIN, PRICE_SLIDER_MAX])
                          commitPriceRange(PRICE_SLIDER_MIN, PRICE_SLIDER_MAX)
                          setPricePopoverOpen(false)
                        }}
                        className="text-xs font-medium text-neutral-500 hover:text-ink cursor-pointer"
                      >
                        Đặt lại
                      </button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          commitPriceRange(sliderMin, sliderMax)
                          setPricePopoverOpen(false)
                        }}
                      >
                        Áp dụng
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Nút lọc 4 sao */}
              <button
                type="button"
                onClick={() =>
                  updateParams({
                    minRating: minRatingParam === '4' ? '' : '4',
                    page: 0,
                  })
                }
                aria-pressed={minRatingParam === '4'}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                  minRatingParam === '4'
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-[#dce7f5] bg-white text-neutral-700 hover:border-amber-200 hover:bg-amber-50/40'
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    minRatingParam === '4'
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-amber-500'
                  }`}
                  aria-hidden="true"
                />
                <span>Từ 4★</span>
              </button>

              {/* Sắp xếp */}
              <div className="relative flex items-center">
                <select
                  aria-label="Sắp xếp dịch vụ"
                  value={sortParam}
                  onChange={(e) =>
                    updateParams({ sort: e.target.value, page: 0 })
                  }
                  className="h-9 appearance-none rounded-lg border border-[#dce7f5] bg-white pl-3 pr-7 text-xs font-semibold text-neutral-700 outline-none transition-colors hover:border-primary-300 cursor-pointer"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-neutral-400"
                  aria-hidden="true"
                />
              </div>
            </div>
          </div>

          {/* Chip bộ lọc đang bật (chỉ hiện khi có lọc) */}
          {isFiltering && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#edf3fc] pt-2.5 text-xs">
              <span className="text-[11px] font-medium text-neutral-400">
                Đang lọc:
              </span>

              {keywordParam && (
                <span className="inline-flex items-center gap-1 rounded-md border border-[#dce7f5] bg-[#f8fbff] px-2 py-0.5 font-medium text-ink">
                  &quot;{keywordParam}&quot;
                  <button
                    type="button"
                    onClick={() => updateParams({ keyword: '', page: 0 })}
                    className="cursor-pointer text-neutral-400 hover:text-ink"
                    aria-label="Xóa từ khóa"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {categoryIdParam && (
                <span className="inline-flex items-center gap-1 rounded-md border border-[#dce7f5] bg-[#f8fbff] px-2 py-0.5 font-medium text-ink">
                  {activeCategoryLabel}
                  <button
                    type="button"
                    onClick={() => updateParams({ categoryId: '', page: 0 })}
                    className="cursor-pointer text-neutral-400 hover:text-ink"
                    aria-label="Xóa lọc danh mục"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {cityParam && (
                <span className="inline-flex items-center gap-1 rounded-md border border-[#dce7f5] bg-[#f8fbff] px-2 py-0.5 font-medium text-ink">
                  {cityParam}
                  <button
                    type="button"
                    onClick={() => updateParams({ city: '', page: 0 })}
                    className="cursor-pointer text-neutral-400 hover:text-ink"
                    aria-label="Xóa lọc khu vực"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {hasPriceFilter && (
                <span className="inline-flex items-center gap-1 rounded-md border border-[#dce7f5] bg-[#f8fbff] px-2 py-0.5 font-medium text-ink tabular-nums">
                  {priceButtonLabel}
                  <button
                    type="button"
                    onClick={() =>
                      updateParams({ minPrice: '', maxPrice: '', page: 0 })
                    }
                    className="cursor-pointer text-neutral-400 hover:text-ink"
                    aria-label="Xóa lọc giá"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {minRatingParam && (
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50/70 px-2 py-0.5 font-medium text-amber-900">
                  Từ {minRatingParam}★
                  <button
                    type="button"
                    onClick={() => updateParams({ minRating: '', page: 0 })}
                    className="cursor-pointer text-amber-700/70 hover:text-amber-950"
                    aria-label="Xóa lọc đánh giá"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              <button
                type="button"
                onClick={handleResetFilters}
                className="ml-1 inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-primary-700 hover:text-primary-900 underline underline-offset-2"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Xóa tất cả</span>
              </button>
            </div>
          )}
        </div>

        {/* Lưới 4 cột tinh gọn / Skeleton / Empty */}
        {showLoading ? (
          <div
            aria-busy="true"
            aria-label="Đang tải danh sách dịch vụ"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
          >
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="overflow-hidden rounded-xl border border-[#e1ebf7] bg-white animate-pulse"
              >
                <div className="aspect-[3/2] w-full bg-[#eef4fd]" />
                <div className="space-y-2.5 p-3.5">
                  <div className="h-4 w-5/6 rounded bg-[#eef4fd]" />
                  <div className="h-3 w-2/3 rounded bg-[#eef4fd]" />
                  <div className="h-3 w-1/2 rounded bg-[#eef4fd]" />
                  <div className="flex items-center justify-between border-t border-[#eef4fc] pt-2.5">
                    <div className="h-4 w-20 rounded bg-[#eef4fd]" />
                    <div className="h-7 w-16 rounded-lg bg-[#eef4fd]" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : servicesData.items.length === 0 ? (
          <div className="nestify-card nestify-section-enter space-y-3.5 p-10 text-center">
            <div className="nestify-icon-tile mx-auto flex h-11 w-11 items-center justify-center">
              <Search className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="font-display text-base font-bold text-ink">
              Không tìm thấy dịch vụ phù hợp
            </h2>
            <p className="mx-auto max-w-md text-xs sm:text-sm text-neutral-600">
              Thử đổi từ khóa ngắn hơn hoặc đặt lại bộ lọc để xem toàn bộ dịch vụ đang mở đặt lịch.
            </p>
            {isFiltering && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleResetFilters}
              >
                Xóa toàn bộ bộ lọc
              </Button>
            )}
          </div>
        ) : (
          <div
            key={currentQueryKey}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
          >
            {servicesData.items.map((service, index) => {
              const serviceId = service.id || service.serviceId
              return (
                <StaggerItem key={serviceId} index={index}>
                  <ServiceCard service={service} />
                </StaggerItem>
              )
            })}
          </div>
        )}

        {/* Pagination */}
        {!showLoading && servicesData.totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 pt-2">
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

            <span className="rounded-lg border border-[#dce7f5] bg-white px-3 py-1.5 text-xs font-semibold text-ink tabular-nums shadow-2xs">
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
