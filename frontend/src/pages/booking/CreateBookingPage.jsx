import { useCallback, useState, useMemo, useEffect } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  Clock,
  MapPin,
  User,
  Phone,
  ArrowLeft,
  Loader2,
  AlertCircle,
  AlertTriangle,
  Plus,
  Star,
  Search,
  X,
  ShieldCheck,
  CreditCard,
  RotateCcw,
  CheckCircle2,
} from 'lucide-react'

import {
  searchCustomerServices,
  getCustomerServiceDetail,
  getCustomerServiceAvailableSlots,
  formatDurationVi,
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
import {
  SpotlightCard,
  AnimatedCheckmark,
  CountUpVnd,
} from '../../components/motion/MotionPrimitives'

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

const getCurrentTimestampMs = () => Date.now()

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

const normalizeCityKey = (value) => {
  if (!value) return ''
  const stripped = String(value)
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\b(tp\.?|thanh pho|tinh)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  if (stripped === 'hcm' || stripped === 'tphcm' || stripped === 'sai gon') {
    return 'ho chi minh'
  }
  if (stripped === 'hn') {
    return 'ha noi'
  }
  if (stripped === 'dn') {
    return 'da nang'
  }
  return stripped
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
  const [isServicePickerOpen, setIsServicePickerOpen] = useState(
    () => !queryServiceId
  )
  const [prevQueryServiceId, setPrevQueryServiceId] = useState(queryServiceId)
  if (queryServiceId !== prevQueryServiceId) {
    setPrevQueryServiceId(queryServiceId)
    setSelectedServiceId(queryServiceId)
    setIsServicePickerOpen(!queryServiceId)
  }

  const [serviceSearch, setServiceSearch] = useState('')
  const [selectedServiceCategory, setSelectedServiceCategory] = useState('')
  const [isLoadingServices, setIsLoadingServices] = useState(true)
  const [servicesError, setServicesError] = useState('')
  const [servicesReloadTick, setServicesReloadTick] = useState(0)

  const [slotsState, setSlotsState] = useState({
    serviceId: null,
    data: null,
    error: '',
  })
  const [nowTimestamp, setNowTimestamp] = useState(() => Date.now())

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
  const watchRecipientName = useWatch({ control, name: 'recipientName' })
  const watchRecipientPhone = useWatch({ control, name: 'recipientPhone' })
  const watchCity = useWatch({ control, name: 'city' })
  const watchAddressLine = useWatch({ control, name: 'addressLine' })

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
          const hasMatchingQuery = Boolean(
            queryServiceId &&
              list.some((s) => Number(s.id) === Number(queryServiceId))
          )
          setSelectedServiceId((prev) => {
            if (prev && list.some((s) => Number(s.id) === Number(prev))) {
              return prev
            }
            return list[0].id
          })
          setIsServicePickerOpen(!hasMatchingQuery)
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

  const serviceCategories = useMemo(() => {
    const names = new Set()
    services.forEach((s) => {
      const catName = (s.categoryName || '').trim()
      if (catName) names.add(catName)
    })
    return Array.from(names)
  }, [services])

  const filteredServices = useMemo(() => {
    const kw = serviceSearch.trim().toLowerCase()
    return services.filter((s) => {
      const matchesCat =
        !selectedServiceCategory ||
        (s.categoryName || '').trim() === selectedServiceCategory
      if (!matchesCat) return false
      if (!kw) return true
      return (
        (s.title || '').toLowerCase().includes(kw) ||
        (s.providerName || '').toLowerCase().includes(kw) ||
        (s.categoryName || '').toLowerCase().includes(kw)
      )
    })
  }, [services, serviceSearch, selectedServiceCategory])

  const hasAddressFieldError = ADDRESS_FORM_FIELDS.some((field) =>
    Boolean(errors[field])
  )
  const hasSavedAddresses = savedAddresses.length > 0
  const showManualAddressFields =
    !hasSavedAddresses || selectedAddressId === null || hasAddressFieldError

  const activeServiceId = selectedService?.id ?? null
  const selectedServiceDuration = selectedService?.durationMinutes || 60

  // Đồng bộ serviceId và providerId vào form khi chọn dịch vụ
  useEffect(() => {
    if (!selectedService) return
    setValue('serviceId', selectedService.id)
    setValue('providerId', selectedService.providerId)
  }, [selectedService, setValue])

  const syncSelectionWithFreshSlots = useCallback(
    (data, freshNow, { forceOverrideQueryDate = false } = {}) => {
      const grouped = groupAvailableSlotsByDate(data?.availableSlots || [])
      const allDateKeys = Object.keys(grouped).sort()
      const duration = data?.durationMinutes || selectedServiceDuration || 60
      const bookableDateKeys = allDateKeys.filter(
        (key) =>
          computeStartTimesForRanges(grouped[key], duration, freshNow).length > 0
      )
      const currentFormDate = getValues('bookingDate')
      const currentFormTime = getValues('bookingTime')

      if (!forceOverrideQueryDate) {
        if (queryDate && bookableDateKeys.includes(queryDate)) {
          return
        }
        if (bookableDateKeys.length > 0 && !bookableDateKeys.includes(currentFormDate)) {
          setValue('bookingDate', bookableDateKeys[0], {
            shouldValidate: false,
          })
          setValue('bookingTime', '', { shouldValidate: false })
          clearErrors(['bookingDate', 'bookingTime'])
        } else if (bookableDateKeys.length === 0 && allDateKeys.length > 0 && !queryDate) {
          if (!allDateKeys.includes(currentFormDate)) {
            setValue('bookingDate', allDateKeys[0], { shouldValidate: false })
            setValue('bookingTime', '', { shouldValidate: false })
            clearErrors(['bookingDate', 'bookingTime'])
          }
        }
        return
      }

      if (!bookableDateKeys.includes(currentFormDate)) {
        if (bookableDateKeys.length > 0) {
          setValue('bookingDate', bookableDateKeys[0], { shouldValidate: false })
        }
        setValue('bookingTime', '', { shouldValidate: false })
        clearErrors('bookingDate')
        return
      }

      const validTimes = computeStartTimesForRanges(
        grouped[currentFormDate] || [],
        duration,
        freshNow
      )
      if (!validTimes.includes(currentFormTime)) {
        setValue('bookingTime', '', { shouldValidate: false })
      }
    },
    [selectedServiceDuration, queryDate, getValues, setValue, clearErrors]
  )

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
        syncSelectionWithFreshSlots(data, Date.now(), {
          forceOverrideQueryDate: false,
        })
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
  }, [activeServiceId, syncSelectionWithFreshSlots])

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
      const startTimeStr = formatTime24h(start)
      const endTimeStr = formatTime24h(end)
      const dateStr = formatDateVi(toLocalDateKey(start))
      return {
        startTimeStr,
        endTimeStr,
        dateStr,
        timeRangeStr: `${startTimeStr} – ${endTimeStr}`,
        durationLabel: formatDurationVi(effectiveDuration) || `${effectiveDuration} phút`,
        startStr: `${startTimeStr} – ${endTimeStr} ngày ${dateStr}`,
        endStr: endTimeStr,
      }
    } catch {
      return null
    }
  }, [watchDate, watchTime, selectedService, effectiveDuration])

  const providerCity = useMemo(
    () =>
      (slotsData?.provider?.city || selectedService?.providerCity || '').trim(),
    [slotsData, selectedService]
  )

  const isCityMismatch = useMemo(() => {
    const enteredCity = (watchCity || '').trim()
    if (!providerCity || !enteredCity) return false
    return normalizeCityKey(providerCity) !== normalizeCityKey(enteredCity)
  }, [providerCity, watchCity])

  const matchingSavedAddress = useMemo(() => {
    if (!providerCity || savedAddresses.length === 0) return null
    const targetKey = normalizeCityKey(providerCity)
    return (
      savedAddresses.find(
        (addr) => normalizeCityKey(addr.city) === targetKey
      ) || null
    )
  }, [providerCity, savedAddresses])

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
      const hasAddressFieldErrors =
        fieldErrors &&
        typeof fieldErrors === 'object' &&
        ADDRESS_FORM_FIELDS.some((field) => Boolean(fieldErrors[field]))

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

      const status = error.response?.status
      let refreshedSlots = false

      if (
        (status === 400 || status === 409) &&
        !isOverdueBalanceError &&
        !hasAddressFieldErrors &&
        activeServiceId
      ) {
        const freshNow = getCurrentTimestampMs()
        setNowTimestamp(freshNow)
        try {
          const freshData = await getCustomerServiceAvailableSlots(activeServiceId)
          setSlotsState({
            serviceId: activeServiceId,
            data: freshData || null,
            error: '',
          })
          syncSelectionWithFreshSlots(freshData, freshNow, {
            forceOverrideQueryDate: true,
          })
          refreshedSlots = true
        } catch {
          // Bỏ qua nếu không thể tải lại lịch rảnh ngay lúc này
        }
      }

      if (
        (status === 400 || status === 409) &&
        errorData?.message &&
        !isOverdueBalanceError &&
        !hasAddressFieldErrors
      ) {
        setError('bookingTime', {
          type: 'server',
          message: refreshedSlots
            ? `${errorData.message} — Lịch rảnh đã được tự động cập nhật, vui lòng chọn lại khung giờ còn trống.`
            : errorData.message,
        })
      }
    }
  }

  if (isLoadingServices) {
    return (
      <div className="flex-1 py-10 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="max-w-7xl mx-auto flex items-center justify-center py-24 text-sm text-neutral-500 gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-primary-600" />
          <span>Đang tải danh sách dịch vụ khả dụng...</span>
        </div>
      </div>
    )
  }

  if (servicesError) {
    return (
      <div className="flex-1 py-14 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="nestify-card nestify-section-enter max-w-xl mx-auto p-8 text-center space-y-4">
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
      <div className="flex-1 py-14 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="nestify-card nestify-section-enter max-w-2xl mx-auto">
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

  const step1Done = Boolean(selectedService)
  const step2Done = Boolean(watchDate && watchTime)
  const step3Done = Boolean(
    selectedAddressId != null ||
      (watchRecipientName?.trim() &&
        watchRecipientPhone?.trim() &&
        watchCity?.trim() &&
        watchAddressLine?.trim())
  )
  const bookingSteps = [
    { num: '01', label: 'Gói dịch vụ', done: step1Done },
    { num: '02', label: 'Thời gian hẹn', done: step2Done },
    { num: '03', label: 'Địa chỉ & Liên hệ', done: step3Done },
  ]
  const stepProgressRatio =
    step1Done && step2Done && step3Done
      ? 1
      : step1Done && step2Done
        ? 0.5
        : step1Done
          ? 0.15
          : 0

  return (
    <div className="flex-1 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto">
        <div className="mb-6 nestify-section-enter flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div>
            <Link
              to="/services"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-primary-600 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Quay lại danh sách dịch vụ</span>
            </Link>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-[-0.02em] text-ink mt-2">
              Đặt lịch dịch vụ tại nhà
            </h1>
          </div>

          {/* 3-Step Live Architectural Progress Rail */}
          <div
            aria-label="Tiến trình hoàn tất đơn đặt lịch"
            className="nestify-card px-4 py-3 sm:px-5 lg:min-w-[460px]"
          >
            <div className="relative">
              <div
                aria-hidden="true"
                className="hidden sm:block absolute top-[13px] left-[14%] right-[14%] h-[2px] bg-[#e2ecf9]"
              >
                <div
                  className="nestify-line-fill h-full w-full bg-primary-600"
                  style={{ transform: `scaleX(${stepProgressRatio})` }}
                />
              </div>
              <ol className="relative z-10 grid grid-cols-3 gap-2">
                {bookingSteps.map((step) => (
                  <li
                    key={step.num}
                    className="flex items-center sm:flex-col sm:items-center gap-2 sm:gap-1 text-left sm:text-center"
                  >
                    {step.done ? (
                      <AnimatedCheckmark
                        size={26}
                        strokeColor="#059669"
                        bgClass="bg-emerald-50 border border-emerald-300"
                      />
                    ) : (
                      <span className="flex h-[26px] w-[26px] items-center justify-center rounded-[5px] border border-[#d0dff4] bg-white text-[11px] font-bold text-primary-700 tabular-nums shrink-0">
                        {step.num}
                      </span>
                    )}
                    <span
                      className={`text-[11px] leading-tight whitespace-nowrap ${
                        step.done
                          ? 'font-semibold text-ink'
                          : 'font-medium text-neutral-500'
                      }`}
                    >
                      {step.label}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-6 nestify-section-enter">
              {/* Bước 1: Chọn gói dịch vụ */}
              <div className="nestify-card p-6 sm:p-7 space-y-4">
                <div className="flex items-center justify-between gap-3 border-b border-[#edf3fc] pb-3.5">
                  <div className="flex items-center gap-3">
                    <span className="nestify-icon-tile flex h-8 w-8 items-center justify-center text-xs font-bold tabular-nums">
                      01
                    </span>
                    <h2 className="font-display font-bold text-lg text-ink">
                      Gói dịch vụ
                    </h2>
                  </div>
                  {services.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setIsServicePickerOpen((prev) => !prev)}
                      aria-expanded={isServicePickerOpen}
                      className="text-xs font-semibold text-primary-600 hover:text-primary-700 hover:underline shrink-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 rounded"
                    >
                      {isServicePickerOpen ? 'Thu gọn' : 'Đổi dịch vụ'}
                    </button>
                  )}
                </div>

                {!isServicePickerOpen ? (
                  <p className="text-sm text-neutral-600 leading-snug break-words">
                    Đang chọn:{' '}
                    <strong className="font-semibold text-ink">
                      {selectedService.title}
                    </strong>
                  </p>
                ) : (
                  <div className="nestify-panel-switch space-y-3">
                    <div className="relative">
                      <Search
                        className="w-4 h-4 text-neutral-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={serviceSearch}
                        onChange={(e) => setServiceSearch(e.target.value)}
                        placeholder="Tìm theo tên dịch vụ hoặc nhà cung cấp..."
                        aria-label="Tìm theo tên dịch vụ hoặc nhà cung cấp"
                        className="w-full h-10 rounded-[6px] border border-[#dce7f5] bg-white pl-9 pr-8 text-sm text-ink placeholder:text-neutral-400 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20"
                      />
                      {serviceSearch && (
                        <button
                          type="button"
                          onClick={() => setServiceSearch('')}
                          aria-label="Xóa từ khóa tìm dịch vụ"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-ink cursor-pointer p-0.5"
                        >
                          <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {serviceCategories.length > 1 && (
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedServiceCategory('')}
                          aria-pressed={selectedServiceCategory === ''}
                          className={`h-8 px-3 rounded-[6px] text-xs font-medium border transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 ${
                            selectedServiceCategory === ''
                              ? 'bg-primary-600 border-primary-600 text-white font-semibold'
                              : 'bg-white border-[#dce7f5] text-neutral-700 hover:border-primary-300'
                          }`}
                        >
                          Tất cả
                        </button>
                        {serviceCategories.map((catName) => {
                          const isActive = selectedServiceCategory === catName
                          return (
                            <button
                              key={catName}
                              type="button"
                              onClick={() =>
                                setSelectedServiceCategory(
                                  isActive ? '' : catName
                                )
                              }
                              aria-pressed={isActive}
                              className={`h-8 px-3 rounded-[6px] text-xs font-medium border transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 ${
                                isActive
                                  ? 'bg-primary-600 border-primary-600 text-white font-semibold'
                                  : 'bg-white border-[#dce7f5] text-neutral-700 hover:border-primary-300'
                              }`}
                            >
                              {catName}
                            </button>
                          )
                        })}
                      </div>
                    )}

                    {filteredServices.length > 0 ? (
                      <div
                        className={`divide-y divide-[#edf3fc] border border-[#dce7f5] rounded-[6px] overflow-hidden ${
                          filteredServices.length > 5
                            ? 'max-h-80 overflow-y-auto overscroll-contain'
                            : ''
                        }`}
                      >
                        {filteredServices.map((service) => {
                          const isSelected =
                            Number(selectedService.id) === Number(service.id)
                          const coverImage =
                            service.thumbnailUrl || service.images?.[0]?.imageUrl
                          return (
                            <button
                              key={service.id}
                              type="button"
                              onClick={() => {
                                setSelectedServiceId(service.id)
                                setValue('bookingTime', '')
                                setIsServicePickerOpen(false)
                              }}
                              className={`w-full flex items-start gap-3 p-3.5 text-left transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500/30 ${
                                isSelected
                                  ? 'bg-[#f4f8ff]'
                                  : 'bg-white hover:bg-[#f8fbff]'
                              }`}
                            >
                              {coverImage && (
                                <img
                                  src={coverImage}
                                  alt=""
                                  className="w-12 h-12 rounded-[6px] object-cover shrink-0 bg-[#f4f8ff]"
                                />
                              )}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <p className="text-sm font-semibold text-ink leading-snug break-words">
                                  {service.title}
                                </p>
                                <p className="text-xs text-neutral-500 truncate">
                                  {service.providerName || 'Nhà cung cấp'}
                                  {service.categoryName
                                    ? ` · ${service.categoryName}`
                                    : ''}
                                </p>
                              </div>
                              <div className="shrink-0 text-right tabular-nums">
                                <p className="text-sm font-bold text-ink whitespace-nowrap">
                                  {formatVnd(service.basePriceVnd)}
                                </p>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="py-4 text-center space-y-1.5 border border-[#dce7f5] rounded-[6px]">
                        <p className="text-xs text-neutral-500">
                          Không tìm thấy gói dịch vụ phù hợp.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setServiceSearch('')
                            setSelectedServiceCategory('')
                          }}
                          className="text-xs font-medium text-primary-600 hover:underline cursor-pointer"
                        >
                          Xóa bộ lọc tìm kiếm
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Bước 2: Chọn Ngày & Giờ hẹn theo lịch rảnh thật (UC38) */}
              <div className="nestify-card p-6 sm:p-7 space-y-5">
                <div className="flex items-center gap-3 border-b border-[#edf3fc] pb-3.5">
                  <span className="nestify-icon-tile flex h-8 w-8 items-center justify-center text-xs font-bold tabular-nums">
                    02
                  </span>
                  <h2 className="font-display font-bold text-lg text-ink">
                    Chọn ngày & khung giờ hẹn
                  </h2>
                </div>

                {isLoadingSlots ? (
                  <div className="flex items-center gap-2 text-xs text-neutral-500 py-2">
                    <Loader2
                      className="w-4 h-4 animate-spin text-primary-600"
                      aria-hidden="true"
                    />
                    <span>Đang kiểm tra lịch rảnh của nhà cung cấp...</span>
                  </div>
                ) : slotsError ? (
                  <div className="space-y-3.5">
                    <p className="text-xs text-amber-700">{slotsError}</p>
                    <div className="space-y-2">
                      <span className="block text-xs font-semibold text-neutral-600">
                        Chọn khung giờ
                        {watchDate ? ` (${formatDateVi(watchDate)})` : ''}
                        <span
                          className="text-red-500 ml-1 font-semibold"
                          aria-hidden="true"
                        >
                          *
                        </span>
                      </span>
                      <div
                        key={watchDate || 'fallback'}
                        className={`nestify-slot-grid-enter grid grid-cols-4 sm:grid-cols-6 gap-1.5 p-2.5 rounded-[6px] border ${
                          errors.bookingTime
                            ? 'border-red-400 bg-red-50/40'
                            : 'border-[#e1ebf7] bg-[#f8fbff]'
                        }`}
                      >
                        {timeSelectOptions.map((timeStr) => {
                          const isTimeSelected = watchTime === timeStr
                          return (
                            <button
                              key={timeStr}
                              type="button"
                              aria-pressed={isTimeSelected}
                              onClick={() => handleBookingTimeChange(timeStr)}
                              className={`py-2 px-1 text-center rounded-[5px] text-xs font-semibold border transition-[border-color,background-color,color,transform] duration-150 active:scale-[0.97] cursor-pointer tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30 ${
                                isTimeSelected
                                  ? 'nestify-slot-selected bg-primary-600 border-primary-600 text-white shadow-[0_6px_14px_-6px_rgba(17,99,237,0.45)]'
                                  : 'bg-white border-[#dce7f5] text-ink hover:border-primary-300 hover:text-primary-700'
                              }`}
                            >
                              {timeStr}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                ) : availableDateKeys.length > 0 ? (
                  <div className="space-y-3.5">
                    <div className="space-y-2">
                      <span className="block text-xs font-semibold text-neutral-600">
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
                              className={`h-9 px-3.5 rounded-[6px] text-xs font-semibold border transition-[border-color,background-color,color,transform] duration-150 active:scale-[0.98] cursor-pointer tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-primary-500/25 ${
                                isSelected
                                  ? 'nestify-slot-selected bg-primary-600 border-primary-600 text-white shadow-[0_6px_14px_-6px_rgba(17,99,237,0.45)]'
                                  : 'bg-white border-[#dce7f5] text-ink hover:border-primary-300 hover:bg-[#f4f8ff]'
                              }`}
                            >
                              {formatDateShortVi(dateKey)}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {availableTimesForSelectedDate.length > 0 ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-neutral-600">
                            Chọn khung giờ
                            {watchDate ? ` (${formatDateVi(watchDate)})` : ''}
                            <span
                              className="text-red-500 ml-1 font-semibold"
                              aria-hidden="true"
                            >
                              *
                            </span>
                          </span>
                          {selectedDateRangesText && (
                            <span className="text-[11px] text-neutral-500 tabular-nums">
                              {selectedDateRangesText}
                            </span>
                          )}
                        </div>
                        <div
                          key={watchDate}
                          className={`nestify-slot-grid-enter grid grid-cols-4 sm:grid-cols-6 gap-1.5 p-2.5 rounded-[6px] border ${
                            errors.bookingTime
                              ? 'border-red-400 bg-red-50/40'
                              : 'border-[#e1ebf7] bg-[#f8fbff]'
                          }`}
                        >
                          {availableTimesForSelectedDate.map((timeStr) => {
                            const isTimeSelected = watchTime === timeStr
                            return (
                              <button
                                key={timeStr}
                                type="button"
                                aria-pressed={isTimeSelected}
                                onClick={() => handleBookingTimeChange(timeStr)}
                                className={`py-2 px-1 text-center rounded-[5px] text-xs font-semibold border transition-[border-color,background-color,color,transform] duration-150 active:scale-[0.97] cursor-pointer tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-primary-500/30 ${
                                  isTimeSelected
                                    ? 'nestify-slot-selected bg-primary-600 border-primary-600 text-white shadow-[0_6px_14px_-6px_rgba(17,99,237,0.45)]'
                                    : 'bg-white border-[#dce7f5] text-ink hover:border-primary-300 hover:text-primary-700'
                                }`}
                              >
                                {timeStr}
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

                {errors.bookingTime?.message && (
                  <p
                    id="bookingTime-error"
                    role="alert"
                    className="text-xs text-red-500 font-sans flex items-center gap-1.5 leading-tight"
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{errors.bookingTime.message}</span>
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#edf3fc]">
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
                </div>

                {appointmentRange && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-primary-200 bg-[#f4f8ff] px-3.5 py-2.5 text-xs">
                    <span className="inline-flex items-center gap-2 font-semibold text-primary-900 tabular-nums">
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-primary-600"
                        aria-hidden="true"
                      />
                      <span>
                        Khung giờ dự kiến: {appointmentRange.timeRangeStr} ·{' '}
                        {appointmentRange.dateStr}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-white/90 border border-primary-100 px-2 py-0.5 font-semibold text-primary-700 tabular-nums">
                      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {appointmentRange.durationLabel}
                    </span>
                  </div>
                )}
              </div>

              {/* Bước 3: Địa chỉ & Người nhận */}
              <div className="nestify-card p-6 sm:p-7 space-y-4">
                <div className="flex items-center justify-between gap-3 border-b border-[#edf3fc] pb-3.5">
                  <div className="flex items-center gap-3">
                    <span className="nestify-icon-tile flex h-8 w-8 items-center justify-center text-xs font-bold tabular-nums">
                      03
                    </span>
                    <h2 className="font-display font-bold text-lg text-ink">
                      Địa chỉ & Thông tin liên hệ
                    </h2>
                  </div>
                  {!isLoadingAddresses && savedAddresses.length === 0 && (
                    <Link
                      to="/customer/profile#addresses"
                      className="text-xs font-semibold text-primary-600 hover:text-primary-700 hover:underline shrink-0"
                    >
                      Lưu địa chỉ trong sổ địa chỉ
                    </Link>
                  )}
                </div>

                {isCityMismatch && (
                  <div
                    role="alert"
                    className="rounded-[8px] border border-amber-200 bg-amber-50/90 p-4 text-xs text-amber-950 space-y-2.5"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                        aria-hidden="true"
                      />
                      <div className="space-y-1 leading-relaxed">
                        <p className="font-semibold text-amber-950">
                          Địa chỉ đang nằm ngoài khu vực phục vụ của nhà cung cấp
                        </p>
                        <p className="text-amber-900/90">
                          Nhà cung cấp này phục vụ tại{' '}
                          <strong className="font-semibold text-amber-950">
                            {providerCity}
                          </strong>
                          , trong khi địa chỉ bạn chọn thuộc{' '}
                          <strong className="font-semibold text-amber-950">
                            {watchCity.trim()}
                          </strong>
                          . Vui lòng chọn địa chỉ tại {providerCity} để tránh đơn bị từ chối.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pl-6">
                      {matchingSavedAddress ? (
                        <button
                          type="button"
                          onClick={() => handleSelectSavedAddress(matchingSavedAddress)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-[6px] bg-amber-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-amber-700 cursor-pointer"
                        >
                          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Chọn địa chỉ tại {providerCity} ({matchingSavedAddress.label})
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAddressId(null)
                            setValue('city', providerCity, {
                              shouldValidate: true,
                              shouldDirty: true,
                            })
                          }}
                          className="inline-flex h-8 items-center gap-1.5 rounded-[6px] bg-amber-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-amber-700 cursor-pointer"
                        >
                          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Đổi khu vực sang {providerCity}</span>
                        </button>
                      )}
                      <Link
                        to={`/services?city=${encodeURIComponent(watchCity.trim())}`}
                        className="inline-flex h-8 items-center rounded-[6px] border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100/60"
                      >
                        Tìm dịch vụ tại {watchCity.trim()}
                      </Link>
                    </div>
                  </div>
                )}

                {savedAddresses.length > 0 && (
                  <div className="space-y-2.5 pb-4 border-b border-[#edf3fc]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-neutral-600">
                        Chọn từ sổ địa chỉ
                      </span>
                      <Link
                        to="/customer/profile#addresses"
                        className="text-xs font-semibold text-primary-600 hover:text-primary-700 hover:underline shrink-0"
                      >
                        Quản lý sổ địa chỉ
                      </Link>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {savedAddresses.map((addr) => {
                        const isSelected =
                          Number(selectedAddressId) === Number(addr.id)
                        const isOutsideProviderCity = Boolean(
                          providerCity &&
                            addr.city &&
                            normalizeCityKey(addr.city) !==
                              normalizeCityKey(providerCity)
                        )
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
                            className={`p-3.5 text-left rounded-[6px] border transition-[border-color,background-color,transform] duration-150 active:scale-[0.99] cursor-pointer space-y-1 outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20 ${
                              isSelected
                                ? isOutsideProviderCity
                                  ? 'nestify-slot-selected border-amber-500 bg-amber-50/70 ring-1 ring-amber-400/40'
                                  : 'nestify-slot-selected border-primary-600 bg-[#f4f8ff] ring-1 ring-primary-500/35'
                                : 'border-[#dce7f5] bg-white hover:border-primary-300 hover:bg-[#f8fbff]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <span className="text-xs font-bold text-ink truncate">
                                {addr.label}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {isOutsideProviderCity && (
                                  <span className="inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                    Khác khu vực
                                  </span>
                                )}
                                {addr.isDefault && (
                                  <StatusText
                                    icon={Star}
                                    label="Mặc định"
                                    tone="primary"
                                  />
                                )}
                              </div>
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
                            {addr.instructions && (
                              <p className="text-xs text-neutral-400 truncate">
                                {addr.instructions}
                              </p>
                            )}
                          </button>
                        )
                      })}

                      <button
                        type="button"
                        onClick={handleSwitchToManualAddress}
                        aria-pressed={selectedAddressId === null}
                        className={`p-3.5 text-left rounded-[6px] border border-dashed transition-colors duration-150 cursor-pointer flex items-center gap-2 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20 ${
                          selectedAddressId === null
                            ? 'border-primary-600 bg-[#f4f8ff] text-primary-700 ring-1 ring-primary-500/35'
                            : 'border-[#c8dbf5] bg-white text-neutral-600 hover:border-primary-400 hover:text-primary-700'
                        }`}
                      >
                        <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Nhập địa chỉ khác</span>
                      </button>
                    </div>
                  </div>
                )}

                {showManualAddressFields && (
                  <div className="nestify-panel-switch space-y-4">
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
                  </div>
                )}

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
                    className="w-full rounded-[6px] border border-[#dce7f5] px-3.5 py-2.5 text-sm font-sans text-ink outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20"
                  />
                </FormField>
              </div>
            </div>

            {/* Cột phải: Tóm tắt đơn */}
            <div className="lg:col-span-5 sticky top-20 space-y-4 nestify-section-enter" style={{ animationDelay: '75ms' }}>
              <SpotlightCard
                interactive={false}
                topAccent
                className="is-active p-6 sm:p-7 space-y-5"
              >
                <h3 className="font-display font-bold text-lg text-ink border-b border-[#edf3fc] pb-3.5">
                  Tóm tắt đơn đặt lịch
                </h3>

                <div className="space-y-1.5">
                  <span className="inline-block text-xs font-semibold text-primary-600">
                    {selectedService.categoryName || 'Dịch vụ'}
                  </span>
                  <h4 className="font-bold text-ink text-base leading-snug">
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
                </div>

                {appointmentRange && (
                  <div
                    key={appointmentRange.startStr}
                    className="nestify-value-tick border-t border-[#edf3fc] pt-4 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-neutral-700">
                      <span className="inline-flex items-center gap-1.5 text-neutral-500">
                        <Clock
                          className="w-3.5 h-3.5 text-primary-500 shrink-0"
                          aria-hidden="true"
                        />
                        Khung giờ hẹn
                      </span>
                      <strong className="text-primary-700 tabular-nums text-right">
                        {appointmentRange.timeRangeStr} · {appointmentRange.dateStr}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-neutral-600">
                      <span className="text-neutral-500">Thời lượng dự kiến</span>
                      <span className="font-semibold text-ink tabular-nums">
                        {appointmentRange.durationLabel}
                      </span>
                    </div>
                  </div>
                )}

                <div className="border-t border-[#edf3fc] pt-4 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-3 text-neutral-600">
                    <span>Tổng giá dịch vụ</span>
                    <CountUpVnd
                      value={pricing.total}
                      className="font-bold text-ink text-base whitespace-nowrap shrink-0"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 text-neutral-600">
                    <span>Tiền cọc giữ lịch (30%)</span>
                    <CountUpVnd
                      value={pricing.deposit}
                      className="font-semibold text-primary-700 whitespace-nowrap shrink-0"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 text-neutral-600">
                    <span>Phần còn lại khi hoàn thành</span>
                    <CountUpVnd
                      value={pricing.balance}
                      className="font-semibold text-ink whitespace-nowrap shrink-0"
                    />
                  </div>
                </div>

                {/* Khối Cam kết bảo vệ Nestify (Trust Box) ngay trên CTA chính */}
                <div className="rounded-[8px] border border-[#dce7f5] bg-[#f7faff] p-4 space-y-2.5 text-xs text-neutral-700">
                  <div className="flex items-center gap-2 font-bold text-primary-900">
                    <ShieldCheck
                      className="h-4 w-4 shrink-0 text-primary-600"
                      aria-hidden="true"
                    />
                    <span>Cam kết bảo vệ Nestify</span>
                  </div>
                  <ul className="space-y-2 leading-relaxed">
                    <li className="flex items-start gap-2">
                      <CreditCard
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-600"
                        aria-hidden="true"
                      />
                      <span>
                        Chỉ đặt cọc 30% (
                        <strong className="tabular-nums text-ink">
                          {formatVnd(pricing.deposit)}
                        </strong>
                        ) qua VNPay <strong>sau khi đối tác nhận đơn</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <RotateCcw
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>
                        Hủy trước <strong>24 giờ</strong> hoàn <strong>100%</strong> cọc; trước{' '}
                        <strong>4 giờ</strong> hoàn <strong>50%</strong> cọc; dưới{' '}
                        <strong>4 giờ</strong> không hoàn cọc. Hoàn{' '}
                        <strong>100%</strong> nếu đối tác hủy đơn.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>
                        Đối tác đã kiểm duyệt hồ sơ, lưu biên lai điện tử & hỗ trợ khiếu nại trực tiếp.
                      </span>
                    </li>
                  </ul>
                </div>

                <div className="pt-1">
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
              </SpotlightCard>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

export default CreateBookingPage
