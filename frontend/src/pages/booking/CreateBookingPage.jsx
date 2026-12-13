import { useState, useMemo, useEffect } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  Clock,
  MapPin,
  User,
  Phone,
  Info,
  ArrowLeft,
  Loader2,
  AlertCircle,
  Wrench,
  Plus,
  Star,
  Search,
  X,
  CheckCircle2,
} from 'lucide-react'

import {
  searchCustomerServices,
  getCustomerServiceDetail,
  getCustomerServiceAvailableSlots,
} from '../../features/catalog/customerCatalogApi'
import { getCustomerAddresses } from '../../features/customer/addressApi'
import { createBookingSchema } from '../../features/booking/schemas'
import { createBooking, generateClientRequestKey } from '../../features/booking/api'
import { useAuthStore } from '../../features/auth/authStore'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { FormField } from '../../components/ui/FormField'
import { EmptyState } from '../../components/ui/EmptyState'
import { StatusText } from '../../components/ui/StatusText'
import { DateInputVi } from '../../components/ui/DateInputVi'
import { TimeSelect24h } from '../../components/ui/TimeSelect24h'

const ADDRESS_FORM_FIELDS = [
  'recipientName',
  'recipientPhone',
  'city',
  'ward',
  'addressLine',
  'addressInstructions',
]

const WEEKDAY_SHORT_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']

const FALLBACK_TIME_SLOTS_24H = Array.from({ length: 33 }, (_, idx) => {
  const totalMinutes = 6 * 60 + idx * 30
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0')
  const mm = String(totalMinutes % 60).padStart(2, '0')
  return `${hh}:${mm}`
})

const formatVnd = (amount) =>
  new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + ' đ'

