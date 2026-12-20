import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle,
  Loader2,
  MapPin,
  Plus,
  Star,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'

import {
  archiveCustomerAddress,
  getCustomerAddresses,
  setDefaultCustomerAddress,
} from '../addressApi'
import { AddressFormModal } from './AddressFormModal'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { StatusText } from '../../../components/ui/StatusText'
import { SpotlightCard } from '../../../components/motion/MotionPrimitives'

export const AddressBookSection = ({
  defaultRecipientName = '',
  defaultRecipientPhone = '',
}) => {
  const [addresses, setAddresses] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  const [formModalOpen, setFormModalOpen] = useState(false)
  const [editingAddress, setEditingAddress] = useState(null)

  const [busyId, setBusyId] = useState(null)
  const [confirmArchiveItem, setConfirmArchiveItem] = useState(null)
  const [isArchiving, setIsArchiving] = useState(false)

  useEffect(() => {
    let isMounted = true

    const fetchAddresses = async () => {
      try {
        const list = await getCustomerAddresses()
        if (!isMounted) return
        setAddresses(list)
        setLoadError('')
      } catch (error) {
        if (!isMounted) return
        setLoadError(
          error?.response?.data?.message ||
            'Không thể tải danh sách địa chỉ. Vui lòng thử lại.'
        )
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    fetchAddresses()

    return () => {
      isMounted = false
    }
  }, [reloadTick])

  useEffect(() => {
    if (!confirmArchiveItem) return

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isArchiving) {
        setConfirmArchiveItem(null)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [confirmArchiveItem, isArchiving])

  const reloadAddresses = async () => {
    try {
      const list = await getCustomerAddresses()
      setAddresses(list)
      setLoadError('')
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể làm mới danh sách địa chỉ.'
      )
    }
  }

  const handleRetry = () => {
    setIsLoading(true)
    setLoadError('')
    setReloadTick((prev) => prev + 1)
  }

  const handleOpenCreate = () => {
    setEditingAddress(null)
    setFormModalOpen(true)
  }

  const handleOpenEdit = (item) => {
    setEditingAddress(item)
    setFormModalOpen(true)
  }

  const handleSetDefault = async (item) => {
    setBusyId(item.id)
    try {
      await setDefaultCustomerAddress(item.id)
      toast.success('Đã đặt làm địa chỉ mặc định.')
      await reloadAddresses()
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể đặt địa chỉ mặc định lúc này.'
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleConfirmArchive = async () => {
    if (!confirmArchiveItem) return
    const target = confirmArchiveItem
    setIsArchiving(true)
    setBusyId(target.id)
    try {
      await archiveCustomerAddress(target.id)
      setConfirmArchiveItem(null)
      toast.success('Đã xóa địa chỉ khỏi sổ.')
      await reloadAddresses()
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          'Không thể xóa địa chỉ lúc này. Vui lòng thử lại.'
      )
    } finally {
      setIsArchiving(false)
      setBusyId(null)
    }
  }

  return (
    <>
      <section id="addresses" className="scroll-mt-24">
        <SpotlightCard
          interactive={false}
          topAccent
          className="nestify-section-enter overflow-hidden"
          style={{ animationDelay: '90ms' }}
        >
          <div className="px-6 sm:px-7 py-5 border-b border-[#edf3fc] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-baseline gap-2 min-w-0">
              <h2 className="font-display text-lg font-bold text-ink">
                Sổ địa chỉ
              </h2>
              {!isLoading && !loadError && addresses.length > 0 && (
                <span className="text-xs font-medium text-neutral-500 tabular-nums">
                  ({addresses.length})
                </span>
              )}
            </div>
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
              onClick={handleOpenCreate}
            >
              Thêm địa chỉ
            </Button>
          </div>

          {isLoading ? (
            <div className="p-10 flex flex-col items-center justify-center gap-3">
              <Loader2
                className="w-6 h-6 text-primary-600 animate-spin"
                aria-hidden="true"
              />
              <p className="text-sm text-neutral-500">
                Đang tải sổ địa chỉ...
              </p>
            </div>
          ) : loadError ? (
            <div className="p-10 text-center space-y-4">
              <AlertCircle
                className="w-8 h-8 text-red-500 mx-auto"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-ink">
                  Không thể tải sổ địa chỉ
                </h3>
                <p className="text-sm text-neutral-500">{loadError}</p>
              </div>
              <div>
                <Button variant="secondary" size="sm" onClick={handleRetry}>
                  Thử tải lại
                </Button>
              </div>
            </div>
          ) : addresses.length === 0 ? (
            <EmptyState
              icon={MapPin}
              title="Bạn chưa lưu địa chỉ nào"
              action={
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
                  onClick={handleOpenCreate}
                >
                  Thêm địa chỉ đầu tiên
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-[#edf3fc]">
              {addresses.map((item) => {
                const isRowBusy = busyId === item.id
                const isAnyBusy = Boolean(busyId)
                const fullAddress = [item.addressLine, item.ward, item.city]
                  .filter(Boolean)
                  .join(', ')

                return (
                  <div
                    key={item.id}
                    className={`px-6 sm:px-7 py-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                      item.isDefault ? 'bg-[#f8fbff]/60' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <h3 className="text-base font-bold text-ink">
                          {item.label}
                        </h3>
                        {item.isDefault && (
                          <StatusText
                            icon={Star}
                            label="Mặc định"
                            tone="primary"
                          />
                        )}
                      </div>

                      <div className="space-y-1 text-sm text-neutral-600">
                        <p className="font-medium text-ink">
                          {item.recipientName} ·{' '}
                          <span className="tabular-nums">
                            {item.recipientPhone}
                          </span>
                        </p>
                        <p>{fullAddress}</p>
                        {item.instructions && (
                          <p className="text-xs text-neutral-500">
                            Chỉ dẫn: {item.instructions}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!item.isDefault && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          isLoading={isRowBusy && !isArchiving}
                          disabled={isAnyBusy}
                          onClick={() => handleSetDefault(item)}
                        >
                          Đặt mặc định
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isAnyBusy}
                        onClick={() => handleOpenEdit(item)}
                      >
                        Sửa
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isAnyBusy}
                        onClick={() => setConfirmArchiveItem(item)}
                        className="text-red-600 hover:bg-red-50 hover:text-red-700"
                      >
                        Xóa
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </SpotlightCard>
      </section>

      <AddressFormModal
        isOpen={formModalOpen}
        initialAddress={editingAddress}
        hasExistingAddresses={addresses.length > 0}
        defaultRecipientName={defaultRecipientName}
        defaultRecipientPhone={defaultRecipientPhone}
        onClose={() => {
          setFormModalOpen(false)
          setEditingAddress(null)
        }}
        onSaved={reloadAddresses}
      />

      {confirmArchiveItem &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs font-sans overscroll-contain"
            role="dialog"
            aria-modal="true"
            aria-labelledby="archive-address-title"
            onClick={(event) => {
              if (event.target === event.currentTarget && !isArchiving) {
                setConfirmArchiveItem(null)
              }
            }}
          >
            <div className="nestify-modal-pop bg-white rounded-[8px] border border-[#dce7f5] shadow-2xl w-full max-w-md overflow-hidden overscroll-contain">
              <div className="flex items-center justify-between px-6 py-4 border-b border-[#edf3fc]">
                <h2
                  id="archive-address-title"
                  className="font-display text-base font-bold text-ink"
                >
                  Xóa địa chỉ khỏi sổ?
                </h2>
                <button
                  type="button"
                  disabled={isArchiving}
                  onClick={() => setConfirmArchiveItem(null)}
                  aria-label="Đóng hộp thoại"
                  className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 hover:text-ink transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="p-6 space-y-5">
                <p className="text-sm text-neutral-600 leading-relaxed">
                  Bạn có chắc chắn muốn xóa địa chỉ{' '}
                  <strong className="text-ink">
                    {confirmArchiveItem.label}
                  </strong>
                  ? Thao tác này không ảnh hưởng đến các đơn đặt lịch trước đây.
                </p>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#edf3fc]">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={isArchiving}
                    onClick={() => setConfirmArchiveItem(null)}
                  >
                    Hủy
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    isLoading={isArchiving}
                    onClick={handleConfirmArchive}
                  >
                    Xác nhận xóa
                  </Button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}

export default AddressBookSection
