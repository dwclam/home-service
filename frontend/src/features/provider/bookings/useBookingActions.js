import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
  acceptProviderBooking, rejectProviderBooking, cancelProviderBooking,
  startProviderService, completeProviderService,
} from '../../booking/api'
import { notifyNavBadgesRefresh } from '../../notifications/useNavBadges'
import { countdown } from './bookingList'

const operations = {
  ACCEPT: [acceptProviderBooking, 'Không thể chấp nhận đơn đặt lịch.'],
  REJECT: [rejectProviderBooking, 'Không thể từ chối đơn đặt lịch.'],
  CANCEL: [cancelProviderBooking, 'Không thể hủy đơn đặt lịch.'],
  START: [startProviderService, 'Không thể bắt đầu dịch vụ.'],
  COMPLETE: [completeProviderService, 'Không thể hoàn thành dịch vụ.'],
}

const feedback = { id: 'provider-booking-action', position: 'top-center' }

export function useBookingActions() {
  const client = useQueryClient()
  const [dialog, setDialog] = useState(null)
  const [busyId, setBusyId] = useState(null)

  function refresh() {
    setDialog(null)
    notifyNavBadgesRefresh()
    return client.invalidateQueries({ queryKey: ['bookings'] })
  }

  async function submit(type, booking, payload) {
    if (busyId != null) return
    if ((type === 'ACCEPT' || type === 'REJECT') && countdown(booking, Date.now())?.expired) {
      toast.error('Đã hết hạn phản hồi đơn đặt lịch.', feedback)
      await refresh()
      return
    }
    const [execute, fallback] = operations[type]
    setBusyId(booking.id)
    try {
      const result = await execute(booking.id, payload)
      toast.success(result.message, feedback)
      await refresh()
    } catch (error) {
      const { data, status } = error.response ?? {}
      if ((data?.code ?? error.code) === 'DATA_CONFLICT' || (status ?? error.status) === 409) {
        toast.error(data?.message || 'Đơn hàng đã thay đổi trạng thái. Đang tải lại dữ liệu…', feedback)
        await refresh()
      } else {
        toast.error(data?.message || error.message || fallback, feedback)
      }
    } finally {
      setBusyId(null)
    }
  }

  function open(type, booking) {
    if (type === 'ACCEPT') return submit(type, booking, { version: booking.version })
    setDialog({ type, booking })
  }

  return {
    busyId, open, dialog,
    close: () => setDialog(null),
    confirm: (_, payload) => submit(dialog.type, dialog.booking, payload),
  }
}
