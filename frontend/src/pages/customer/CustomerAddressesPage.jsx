import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Loader2,
  MapPin,
  Plus,
  Star,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'

import { useAuthStore } from '../../features/auth/authStore'
import {
  archiveCustomerAddress,
  getCustomerAddresses,
  setDefaultCustomerAddress,
} from '../../features/customer/addressApi'
import { AddressFormModal } from '../../features/customer/components/AddressFormModal'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { StatusText } from '../../components/ui/StatusText'
import {
  SpotlightCard,
  StaggerItem,
} from '../../components/motion/MotionPrimitives'

export const CustomerAddressesPage = () => {
  const account = useAuthStore((state) => state.account)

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
      <div className="flex-1 py-10 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="nestify-section-enter flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-ink">
                Sổ địa chỉ
              </h1>
              <p className="mt-1 text-sm text-neutral-600">
                Lưu sẵn các địa chỉ nhận dịch vụ để đặt lịch nhanh chỉ trong một chạm.
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              size="md"
              leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
              onClick={handleOpenCreate}
            >
              Thêm địa chỉ
            </Button>
          </div>

          {isLoading ? (
            <div className="nestify-card p-12 flex flex-col items-center justify-center gap-3">
              <Loader2
                className="w-6 h-6 text-primary-600 animate-spin"
                aria-hidden="true"
              />
              <p className="text-sm text-neutral-500">
                Đang tải sổ địa chỉ...
              </p>
            </div>
          ) : loadError ? (
            <div className="nestify-card nestify-section-enter p-10 text-center space-y-4">
              <AlertCircle
                className="w-8 h-8 text-red-500 mx-auto"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-ink">
                  Không thể tải sổ địa chỉ
                </h2>
                <p className="text-sm text-neutral-500">{loadError}</p>
              </div>
              <div>
                <Button variant="secondary" size="sm" onClick={handleRetry}>
                  Thử tải lại
                </Button>
              </div>
            </div>
          ) : addresses.length === 0 ? (
            <div className="nestify-card nestify-section-enter">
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
            </div>
          ) : (
            <div className="space-y-4">
              {addresses.map((item, index) => {
                const isRowBusy = busyId === item.id
                const isAnyBusy = Boolean(busyId)
                const fullAddress = [item.addressLine, item.ward, item.city]
                  .filter(Boolean)
                  .join(', ')

                return (
                  <StaggerItem key={item.id} index={index}>
                    <SpotlightCard
                      topAccent
                      className={`p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                        item.isDefault ? 'is-active' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <h2 className="text-base font-bold text-ink">
                            {item.label}
                          </h2>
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
                    </SpotlightCard>
                  </StaggerItem>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <AddressFormModal
        isOpen={formModalOpen}
        initialAddress={editingAddress}
        hasExistingAddresses={addresses.length > 0}
        defaultRecipientName={account?.displayName || ''}
        defaultRecipientPhone={account?.phone || ''}
        onClose={() => {
          setFormModalOpen(false)
          setEditingAddress(null)
        }}
        onSaved={reloadAddresses}
      />

      {confirmArchiveItem && (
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
                <strong className="text-ink">{confirmArchiveItem.label}</strong>?
                Thao tác này không ảnh hưởng đến các đơn đặt lịch trước đây.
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
        </div>
      )}
    </>
  )
}

export default CustomerAddressesPage
