import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  getAdminBookingDetail, adminCancelBooking, adminHoldSettlement, adminReleaseSettlement,
} from '../../../booking/api'
import {
  getAdminBookingSettlement, finalizeAdminBookingSettlement, reopenAdminBookingSettlement, createAdminPayout,
} from '../../settlementAndPayoutApi'

export function useBookingDetail(bookingId) {
  const navigate = useNavigate()
  const [booking, setBooking] = useState(null)
  const [settlementInfo, setSettlementInfo] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [actionMode, setActionMode] = useState(null)
  const [settlementModal, setSettlementModal] = useState(null)
  const [isCreatingPayout, setIsCreatingPayout] = useState(false)

  const loadDetail = () => {
    setIsLoading(true)
    setErrorMessage('')
    setReloadTick((prev) => prev + 1)
  }

  useEffect(() => {
    let isMounted = true
    const fetchDetail = async () => {
      try {
        const [detailData, settlementData] = await Promise.all([
          getAdminBookingDetail(bookingId),
          getAdminBookingSettlement(bookingId).catch(() => null),
        ])
        if (!isMounted) return
        setBooking(detailData)
        setSettlementInfo(settlementData)
        setErrorMessage('')
      } catch (error) {
        if (!isMounted) return
        setErrorMessage(
          error?.response?.data?.message ||
            'Không thể tải chi tiết đơn đặt lịch.'
        )
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }
    fetchDetail()
    return () => {
      isMounted = false
    }
  }, [bookingId, reloadTick])

  const handleConfirmAction = async (payload) => {
    try {
      let res
      if (payload.mode === 'CANCEL') {
        res = await adminCancelBooking(booking.id, {
          reasonCode: payload.reasonCode,
          reason: payload.reason,
          version: payload.version,
        })
      } else if (payload.mode === 'HOLD') {
        res = await adminHoldSettlement(booking.id, {
          reason: payload.reason,
          version: payload.version,
        })
      } else {
        res = await adminReleaseSettlement(booking.id, {
          reason: payload.reason,
          version: payload.version,
        })
      }
      setBooking(res.data)
      setActionMode(null)
      toast.success(res.message)
      const latestSettlement = await getAdminBookingSettlement(booking.id).catch(
        () => null
      )
      if (latestSettlement) setSettlementInfo(latestSettlement)
    } catch (error) {
      const status = error?.response?.status
      const apiErr = error?.response?.data
      if (status === 409 || apiErr?.code === 'DATA_CONFLICT') {
        toast.error(
          apiErr?.message ||
            'Đơn hàng vừa được cập nhật. Đang tải lại dữ liệu...'
        )
        setActionMode(null)
        loadDetail()
        return
      }
      toast.error(apiErr?.message || 'Không thể thực hiện thao tác quản trị.')
    }
  }

  const handleFinalizeSettlement = async (values) => {
    if (!booking?.id) return
    try {
      const res = await finalizeAdminBookingSettlement(booking.id, {
        note: values.note,
      })
      setSettlementModal(null)
      toast.success(res.message)
      loadDetail()
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Chưa thể chốt đối soát đơn hàng lúc này.'
      )
      if (error?.response?.status === 409) {
        setSettlementModal(null)
        loadDetail()
      }
    }
  }

  const handleReopenSettlement = async (values) => {
    if (!booking?.id) return
    try {
      const res = await reopenAdminBookingSettlement(booking.id, {
        reason: values.reason,
      })
      setSettlementModal(null)
      toast.success(res.message)
      loadDetail()
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể thu hồi bản chốt đối soát lúc này.'
      )
      if (error?.response?.status === 409) {
        setSettlementModal(null)
        loadDetail()
      }
    }
  }

  const handleCreatePayout = async () => {
    if (!booking?.id) return
    setIsCreatingPayout(true)
    try {
      const res = await createAdminPayout(booking.id)
      toast.success(res.message)
      if (res.data?.id) {
        navigate(`/admin/payouts/${res.data.id}`)
      } else {
        loadDetail()
      }
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể lập phiếu chi trả cho Nhà cung cấp lúc này.'
      )
      if (error?.response?.status === 409) {
        loadDetail()
      }
    } finally {
      setIsCreatingPayout(false)
    }
  }

  return {
    booking, settlementInfo, isLoading, errorMessage, loadDetail,
    actionMode, setActionMode, handleConfirmAction,
    settlementModal, setSettlementModal, handleFinalizeSettlement, handleReopenSettlement,
    isCreatingPayout, handleCreatePayout,
  }
}