const toLocalDateKey = (dateObj) => {
  const y = dateObj.getFullYear()
  const m = String(dateObj.getMonth() + 1).padStart(2, '0')
  const d = String(dateObj.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const formatDateVi = (dateKey) => {
  if (!dateKey) return ''
  const parts = dateKey.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateKey
  const [y, m, d] = parts
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`
}

const formatDateShortVi = (dateKey) => {
  if (!dateKey) return ''
  const parts = dateKey.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateKey
  const [y, m, d] = parts
  const date = new Date(y, m - 1, d)
  if (Number.isNaN(date.getTime())) return dateKey
  const weekday = WEEKDAY_SHORT_VI[date.getDay()]
  return `${weekday}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}

const formatTime24h = (dateOrIso) => {
  const date = dateOrIso instanceof Date ? dateOrIso : new Date(dateOrIso)
  if (Number.isNaN(date.getTime())) return ''
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

const groupAvailableSlotsByDate = (availableSlots = []) => {
  const grouped = {}
  availableSlots.forEach((slot) => {
    const start = new Date(slot.startsAt)
    if (Number.isNaN(start.getTime())) return
    const key = toLocalDateKey(start)
    if (!grouped[key]) grouped[key] = []
    grouped[key].push(slot)
  })
  return grouped
}

const computeStartTimesForRanges = (ranges = [], durationMinutes = 60, nowMs) => {
  const minAllowedTime = nowMs + 60 * 60 * 1000
  const times = new Set()

  ranges.forEach((range) => {
    const rangeStart = new Date(range.startsAt).getTime()
    const rangeEnd = new Date(range.endsAt).getTime()
    const maxStart = rangeEnd - durationMinutes * 60 * 1000
    if (maxStart >= rangeStart) {
      for (let t = rangeStart; t <= maxStart; t += 30 * 60 * 1000) {
        if (t >= minAllowedTime) {
          times.add(formatTime24h(new Date(t)))
        }
      }
    }
  })

  return Array.from(times).sort()
}

export const CreateBookingPage = () => {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { account } = useAuthStore()

  const queryServiceId = searchParams.get('serviceId')
    ? Number(searchParams.get('serviceId'))
    : null
  const queryStartsAt = searchParams.get('startsAt') || ''
  const rawQueryDate = searchParams.get('date') || ''
  const rawQueryTime = searchParams.get('time') || ''

  const { queryDate, queryTime } = useMemo(() => {
    let date = rawQueryDate
    let time = rawQueryTime
    if (queryStartsAt && (!date || !time)) {
      const d = new Date(queryStartsAt)
      if (!Number.isNaN(d.getTime())) {
        date = date || toLocalDateKey(d)
        time = time || formatTime24h(d)
      }
    }
    return { queryDate: date, queryTime: time }
  }, [rawQueryDate, rawQueryTime, queryStartsAt])

  const todayStr = useMemo(() => toLocalDateKey(new Date()), [])

  const [services, setServices] = useState([])
  const [selectedServiceId, setSelectedServiceId] = useState(queryServiceId)
  const [isLoadingServices, setIsLoadingServices] = useState(true)
  const [servicesError, setServicesError] = useState('')
  const [servicesReloadTick, setServicesReloadTick] = useState(0)
  const [serviceQuery, setServiceQuery] = useState('')
  const [isSearchingServices, setIsSearchingServices] = useState(false)
  const [remoteSearchState, setRemoteSearchState] = useState({
    query: '',
    items: [],
  })

  const [slotsState, setSlotsState] = useState({
    serviceId: null,
    data: null,
    error: '',
  })
  const [nowTimestamp] = useState(() => Date.now())

  const {
    register,
    handleSubmit,
    setValue,
    getValues,
    getFieldState,
    setError,
    clearErrors,
    trigger,
    control,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createBookingSchema),
    defaultValues: {
      serviceId: queryServiceId || '',
      providerId: '',
      bookingDate: queryDate || todayStr,
      bookingTime: queryTime || '',
      recipientName: account?.displayName || '',
      recipientPhone: account?.phone || '',
      city: 'Hà Nội',
      ward: '',
      addressLine: '',
      addressInstructions: '',
      customerNote: '',
    },
    mode: 'onTouched',
  })

  const watchDate = useWatch({ control, name: 'bookingDate' })
  const watchTime = useWatch({ control, name: 'bookingTime' })

  const [savedAddresses, setSavedAddresses] = useState([])
  const [isLoadingAddresses, setIsLoadingAddresses] = useState(true)
  const [selectedAddressId, setSelectedAddressId] = useState(null)

  // Tải sổ địa chỉ đã lưu và tự động điền địa chỉ mặc định nếu khách chưa nhập tay
  useEffect(() => {
    let isMounted = true

    getCustomerAddresses()
      .then((list) => {
        if (!isMounted) return
        setSavedAddresses(list)

        const hasManualEdit = ADDRESS_FORM_FIELDS.some(
          (field) => getFieldState(field).isDirty
        )

        if (list.length > 0 && !hasManualEdit) {
          const defaultAddr = list.find((item) => item.isDefault) || list[0]
          setSelectedAddressId(defaultAddr.id)
          setValue('recipientName', defaultAddr.recipientName || '')
          setValue('recipientPhone', defaultAddr.recipientPhone || '')
          setValue('city', defaultAddr.city || '')
          setValue('ward', defaultAddr.ward || '')
          setValue('addressLine', defaultAddr.addressLine || '')
          setValue('addressInstructions', defaultAddr.instructions || '')
          clearErrors(ADDRESS_FORM_FIELDS)
        }
      })
      .catch(() => {
        // Nếu không tải được sổ địa chỉ, vẫn cho phép nhập địa chỉ thủ công
      })
      .finally(() => {
        if (isMounted) setIsLoadingAddresses(false)
      })

    return () => {
      isMounted = false
    }
  }, [setValue, clearErrors, getFieldState])

  const handleSelectSavedAddress = (addr) => {
    setSelectedAddressId(addr.id)
    setValue('recipientName', addr.recipientName || '')
    setValue('recipientPhone', addr.recipientPhone || '')
    setValue('city', addr.city || '')
    setValue('ward', addr.ward || '')
    setValue('addressLine', addr.addressLine || '')
    setValue('addressInstructions', addr.instructions || '')
    clearErrors(ADDRESS_FORM_FIELDS)
  }

  const handleSwitchToManualAddress = () => {
    setSelectedAddressId(null)
    setValue('recipientName', account?.displayName || '')
    setValue('recipientPhone', account?.phone || '')
    setValue('city', '')
    setValue('ward', '')
    setValue('addressLine', '')
    setValue('addressInstructions', '')
    clearErrors(ADDRESS_FORM_FIELDS)
  }

  const handleAddressFieldManualChange = () => {
    setSelectedAddressId((prev) => (prev !== null ? null : prev))
  }

  // Tải danh sách dịch vụ thật từ Backend (UC05 + UC06 nếu có serviceId trên URL)
  useEffect(() => {
    let isMounted = true

    const fetchServices = async () => {
      try {
        const res = await searchCustomerServices({ page: 0, size: 50 })
        let list = res.items || []

        if (queryServiceId && !list.some((item) => Number(item.id) === queryServiceId)) {
          try {
            const detail = await getCustomerServiceDetail(queryServiceId)
            if (detail?.id) {
              list = [detail, ...list]
            }
          } catch {
            // Dịch vụ trong URL không tồn tại hoặc chưa công khai
          }
        }

        if (!isMounted) return
        setServices(list)
        setServicesError('')

        if (list.length > 0) {
          setSelectedServiceId((prev) => {
            if (prev && list.some((s) => Number(s.id) === Number(prev))) {
              return prev
            }
            return list[0].id
          })
        }
      } catch (error) {
        if (!isMounted) return
        setServicesError(
          error?.response?.data?.message ||
            'Không thể tải danh sách dịch vụ từ hệ thống.'
        )
      } finally {
        if (isMounted) setIsLoadingServices(false)
      }
    }

    fetchServices()
    return () => {
      isMounted = false
    }
  }, [queryServiceId, servicesReloadTick])

  const selectedService = useMemo(() => {
    if (!services.length) return null
    return (
      services.find((s) => Number(s.id) === Number(selectedServiceId)) ||
      services[0]
    )
  }, [services, selectedServiceId])

  const trimmedServiceQuery = serviceQuery.trim()

  useEffect(() => {
    if (!trimmedServiceQuery) return undefined
    let isActive = true

    const timer = setTimeout(() => {
      if (!isActive) return
      setIsSearchingServices(true)
      searchCustomerServices({
        keyword: trimmedServiceQuery,
        page: 0,
        size: 10,
      })
        .then((res) => {
          if (!isActive) return
          setRemoteSearchState({
            query: trimmedServiceQuery,
            items: res.items || [],
          })
        })
        .catch(() => {
          if (!isActive) return
          setRemoteSearchState({
            query: trimmedServiceQuery,
            items: [],
          })
        })
        .finally(() => {
          if (isActive) setIsSearchingServices(false)
        })
    }, 250)

    return () => {
      isActive = false
      clearTimeout(timer)
    }
  }, [trimmedServiceQuery])

  const matchingServices = useMemo(() => {
    if (!trimmedServiceQuery) return []
    const kw = trimmedServiceQuery.toLowerCase()
    const localMatches = services.filter(
      (svc) =>
        svc.title?.toLowerCase().includes(kw) ||
        svc.categoryName?.toLowerCase().includes(kw) ||
        svc.providerName?.toLowerCase().includes(kw)
    )
    const remoteItems =
      remoteSearchState.query === trimmedServiceQuery
        ? remoteSearchState.items
        : []

    const merged = []
    const seenIds = new Set()
    for (const item of [...remoteItems, ...localMatches]) {
      const numId = Number(item?.id)
      if (!numId || seenIds.has(numId)) continue
      seenIds.add(numId)
      merged.push(item)
    }
    return merged.slice(0, 8)
  }, [trimmedServiceQuery, services, remoteSearchState])

  const handleSelectSearchedService = (service) => {
    if (!service?.id) return
    setServices((prev) =>
      prev.some((item) => Number(item.id) === Number(service.id))
        ? prev
        : [service, ...prev]
    )
    setSelectedServiceId(service.id)
    setValue('bookingTime', '')
    setServiceQuery('')
  }

  const activeServiceId = selectedService?.id ?? null
  const selectedServiceDuration = selectedService?.durationMinutes || 60

  // Đồng bộ serviceId và providerId vào form khi chọn dịch vụ
  useEffect(() => {
    if (!selectedService) return
    setValue('serviceId', selectedService.id)
    setValue('providerId', selectedService.providerId)
  }, [selectedService, setValue])

  // Tải lịch rảnh thật của NCC cho dịch vụ đang chọn (UC38) và tự chọn ngày rảnh gần nhất
  useEffect(() => {
    if (!activeServiceId) return
    let isMounted = true

    getCustomerServiceAvailableSlots(activeServiceId)
      .then((data) => {
        if (!isMounted) return
        setSlotsState({
          serviceId: activeServiceId,
          data: data || null,
          error: '',
        })

        if (!queryDate) {
          const grouped = groupAvailableSlotsByDate(data?.availableSlots || [])
          const allDateKeys = Object.keys(grouped).sort()
          const duration =
            data?.durationMinutes || selectedServiceDuration || 60
          const bookableDateKeys = allDateKeys.filter(
            (key) =>
              computeStartTimesForRanges(grouped[key], duration, nowTimestamp)
                .length > 0
          )
          const candidateKeys =
            bookableDateKeys.length > 0 ? bookableDateKeys : allDateKeys
          const currentFormDate = getValues('bookingDate')

          if (
            candidateKeys.length > 0 &&
            !candidateKeys.includes(currentFormDate)
          ) {
            setValue('bookingDate', candidateKeys[0], {
              shouldValidate: false,
            })
            setValue('bookingTime', '', { shouldValidate: false })
            clearErrors(['bookingDate', 'bookingTime'])
          }
        }
      })
      .catch((error) => {
        if (isMounted) {
          setSlotsState({
            serviceId: activeServiceId,
            data: null,
            error:
              error?.response?.data?.message ||
              'Không thể tải lịch rảnh của nhà cung cấp.',
          })
        }
      })

    return () => {
      isMounted = false
    }
  }, [
    activeServiceId,
    queryDate,
    selectedServiceDuration,
    nowTimestamp,
    getValues,
    setValue,
    clearErrors,
  ])

  const isLoadingSlots =
    Boolean(activeServiceId) && slotsState.serviceId !== activeServiceId
  const slotsData =
    slotsState.serviceId === activeServiceId ? slotsState.data : null
  const slotsError =
    slotsState.serviceId === activeServiceId ? slotsState.error : ''

  // Nhóm các khoảng lịch rảnh theo ngày (YYYY-MM-DD theo giờ địa phương)
  const slotsByDate = useMemo(
    () => groupAvailableSlotsByDate(slotsData?.availableSlots || []),
    [slotsData]
  )

  const effectiveDuration =
    slotsData?.durationMinutes || selectedServiceDuration || 60

  const availableDateKeys = useMemo(() => {
    return Object.keys(slotsByDate)
      .sort()
      .filter(
        (key) =>
          computeStartTimesForRanges(
            slotsByDate[key],
            effectiveDuration,
            nowTimestamp
          ).length > 0
      )
  }, [slotsByDate, effectiveDuration, nowTimestamp])

  // Sinh các mốc giờ bắt đầu hợp lệ cho ngày đang chọn từ khoảng rảnh thật của NCC
  const availableTimesForSelectedDate = useMemo(() => {
    if (!watchDate || !slotsByDate[watchDate] || !selectedService) return []
    return computeStartTimesForRanges(
      slotsByDate[watchDate],
      effectiveDuration,
      nowTimestamp
    )
  }, [watchDate, slotsByDate, selectedService, effectiveDuration, nowTimestamp])

  // Chuỗi tóm tắt khoảng giờ rảnh gốc của NCC trong ngày đang chọn
  const selectedDateRangesText = useMemo(() => {
    if (!watchDate || !slotsByDate[watchDate]?.length) return ''
    return [...slotsByDate[watchDate]]
      .sort(
        (a, b) =>
          new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
      )
      .map((range) => {
        const startStr = formatTime24h(range.startsAt)
        const endStr = formatTime24h(range.endsAt)
        return startStr && endStr ? `${startStr} – ${endStr}` : ''
      })
      .filter(Boolean)
      .join(', ')
  }, [watchDate, slotsByDate])

  const timeSelectOptions = slotsError
    ? FALLBACK_TIME_SLOTS_24H
    : availableTimesForSelectedDate
  const isTimeSelectDisabled =
    isLoadingSlots || (!slotsError && timeSelectOptions.length === 0)

  const handleBookingDateChange = (nextDate) => {
    const prevDate = getValues('bookingDate')
    clearErrors('bookingDate')
    setValue('bookingDate', nextDate, {
      shouldValidate: true,
      shouldTouch: true,
    })
    if (nextDate !== prevDate) {
      if (slotsError) {
        if (getValues('bookingTime')) {
          trigger('bookingTime')
        }
      } else {
        setValue('bookingTime', '', { shouldValidate: false })
        clearErrors('bookingTime')
      }
    }
  }

  const handleBookingTimeChange = (nextTime) => {
    clearErrors('bookingTime')
    setValue('bookingTime', nextTime, {
      shouldValidate: true,
      shouldTouch: true,
    })
  }

  useEffect(() => {
    if (queryDate) setValue('bookingDate', queryDate)
    if (queryTime) setValue('bookingTime', queryTime)
  }, [queryDate, queryTime, setValue])

  const appointmentRange = useMemo(() => {
    if (!watchDate || !watchTime || !selectedService) return null
    try {
      const start = new Date(`${watchDate}T${watchTime}:00`)
      if (Number.isNaN(start.getTime())) return null
      const end = new Date(start.getTime() + effectiveDuration * 60 * 1000)
      return {
        startStr: `${formatTime24h(start)} ngày ${formatDateVi(toLocalDateKey(start))}`,
        endStr: formatTime24h(end),
      }
    } catch {
      return null
    }
  }, [watchDate, watchTime, selectedService, effectiveDuration])

  const pricing = useMemo(() => {
    const total = Number(
      slotsData?.basePriceVnd ?? selectedService?.basePriceVnd ?? 0
    )
    const deposit = Math.round((total * 30) / 100)
    const balance = total - deposit
    return { total, deposit, balance }
  }, [selectedService, slotsData])

  const onSubmit = async (values) => {
    const appointmentDate = new Date(`${values.bookingDate}T${values.bookingTime}:00`)
    const startsAtIso = appointmentDate.toISOString()

    const payload = {
      clientRequestKey: generateClientRequestKey(),
      providerId: Number(values.providerId),
      serviceId: Number(values.serviceId),
      startsAt: startsAtIso,
      ...(selectedAddressId != null
        ? { addressId: Number(selectedAddressId) }
        : {}),
      recipientName: values.recipientName.trim(),
      recipientPhone: values.recipientPhone.trim(),
      addressLine: values.addressLine.trim(),
      ward: values.ward?.trim() || undefined,
      city: values.city.trim(),
      addressInstructions: values.addressInstructions?.trim() || undefined,
      customerNote: values.customerNote?.trim() || undefined,
    }

    try {
      const response = await createBooking(payload)
      toast.success('Gửi yêu cầu đặt lịch dịch vụ thành công!')
      navigate(`/customer/bookings/${response.id}`, {
        state: { booking: response },
      })
    } catch (error) {
      const errorData = error.response?.data
      const message =
        errorData?.message ||
        'Không thể gửi đơn đặt lịch lúc này. Vui lòng thử lại.'
      toast.error(message)

      const fieldErrors = errorData?.fieldErrors
      if (
        fieldErrors &&
        typeof fieldErrors === 'object' &&
        Object.keys(fieldErrors).length > 0
      ) {
        Object.entries(fieldErrors).forEach(([field, msg]) => {
          setError(field, { type: 'server', message: msg })
        })
      }

      const normalizedMessage = (errorData?.message || '').toLowerCase()
      const isOverdueBalanceError =
        normalizedMessage.includes('quá hạn thanh toán 70%') ||
        normalizedMessage.includes('thanh toán 70%') ||
        normalizedMessage.includes('nợ quá hạn') ||
        normalizedMessage.includes('phần còn lại')

      if (
        error.response?.status === 400 &&
        errorData?.message &&
        !isOverdueBalanceError &&
        (!fieldErrors || Object.keys(fieldErrors).length === 0)
      ) {
        setError('bookingTime', { type: 'server', message: errorData.message })
      }
    }
  }

  if (isLoadingServices) {
    return (
      <div className="min-h-screen bg-neutral-50 py-10 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="max-w-7xl mx-auto flex items-center justify-center py-24 text-sm text-neutral-500 gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-primary-500" />
          <span>Đang tải danh sách dịch vụ khả dụng...</span>
        </div>
      </div>
    )
  }

  if (servicesError) {
    return (
      <div className="min-h-screen bg-neutral-50 py-10 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="max-w-xl mx-auto bg-white border border-neutral-200 rounded-md p-8 text-center space-y-4">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
          <p className="text-sm text-neutral-700">{servicesError}</p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setIsLoadingServices(true)
              setServicesReloadTick((prev) => prev + 1)
            }}
          >
            Thử lại
          </Button>
        </div>
      </div>
    )
  }

  if (!selectedService) {
    return (
      <div className="min-h-screen bg-neutral-50 py-10 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="max-w-2xl mx-auto bg-white border border-neutral-200 rounded-md">
          <EmptyState
            title="Chưa có dịch vụ nào khả dụng để đặt lịch"
            action={
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => navigate('/services')}
              >
                Khám phá dịch vụ
              </Button>
            }
          />
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-50 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto">
        <div className="mb-6">
          <Link
            to="/services"
            className="inline-flex items-center gap-1.5 text-xs text-neutral-500 hover:text-primary-600 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại danh sách dịch vụ</span>
          </Link>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink mt-2">
            Đặt lịch dịch vụ tại nhà
          </h1>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-6">
              {/* Bước 1: Chọn gói dịch vụ (chỉ hiện gói đang chọn + 1 ô tìm kiếm để đổi gói khác) */}
              <div className="bg-white p-6 rounded-md border border-neutral-200 shadow-xs space-y-4">
                <h2 className="font-display font-bold text-lg text-ink border-b border-neutral-100 pb-3">
                  Chọn gói dịch vụ
                </h2>

                {/* Gói dịch vụ đang chọn */}
                {(() => {
                  const selectedCover = selectedService.images?.[0]?.imageUrl
                  return (
                    <div className="flex gap-3.5 p-3.5 rounded-md border border-primary-500 bg-primary-50/40 ring-1 ring-primary-500 shadow-xs">
                      {selectedCover ? (
                        <img
                          src={selectedCover}
                          alt=""
                          className="w-16 h-16 rounded-md object-cover shrink-0 bg-neutral-100"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-md bg-primary-50 text-primary-600 flex items-center justify-center shrink-0">
                          <Wrench className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] font-semibold text-primary-600 uppercase truncate">
                            {selectedService.categoryName || 'Dịch vụ'}
                          </p>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Đang chọn
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-ink line-clamp-1 mt-0.5">
                          {selectedService.title}
                        </h3>
                        <p className="text-xs text-neutral-500 mt-0.5 truncate">
                          {selectedService.providerName || 'Nhà cung cấp'}
                        </p>
                        <p className="text-xs font-bold text-primary-600 mt-1 tabular-nums">
                          {formatVnd(selectedService.basePriceVnd)} ·{' '}
                          {selectedService.durationMinutes} phút
                        </p>
                      </div>
                    </div>
                  )
                })()}

                {/* Ô tìm kiếm để đổi sang gói dịch vụ khác */}
                <div className="space-y-2">
                  <Input
                    id="serviceSearchInput"
                    value={serviceQuery}
                    onChange={(e) => setServiceQuery(e.target.value)}
                    placeholder="Tìm gói dịch vụ khác theo tên, danh mục hoặc nhà cung cấp..."
                    leftIcon={<Search className="w-4 h-4" />}
                    rightIcon={
                      serviceQuery ? (
                        <button
                          type="button"
                          onClick={() => setServiceQuery('')}
                          aria-label="Xóa từ khóa tìm dịch vụ"
                          className="text-neutral-400 hover:text-ink cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      ) : null
                    }
                  />

                  {trimmedServiceQuery && (
                    <div className="border border-neutral-200 rounded-md divide-y divide-neutral-100 max-h-64 overflow-y-auto bg-white shadow-xs">
                      {isSearchingServices && matchingServices.length === 0 ? (
                        <div className="p-3.5 flex items-center gap-2 text-xs text-neutral-500">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-primary-500" />
                          <span>Đang tìm gói dịch vụ...</span>
                        </div>
                      ) : matchingServices.length === 0 ? (
                        <p className="p-3.5 text-xs text-neutral-500">
                          Không tìm thấy gói dịch vụ phù hợp với &ldquo;
                          {trimmedServiceQuery}&rdquo;.
                        </p>
                      ) : (
                        matchingServices.map((service) => {
                          const isCurrent =
                            Number(selectedService.id) === Number(service.id)
                          const coverImage = service.images?.[0]?.imageUrl
                          return (
                            <button
                              key={service.id}
                              type="button"
                              onClick={() =>
                                handleSelectSearchedService(service)
                              }
                              className={`w-full flex items-center gap-3 p-3 text-left transition-colors cursor-pointer ${
                                isCurrent
                                  ? 'bg-primary-50/40'
                                  : 'hover:bg-neutral-50'
                              }`}
                            >
                              {coverImage ? (
                                <img
                                  src={coverImage}
                                  alt=""
                                  className="w-11 h-11 rounded-md object-cover shrink-0 bg-neutral-100"
                                />
                              ) : (
                                <div className="w-11 h-11 rounded-md bg-primary-50 text-primary-600 flex items-center justify-center shrink-0">
                                  <Wrench className="w-4 h-4" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-ink line-clamp-1">
                                  {service.title}
                                </p>
                                <p className="text-[11px] text-neutral-500 truncate mt-0.5">
                                  {service.categoryName || 'Dịch vụ'} ·{' '}
                                  {service.providerName || 'Nhà cung cấp'}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-xs font-bold text-primary-600 tabular-nums">
                                  {formatVnd(service.basePriceVnd)}
                                </p>
                                <p className="text-[11px] text-neutral-500 tabular-nums">
                                  {service.durationMinutes} phút
                                </p>
                              </div>
                            </button>
                          )
                        })
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Bước 2: Chọn Ngày & Giờ hẹn theo lịch rảnh thật (UC38) */}
              <div className="bg-white p-6 rounded-md border border-neutral-200 shadow-xs space-y-5">
                <h2 className="font-display font-bold text-lg text-ink border-b border-neutral-100 pb-3">
                  Chọn ngày & khung giờ hẹn
                </h2>

                {isLoadingSlots ? (
                  <div className="flex items-center gap-2 text-xs text-neutral-500 py-2">
                    <Loader2
                      className="w-4 h-4 animate-spin text-primary-500"
                      aria-hidden="true"
                    />
                    <span>Đang kiểm tra lịch rảnh của nhà cung cấp...</span>
                  </div>
                ) : slotsError ? (
                  <p className="text-xs text-amber-700">{slotsError}</p>
                ) : availableDateKeys.length > 0 ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <span className="block text-xs font-medium text-neutral-600">
                        Ngày có lịch rảnh
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {availableDateKeys.map((dateKey) => {
                          const isSelected = watchDate === dateKey
                          return (
                            <button
                              key={dateKey}
                              type="button"
                              onClick={() => handleBookingDateChange(dateKey)}
                              aria-pressed={isSelected}
                              className={`h-9 px-3 rounded-md text-xs font-medium border transition-colors cursor-pointer tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 ${
                                isSelected
                                  ? 'bg-primary-500 border-primary-500 text-white font-semibold'
                                  : 'bg-white border-neutral-200 text-ink hover:border-primary-300 hover:bg-neutral-50'
                              }`}
                            >
                              {formatDateShortVi(dateKey)}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {selectedDateRangesText && (
                      <p className="text-xs text-neutral-600 tabular-nums">
                        Lịch rảnh ngày{' '}
                        <strong className="font-semibold text-ink">
                          {formatDateVi(watchDate)}
                        </strong>
                        : {selectedDateRangesText}
                      </p>
                    )}

                    {availableTimesForSelectedDate.length > 0 ? (
                      <div className="space-y-1.5">
                        <span className="block text-xs font-medium text-neutral-600">
                          Khung giờ rảnh khả dụng
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {availableTimesForSelectedDate.map((slot) => {
                            const isSelected = watchTime === slot
                            return (
                              <button
                                key={slot}
                                type="button"
                                onClick={() => handleBookingTimeChange(slot)}
                                aria-pressed={isSelected}
                                className={`h-9 px-3 text-center rounded-md text-xs font-medium border transition-colors cursor-pointer tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 ${
                                  isSelected
                                    ? 'bg-primary-500 border-primary-500 text-white font-semibold shadow-xs'
                                    : 'bg-white border-neutral-200 text-ink hover:border-primary-300 hover:bg-neutral-50'
                                }`}
                              >
                                {slot}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ) : (
                      watchDate && (
                        <p className="text-xs text-neutral-500">
                          Không có khung giờ rảnh khả dụng trong ngày{' '}
                          <span className="font-medium text-neutral-700 tabular-nums">
                            {formatDateVi(watchDate)}
                          </span>
                          . Vui lòng chọn ngày có lịch rảnh khác.
                        </p>
                      )
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-neutral-500">
                    Nhà cung cấp hiện chưa mở khung giờ rảnh phù hợp trong thời gian tới.
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-neutral-100">
                  <FormField
                    label="Ngày thực hiện"
                    htmlFor="bookingDate"
                    required
                    error={errors.bookingDate?.message}
                  >
                    <DateInputVi
                      id="bookingDate"
                      value={watchDate || ''}
                      min={todayStr}
                      highlightedDates={availableDateKeys}
                      hasError={Boolean(errors.bookingDate)}
                      onChange={handleBookingDateChange}
                      onBlur={() => trigger('bookingDate')}
                    />
                  </FormField>

                  <FormField
                    label="Khung giờ hẹn"
                    htmlFor="bookingTime"
                    required
                    error={errors.bookingTime?.message}
                  >
                    <TimeSelect24h
                      id="bookingTime"
                      value={watchTime || ''}
                      options={timeSelectOptions}
                      hasError={Boolean(errors.bookingTime)}
                      disabled={isTimeSelectDisabled}
                      onChange={handleBookingTimeChange}
                      onBlur={() => trigger('bookingTime')}
                    />
                  </FormField>
                </div>
              </div>

              {/* Bước 3: Địa chỉ & Người nhận */}
              <div className="bg-white p-6 rounded-md border border-neutral-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-3 border-b border-neutral-100 pb-3">
                  <h2 className="font-display font-bold text-lg text-ink">
                    Địa chỉ & Thông tin liên hệ
                  </h2>
                  {!isLoadingAddresses && savedAddresses.length === 0 && (
                    <Link
                      to="/customer/addresses"
                      className="text-xs font-medium text-primary-600 hover:text-primary-700 hover:underline shrink-0"
                    >
                      Lưu địa chỉ trong sổ địa chỉ
                    </Link>
                  )}
                </div>

                {savedAddresses.length > 0 && (
                  <div className="space-y-2.5 pb-4 border-b border-neutral-100">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-neutral-600">
                        Chọn từ sổ địa chỉ
                      </span>
                      <Link
                        to="/customer/addresses"
                        className="text-xs font-medium text-primary-600 hover:text-primary-700 hover:underline shrink-0"
                      >
                        Quản lý sổ địa chỉ
                      </Link>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {savedAddresses.map((addr) => {
                        const isSelected =
                          Number(selectedAddressId) === Number(addr.id)
                        const fullAddress = [
                          addr.addressLine,
                          addr.ward,
                          addr.city,
                        ]
                          .filter(Boolean)
                          .join(', ')

                        return (
                          <button
                            key={addr.id}
                            type="button"
                            onClick={() => handleSelectSavedAddress(addr)}
                            aria-pressed={isSelected}
                            className={`p-3 text-left rounded-md border transition-colors cursor-pointer space-y-1 outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20 ${
                              isSelected
                                ? 'border-primary-500 bg-primary-50/40 ring-1 ring-primary-500'
                                : 'border-neutral-200 bg-white hover:border-neutral-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <span className="text-xs font-semibold text-ink truncate">
                                {addr.label}
                              </span>
                              {addr.isDefault && (
                                <StatusText
                                  icon={Star}
                                  label="Mặc định"
                                  tone="primary"
                                />
                              )}
                            </div>
                            <p className="text-xs text-neutral-700 truncate">
                              {addr.recipientName} ·{' '}
                              <span className="tabular-nums">
                                {addr.recipientPhone}
                              </span>
                            </p>
                            <p className="text-xs text-neutral-500 truncate">
                              {fullAddress}
                            </p>
                          </button>
                        )
                      })}

                      <button
                        type="button"
                        onClick={handleSwitchToManualAddress}
                        aria-pressed={selectedAddressId === null}
                        className={`p-3 text-left rounded-md border border-dashed transition-colors cursor-pointer flex items-center gap-2 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20 ${
                          selectedAddressId === null
                            ? 'border-primary-500 bg-primary-50/40 text-primary-700 ring-1 ring-primary-500'
                            : 'border-neutral-300 bg-white text-neutral-600 hover:border-neutral-400 hover:text-ink'
                        }`}
                      >
                        <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Nhập địa chỉ khác</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    label="Họ và tên người nhận"
                    htmlFor="recipientName"
                    required
                    error={errors.recipientName?.message}
                  >
                    <Input
                      {...register('recipientName', {
                        onChange: handleAddressFieldManualChange,
                      })}
                      id="recipientName"
                      autoComplete="name"
                      placeholder="Nguyễn Văn An"
                      leftIcon={<User className="w-4 h-4" aria-hidden="true" />}
                    />
                  </FormField>

                  <FormField
                    label="Số điện thoại người nhận"
                    htmlFor="recipientPhone"
                    required
                    error={errors.recipientPhone?.message}
                  >
                    <Input
                      {...register('recipientPhone', {
                        onChange: handleAddressFieldManualChange,
                      })}
                      id="recipientPhone"
                      type="tel"
                      autoComplete="tel"
                      leftIcon={<Phone className="w-4 h-4" aria-hidden="true" />}
                    />
                  </FormField>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    label="Tỉnh / Thành phố"
                    htmlFor="city"
                    required
                    error={errors.city?.message}
                  >
                    <Input
                      {...register('city', {
                        onChange: handleAddressFieldManualChange,
                      })}
                      id="city"
                      placeholder="Hà Nội"
                      leftIcon={<MapPin className="w-4 h-4" aria-hidden="true" />}
                    />
                  </FormField>

                  <FormField
                    label="Phường / Xã"
                    htmlFor="ward"
                    error={errors.ward?.message}
                  >
                    <Input
                      {...register('ward', {
                        onChange: handleAddressFieldManualChange,
                      })}
                      id="ward"
                      placeholder="Dịch Vọng"
                    />
                  </FormField>
                </div>

                <FormField
                  label="Địa chỉ chi tiết"
                  htmlFor="addressLine"
                  required
                  error={errors.addressLine?.message}
                >
                  <Input
                    {...register('addressLine', {
                      onChange: handleAddressFieldManualChange,
                    })}
                    id="addressLine"
                    placeholder="Số nhà, ngõ, tên đường"
                  />
                </FormField>

                <FormField
                  label="Chỉ dẫn đường đi"
                  htmlFor="addressInstructions"
                  error={errors.addressInstructions?.message}
                >
                  <Input
                    {...register('addressInstructions', {
                      onChange: handleAddressFieldManualChange,
                    })}
                    id="addressInstructions"
                    placeholder="Ví dụ: Gửi xe tầng hầm B1, bấm chuông phòng 1204"
                  />
                </FormField>

                <FormField
                  label="Ghi chú cho thợ"
                  htmlFor="customerNote"
                  error={errors.customerNote?.message}
                >
                  <textarea
                    {...register('customerNote')}
                    id="customerNote"
                    rows={2}
                    placeholder="Ghi chú thêm về thiết bị hoặc yêu cầu đặc biệt..."
                    className="w-full rounded-md border border-neutral-300 px-3.5 py-2.5 text-sm font-sans text-ink outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20"
                  />
                </FormField>
              </div>
            </div>

            {/* Cột phải: Tóm tắt đơn */}
            <div className="lg:col-span-5 sticky top-20 space-y-4">
              <div className="bg-white p-6 rounded-md border border-neutral-200 shadow-xs space-y-5">
                <h3 className="font-display font-bold text-lg text-ink border-b border-neutral-100 pb-3">
                  Tóm tắt đơn đặt lịch
                </h3>

                <div className="space-y-1">
                  <span className="text-[11px] font-semibold text-primary-600 uppercase">
                    {selectedService.categoryName || 'Dịch vụ'}
                  </span>
                  <h4 className="font-semibold text-ink text-sm leading-snug">
                    {selectedService.title}
                  </h4>
                  <p className="text-xs text-neutral-500">
                    Thực hiện:{' '}
                    <strong className="text-ink">
                      {slotsData?.provider?.businessName ||
                        selectedService.providerName ||
                        'Nhà cung cấp'}
                    </strong>
                  </p>
                  <p className="text-xs text-neutral-400 tabular-nums">
                    Thời lượng dự kiến: {effectiveDuration} phút
                  </p>
                </div>

                {appointmentRange && (
                  <div className="border-t border-neutral-100 pt-4 text-xs space-y-1.5">
                    <div className="flex items-center gap-1.5 text-neutral-700">
                      <Clock
                        className="w-3.5 h-3.5 text-primary-500 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="text-neutral-500">Bắt đầu:</span>
                      <strong className="text-ink tabular-nums">
                        {appointmentRange.startStr}
                      </strong>
                    </div>
                    <div className="flex items-center gap-1.5 text-neutral-700 pl-5">
                      <span className="text-neutral-500">Dự kiến xong:</span>
                      <strong className="text-ink tabular-nums">
                        {appointmentRange.endStr}
                      </strong>
                    </div>
                  </div>
                )}

                <div className="border-t border-neutral-100 pt-4 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between text-neutral-600">
                    <span>Tổng giá dịch vụ</span>
                    <span className="font-semibold text-ink text-base tabular-nums">
                      {formatVnd(pricing.total)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-neutral-600">
                    <span className="flex items-center gap-1">
                      <span>Tiền cọc giữ lịch</span>
                      <Info className="w-3.5 h-3.5 text-neutral-400" />
                    </span>
                    <span className="font-bold text-amber-600 tabular-nums">
                      {formatVnd(pricing.deposit)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-neutral-600">
                    <span>Phần còn lại khi hoàn thành</span>
                    <span className="font-semibold text-ink tabular-nums">
                      {formatVnd(pricing.balance)}
                    </span>
                  </div>
                </div>

                <div className="border-t border-neutral-100 pt-4 text-xs text-neutral-500 leading-relaxed space-y-1">
                  <p className="font-medium text-neutral-700">
                    Chính sách đặt cọc
                  </p>
                  <p>
                    • Sau khi nhà cung cấp chấp nhận đơn, đặt cọc 30% (
                    <span className="tabular-nums">{formatVnd(pricing.deposit)}</span>).
                  </p>
                  <p>• Nhà cung cấp từ chối hoặc hủy đơn: hoàn 100% tiền cọc.</p>
                  <p>• Khách hủy trước giờ hẹn từ 30 phút: hoàn 50% tiền cọc.</p>
                </div>

                <div className="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    fullWidth
                    isLoading={isSubmitting}
                  >
                    Xác nhận & Gửi yêu cầu đặt lịch
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

export default CreateBookingPage
