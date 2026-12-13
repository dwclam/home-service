import { useState, useEffect, useMemo, useCallback } from 'react'
import { useSearchParams, Link, useNavigate, useLocation } from 'react-router-dom'
import {
  Search,
  X,
  MapPin,
  Clock,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  LogIn,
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

const PRICE_PRESETS = [
  { id: 'under-200k', label: 'Dưới 200k', min: '', max: '200000' },
  { id: '200k-500k', label: '200k – 500k', min: '200000', max: '500000' },
  { id: 'over-500k', label: 'Trên 500k', min: '500000', max: '' },
]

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
      className="block aspect-[16/10] w-full overflow-hidden border-b border-neutral-100 bg-neutral-50"
    >
      <img
        src={imageSrc}
        alt=""
        loading="lazy"
        onError={() => setFailedSrc(imageSrc)}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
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
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false)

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
    setSearchParams({})
  }

  // Cây danh mục phẳng + ánh xạ tìm danh mục cha
  const { categoryNameById, parentIdByChildId } = useMemo(() => {
    const nameMap = new Map()
    const parentMap = new Map()

    const traverse = (cats, topLevelId = null) => {
      cats.forEach((c) => {
        const currentTopId = topLevelId ?? c.id
        if (topLevelId !== null) {
          parentMap.set(String(c.id), String(topLevelId))
        }
        nameMap.set(String(c.id), c.name)
        if (Array.isArray(c.children) && c.children.length > 0) {
          traverse(c.children, currentTopId)
        }
      })
    }

    traverse(categories)
    return {
      categoryNameById: nameMap,
      parentIdByChildId: parentMap,
    }
  }, [categories])

  const activeTopCategoryId = useMemo(() => {
    if (!categoryIdParam) return ''
    return parentIdByChildId.get(String(categoryIdParam)) || String(categoryIdParam)
  }, [categoryIdParam, parentIdByChildId])

  const visibleTopCategories = useMemo(() => {
    const top = categories.slice(0, 6)
    if (
      activeTopCategoryId &&
      !top.some((c) => String(c.id) === String(activeTopCategoryId))
    ) {
      const activeRoot = categories.find(
        (c) => String(c.id) === String(activeTopCategoryId)
      )
      if (activeRoot) {
        return [...top.slice(0, 5), activeRoot]
      }
    }
    return top
  }, [categories, activeTopCategoryId])

  const selectedParentCategory = useMemo(
    () =>
      categories.find((c) => String(c.id) === String(activeTopCategoryId)) ||
      null,
    [categories, activeTopCategoryId]
  )

  const hasChildrenInSelectedCategory = Boolean(
    selectedParentCategory?.children?.length > 0
  )

  const isSubcategorySelected = Boolean(
    categoryIdParam && parentIdByChildId.has(String(categoryIdParam))
  )

  const hasPriceFilter = Boolean(minPriceParam || maxPriceParam)
  const advancedFilterCount =
    (hasPriceFilter ? 1 : 0) + (isSubcategorySelected ? 1 : 0)

  const isFiltering = Boolean(
    keywordParam ||
      categoryIdParam ||
      cityParam ||
      minPriceParam ||
      maxPriceParam
  )

  const activeCategoryLabel =
    categoryNameById.get(String(categoryIdParam)) || categoryIdParam

  const handleTogglePricePreset = (preset) => {
    const isActive =
      minPriceParam === preset.min && maxPriceParam === preset.max
    if (isActive) {
      updateParams({ minPrice: '', maxPrice: '', page: 0 })
    } else {
      updateParams({ minPrice: preset.min, maxPrice: preset.max, page: 0 })
    }
  }

  const handleClearAdvancedFilters = () => {
    updateParams({
      minPrice: '',
      maxPrice: '',
      categoryId: isSubcategorySelected ? activeTopCategoryId : categoryIdParam,
      page: 0,
    })
  }

  return (
    <div
      className={`flex-1 bg-neutral-50 px-4 sm:px-6 lg:px-8 font-sans ${
        needsCustomerLogin ? 'py-12' : 'py-8'
      }`}
    >
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Page Header */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink sm:text-3xl">
              Danh sách dịch vụ
            </h1>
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

        {/* Toolbar Progressive Disclosure */}
        {!needsCustomerLogin && (
          <div className="space-y-3.5 rounded-lg border border-neutral-200 bg-white p-4 sm:p-5">
            {/* Hàng 1: Tìm kiếm + Khu vực + Sắp xếp + Bộ lọc */}
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
              <form onSubmit={handleSearchSubmit} className="flex flex-1 gap-2">
                <div className="relative flex-1">
                  <Input
                    value={keywordInput}
                    onChange={(e) => setKeywordInput(e.target.value)}
                    placeholder="Tìm tên dịch vụ, nhu cầu hoặc nhà cung cấp (ví dụ: điều hòa, sửa nước, dọn nhà...)"
                    leftIcon={<Search className="h-4 w-4 text-neutral-400" />}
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

              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:shrink-0">
                <select
                  aria-label="Khu vực phục vụ"
                  value={cityParam}
                  onChange={(e) => updateParams({ city: e.target.value, page: 0 })}
                  className="h-10 w-full rounded-md border border-neutral-200 bg-white px-2.5 text-xs font-medium text-ink outline-none transition-colors hover:border-neutral-300 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 sm:w-auto sm:min-w-[140px]"
                >
                  {CITIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sắp xếp dịch vụ"
                  value={sortParam}
                  onChange={(e) => updateParams({ sort: e.target.value, page: 0 })}
                  className="h-10 w-full rounded-md border border-neutral-200 bg-white px-2.5 text-xs font-medium text-ink outline-none transition-colors hover:border-neutral-300 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 sm:w-auto sm:min-w-[148px]"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setShowAdvancedFilters((prev) => !prev)}
                  aria-expanded={showAdvancedFilters}
                  aria-controls="advanced-service-filters"
                  className={`col-span-2 inline-flex h-10 items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors tabular-nums cursor-pointer sm:col-span-1 sm:shrink-0 ${
                    showAdvancedFilters || advancedFilterCount > 0
                      ? 'border-primary-500 bg-primary-50 text-primary-700 font-semibold'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 hover:bg-neutral-50 hover:text-ink'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Bộ lọc
                    {advancedFilterCount > 0 ? ` (${advancedFilterCount})` : ''}
                  </span>
                </button>
              </div>
            </div>

            {/* Hàng 2: Chip danh mục cấp 1 tách riêng sạch thoáng, không cắt chữ */}
            {visibleTopCategories.length > 0 && (
              <div
                className="flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3.5"
                role="group"
                aria-label="Lọc nhanh theo danh mục"
              >
                <button
                  type="button"
                  onClick={() => updateParams({ categoryId: '', page: 0 })}
                  aria-pressed={!categoryIdParam}
                  className={`h-8 shrink-0 rounded-full border px-3.5 text-xs font-medium transition-colors cursor-pointer ${
                    !categoryIdParam
                      ? 'border-primary-500 bg-primary-500 text-white'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 hover:text-ink'
                  }`}
                >
                  Tất cả
                </button>

                {visibleTopCategories.map((cat) => {
                  const isSelected = String(activeTopCategoryId) === String(cat.id)
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() =>
                        updateParams({ categoryId: String(cat.id), page: 0 })
                      }
                      aria-pressed={isSelected}
                      className={`h-8 shrink-0 rounded-full border px-3.5 text-xs font-medium transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-primary-500 bg-primary-500 text-white'
                          : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 hover:text-ink'
                      }`}
                    >
                      {cat.name}
                    </button>
                  )
                })}
              </div>
            )}

            {/* Bộ lọc nâng cao: Khoảng giá (+ danh mục con nếu danh mục cha đang chọn có danh mục con) */}
            {showAdvancedFilters && (
              <div
                id="advanced-service-filters"
                className="space-y-4 border-t border-neutral-100 pt-4"
              >
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  {/* Khoảng giá + mốc gợi ý nhanh */}
                  <div
                    className={
                      hasChildrenInSelectedCategory
                        ? 'space-y-3 lg:col-span-7'
                        : 'space-y-3 lg:col-span-12'
                    }
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">
                        Khoảng giá (VND)
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {PRICE_PRESETS.map((preset) => {
                          const isActive =
                            minPriceParam === preset.min &&
                            maxPriceParam === preset.max
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => handleTogglePricePreset(preset)}
                              aria-pressed={isActive}
                              className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors tabular-nums cursor-pointer ${
                                isActive
                                  ? 'border-primary-500 bg-primary-500 text-white'
                                  : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-neutral-300 hover:text-ink'
                              }`}
                            >
                              {preset.label}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="filter-min-price"
                          className="mb-1 block text-xs font-medium text-neutral-600"
                        >
                          Giá từ
                        </label>
                        <Input
                          id="filter-min-price"
                          type="number"
                          min={0}
                          step={50000}
                          placeholder="0"
                          className="tabular-nums"
                          value={minPriceParam}
                          onChange={(e) =>
                            updateParams({ minPrice: e.target.value, page: 0 })
                          }
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="filter-max-price"
                          className="mb-1 block text-xs font-medium text-neutral-600"
                        >
                          Đến mức giá
                        </label>
                        <Input
                          id="filter-max-price"
                          type="number"
                          min={0}
                          step={50000}
                          placeholder="1.000.000"
                          className="tabular-nums"
                          value={maxPriceParam}
                          onChange={(e) =>
                            updateParams({ maxPrice: e.target.value, page: 0 })
                          }
                        />
                      </div>
                    </div>
                  </div>

                  {/* Danh mục con: chỉ hiển thị khi danh mục cha đang chọn thực sự có danh mục con */}
                  {hasChildrenInSelectedCategory && (
                    <div className="space-y-3 lg:col-span-5">
                      <span className="block text-xs font-semibold text-ink">
                        Chuyên mục trong {selectedParentCategory.name}
                      </span>

                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateParams({
                              categoryId: String(selectedParentCategory.id),
                              page: 0,
                            })
                          }
                          aria-pressed={
                            String(categoryIdParam) ===
                            String(selectedParentCategory.id)
                          }
                          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                            String(categoryIdParam) ===
                            String(selectedParentCategory.id)
                              ? 'border-primary-500 bg-primary-500 text-white'
                              : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 hover:text-ink'
                          }`}
                        >
                          Tất cả {selectedParentCategory.name}
                        </button>
                        {selectedParentCategory.children.map((child) => {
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
                              aria-pressed={isChildActive}
                              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                                isChildActive
                                  ? 'border-primary-500 bg-primary-500 text-white'
                                  : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 hover:text-ink'
                              }`}
                            >
                              {child.name}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-3 border-t border-neutral-100 pt-3 text-xs">
                  {advancedFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAdvancedFilters}
                      className="font-medium text-neutral-600 transition-colors hover:text-ink cursor-pointer"
                    >
                      Xóa lọc nâng cao
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAdvancedFilters(false)}
                    className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 font-medium text-ink transition-colors hover:bg-neutral-50 cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            )}

            {/* Thanh bộ lọc đang áp dụng */}
            {isFiltering && (
              <div className="flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3 text-xs">
                <span className="font-medium text-neutral-500">Đang lọc:</span>

                {keywordParam && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 font-medium text-neutral-700">
                    Từ khóa: &quot;{keywordParam}&quot;
                    <button
                      type="button"
                      onClick={() => updateParams({ keyword: '', page: 0 })}
                      className="cursor-pointer text-neutral-400 hover:text-ink"
                      aria-label="Xóa bộ lọc từ khóa"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}

                {categoryIdParam && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 font-medium text-neutral-700">
                    Danh mục: {activeCategoryLabel}
                    <button
                      type="button"
                      onClick={() => updateParams({ categoryId: '', page: 0 })}
                      className="cursor-pointer text-neutral-400 hover:text-ink"
                      aria-label="Xóa bộ lọc danh mục"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}

                {cityParam && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 font-medium text-neutral-700">
                    Khu vực: {cityParam}
                    <button
                      type="button"
                      onClick={() => updateParams({ city: '', page: 0 })}
                      className="cursor-pointer text-neutral-400 hover:text-ink"
                      aria-label="Xóa bộ lọc khu vực"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}

                {hasPriceFilter && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 font-medium text-neutral-700 tabular-nums">
                    Giá: {minPriceParam ? formatVnd(minPriceParam) : '0 đ'} –{' '}
                    {maxPriceParam ? formatVnd(maxPriceParam) : 'Không giới hạn'}
                    <button
                      type="button"
                      onClick={() =>
                        updateParams({ minPrice: '', maxPrice: '', page: 0 })
                      }
                      className="cursor-pointer text-neutral-400 hover:text-ink"
                      aria-label="Xóa bộ lọc khoảng giá"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}

                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="ml-1 inline-flex cursor-pointer items-center gap-1 font-medium text-neutral-600 underline underline-offset-2 transition-colors hover:text-ink"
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
            className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="overflow-hidden rounded-lg border border-neutral-200 bg-white p-5 space-y-3"
              >
                <div className="h-3.5 w-1/3 rounded bg-neutral-100" />
                <div className="h-5 w-4/5 rounded bg-neutral-100" />
                <div className="h-3.5 w-1/2 rounded bg-neutral-100" />
                <div className="flex items-center justify-between border-t border-neutral-100 pt-3.5">
                  <div className="h-5 w-24 rounded bg-neutral-100" />
                  <div className="h-9 w-20 rounded-md bg-neutral-100" />
                </div>
              </div>
            ))}
          </div>
        ) : needsCustomerLogin ? (
          <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-8 sm:p-10 text-center">
            <LogIn
              className="mx-auto h-8 w-8 text-neutral-400"
              aria-hidden="true"
            />
            <h2 className="font-display text-lg font-bold text-ink">
              Đăng nhập để xem danh sách dịch vụ
            </h2>
            <p className="mx-auto max-w-md text-sm text-neutral-500">
              Vui lòng đăng nhập bằng tài khoản Khách hàng để tìm kiếm và đặt các gói dịch vụ trên hệ thống.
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
              <Link
                to="/register"
                className="inline-flex h-10 w-full sm:w-auto items-center justify-center rounded-md border border-neutral-200 bg-white px-4 text-sm font-medium text-ink transition-colors hover:bg-neutral-50"
              >
                Đăng ký tài khoản
              </Link>
            </div>
          </div>
        ) : servicesData.items.length === 0 ? (
          <div className="space-y-4 rounded-lg border border-neutral-200 bg-white p-12 text-center">
            <Search
              className="mx-auto h-8 w-8 text-neutral-300"
              aria-hidden="true"
            />
            <h2 className="font-display text-lg font-bold text-ink">
              Không tìm thấy dịch vụ phù hợp
            </h2>
            <p className="mx-auto max-w-md text-sm text-neutral-500">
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
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {servicesData.items.map((service) => {
              const serviceId = service.id || service.serviceId
              return (
                <article
                  key={serviceId}
                  className="group flex flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white transition-colors hover:border-neutral-300"
                >
                  {/* Ảnh sạch aspect-[16/10] nếu có ảnh thật */}
                  <ServiceCardMedia service={service} serviceId={serviceId} />

                  {/* 4 nhóm thông tin dễ quét trong < 2 giây */}
                  <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                    <div className="space-y-2">
                      {/* Nhóm 1: Danh mục + Thời lượng */}
                      <div className="flex items-center justify-between gap-2 text-xs text-neutral-500">
                        <span className="truncate font-medium">
                          {service.categoryName || 'Dịch vụ'}
                        </span>
                        {service.durationMinutes != null && (
                          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap tabular-nums">
                            <Clock
                              className="h-3.5 w-3.5 text-neutral-400"
                              aria-hidden="true"
                            />
                            {service.durationMinutes} phút
                          </span>
                        )}
                      </div>

                      {/* Nhóm 2: Tiêu đề dịch vụ tối đa 2 dòng */}
                      <h2 className="line-clamp-2 min-h-[2.75rem] text-[15px] font-semibold leading-snug text-ink">
                        <Link
                          to={`/services/${serviceId}`}
                          className="transition-colors hover:text-primary-600"
                        >
                          {service.title}
                        </Link>
                      </h2>

                      {/* Nhóm 3: Nhà cung cấp + Khu vực */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500">
                        <Link
                          to={`/providers/${service.providerId}`}
                          className="truncate font-medium text-neutral-700 transition-colors hover:text-ink"
                        >
                          {service.providerName}
                        </Link>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin
                            className="h-3.5 w-3.5 text-neutral-400"
                            aria-hidden="true"
                          />
                          {service.providerCity || 'Toàn quốc'}
                        </span>
                      </div>
                    </div>

                    {/* Nhóm 4: Giá mực đậm + 1 nút CTA gọn */}
                    <div className="flex items-center justify-between gap-3 border-t border-neutral-100 pt-3.5">
                      <p className="text-base font-bold text-ink whitespace-nowrap shrink-0 tabular-nums">
                        {formatVnd(service.basePriceVnd)}
                      </p>

                      <Link
                        to={`/booking/new?serviceId=${serviceId}`}
                        className="inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-md bg-primary-500 px-3.5 text-xs font-medium text-white transition-colors hover:bg-primary-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30"
                      >
                        Đặt lịch
                      </Link>
                    </div>
                  </div>
                </article>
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

            <span className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink tabular-nums">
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
