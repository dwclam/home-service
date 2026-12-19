import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { X, Calendar, Clock, Save, Trash2 } from 'lucide-react'

import { providerAvailabilitySchema } from '../schemas'
import { AVAILABILITY_STATE } from '../../../constants/status'
import { FormField } from '../../../components/ui/FormField'
import { Input } from '../../../components/ui/Input'
import { Select } from '../../../components/ui/Select'
import { Button } from '../../../components/ui/Button'
import { toLocalDateInputValue } from '../../../lib/date'

const getTodayDateStr = () => toLocalDateInputValue(new Date())

const getTomorrowDateStr = () =>
  toLocalDateInputValue(new Date(Date.now() + 24 * 3600 * 1000))

const toLocalParts = (isoStr) => {
  if (!isoStr) {
    return {
      date: getTomorrowDateStr(),
      time: '08:00',
    }
  }
  const d = new Date(isoStr)
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const hours = String(d.getHours()).padStart(2, '0')
  const minutes = String(d.getMinutes()).padStart(2, '0')
  return {
    date: `${year}-${month}-${day}`,
    time: `${hours}:${minutes}`,
  }
}

export const AvailabilityFormModal = ({
  isOpen,
  onClose,
  onSubmitSlot,
  onDeleteSlot,
  initialSlot = null,
  presetDraft = null,
}) => {
  const isEditing = Boolean(initialSlot?.id)
  const [isDeleting, setIsDeleting] = useState(false)

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(providerAvailabilitySchema),
    defaultValues: {
      date: getTomorrowDateStr(),
      startTime: '08:00',
      endTime: '12:00',
      state: AVAILABILITY_STATE.AVAILABLE,
    },
  })

  useEffect(() => {
    if (!isOpen) return
    if (initialSlot) {
      const startParts = toLocalParts(initialSlot.startsAt)
      const endParts = toLocalParts(initialSlot.endsAt)
      reset({
        date: startParts.date,
        startTime: startParts.time,
        endTime: endParts.time,
        state: initialSlot.state || AVAILABILITY_STATE.AVAILABLE,
      })
    } else if (presetDraft) {
      reset({
        date: presetDraft.date || getTomorrowDateStr(),
        startTime: presetDraft.startTime || '08:00',
        endTime: presetDraft.endTime || '12:00',
        state: presetDraft.state || AVAILABILITY_STATE.AVAILABLE,
      })
    } else {
      reset({
        date: getTomorrowDateStr(),
        startTime: '08:00',
        endTime: '12:00',
        state: AVAILABILITY_STATE.AVAILABLE,
      })
    }
  }, [isOpen, initialSlot, presetDraft, reset])

  const isBusy = isSubmitting || isDeleting

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isBusy) {
        onClose?.()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isBusy, onClose])

  if (!isOpen) return null

  const applyQuickShift = (start, end, state = AVAILABILITY_STATE.AVAILABLE) => {
    setValue('startTime', start, { shouldValidate: true })
    setValue('endTime', end, { shouldValidate: true })
    setValue('state', state, { shouldValidate: true })
  }

  const handleFormSubmit = async (values) => {
    const startsAtIso = new Date(
      `${values.date}T${values.startTime}:00`
    ).toISOString()
    const endsAtIso = new Date(
      `${values.date}T${values.endTime}:00`
    ).toISOString()

    await onSubmitSlot({
      startsAt: startsAtIso,
      endsAt: endsAtIso,
      state: values.state,
    })
  }

  const handleDeleteClick = async () => {
    if (!initialSlot?.id || !onDeleteSlot) return
    setIsDeleting(true)
    try {
      await onDeleteSlot(initialSlot)
    } finally {
      setIsDeleting(false)
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-[1px] font-sans overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="availability-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isBusy) {
          onClose?.()
        }
      }}
    >
      <div className="bg-white border border-neutral-200 rounded-xl shadow-lg w-full max-w-lg overflow-hidden transition-all duration-200">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <h3
            id="availability-modal-title"
            className="text-[17px] font-semibold text-ink"
          >
            {isEditing ? 'Cập nhật khung lịch' : 'Thêm khung lịch'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 cursor-pointer disabled:opacity-50"
            aria-label="Đóng hộp thoại"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit(handleFormSubmit)}
          className="p-6 space-y-5"
          noValidate
        >
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => applyQuickShift('08:00', '12:00')}
            >
              Ca sáng 08:00–12:00
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => applyQuickShift('13:00', '17:00')}
            >
              Ca chiều 13:00–17:00
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => applyQuickShift('08:00', '17:00')}
            >
              Cả ngày 08:00–17:00
            </Button>
          </div>

          <FormField
            label="Ngày áp dụng"
            htmlFor="slot-date"
            required
            error={errors.date?.message}
          >
            <Input
              id="slot-date"
              type="date"
              min={getTodayDateStr()}
              leftIcon={<Calendar className="w-4 h-4" />}
              {...register('date')}
            />
          </FormField>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <FormField
              label="Giờ bắt đầu"
              htmlFor="slot-start"
              required
              error={errors.startTime?.message}
            >
              <Input
                id="slot-start"
                type="time"
                leftIcon={<Clock className="w-4 h-4" />}
                {...register('startTime')}
              />
            </FormField>

            <FormField
              label="Giờ kết thúc"
              htmlFor="slot-end"
              required
              error={errors.endTime?.message}
            >
              <Input
                id="slot-end"
                type="time"
                leftIcon={<Clock className="w-4 h-4" />}
                {...register('endTime')}
              />
            </FormField>
          </div>

          <FormField
            label="Trạng thái"
            htmlFor="slot-state"
            required
            error={errors.state?.message}
          >
            <Select id="slot-state" {...register('state')}>
              <option value={AVAILABILITY_STATE.AVAILABLE}>
                Mở nhận việc
              </option>
              <option value={AVAILABILITY_STATE.BLOCKED}>
                Khóa lịch
              </option>
            </Select>
          </FormField>

          <div className="pt-4 border-t border-neutral-200 flex items-center justify-between gap-3">
            <div>
              {isEditing && onDeleteSlot && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  isLoading={isDeleting}
                  disabled={isSubmitting}
                  onClick={handleDeleteClick}
                  leftIcon={<Trash2 className="w-4 h-4" />}
                >
                  Xóa khung lịch
                </Button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="secondary"
                onClick={onClose}
                disabled={isBusy}
              >
                Hủy
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isSubmitting}
                disabled={isDeleting}
                leftIcon={<Save className="w-4 h-4" />}
              >
                {isEditing ? 'Lưu thay đổi' : 'Thêm khung lịch'}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  )
}

export default AvailabilityFormModal
