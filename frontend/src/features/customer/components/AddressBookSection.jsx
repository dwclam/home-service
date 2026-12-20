import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Star,
  Trash2,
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
import { StatusText } from '../../../components/ui/StatusText'

const AddressListSkeleton = () => (
  <div
    className="divide-y divide-[#edf3fc]"
    aria-busy="true"
    aria-label="Đang tải sổ địa chỉ"
  >
    {[0, 1].map((idx) => (
      <div key={idx} className="px-6 py-5 space-y-2.5 animate-pulse">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-4 h-4 rounded bg-[#e6eef9]" />
            <div className="h-4 w-28 rounded bg-[#e6eef9]" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-8 w-16 rounded-[6px] bg-[#f4f7fb]" />
            <div className="h-8 w-16 rounded-[6px] bg-[#f4f7fb]" />
          </div>
        </div>
        <div className="pl-[26px] space-y-2">
          <div className="h-3.5 w-3/4 rounded bg-[#edf3fc]" />
          <div className="h-3 w-48 rounded bg-[#f4f7fb]" />
        </div>
      </div>
    ))}
  </div>
)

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
        <div className="bg-white border border-[#dfe8f6] rounded-[12px] shadow-[0_1px_3px_rgba(11,20,55,0.04)] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#eaf0f9] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <h2 className="font-display text-[16px] font-bold text-ink">
                Sổ địa chỉ
              </h2>
              {!isLoading && !loadError && addresses.length > 0 && (
                <span className="text-xs font-medium text-neutral-500 tabular-nums">
                  {addresses.length} địa chỉ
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
            <AddressListSkeleton />
          ) : loadError ? (
            <div className="p-10 text-center space-y-4">
              <AlertCircle
                className="w-7 h-7 text-red-500 mx-auto"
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
            <div className="flex flex-col items-center justify-center text-center py-14 px-6">
              <div className="w-11 h-11 rounded-[10px] bg-[#f4f7fb] text-neutral-400 flex items-center justify-center mb-3.5">
                <MapPin className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-[15px] font-semibold text-ink">
                Bạn chưa lưu địa chỉ nào
              </h3>
              <p className="mt-1 text-sm text-neutral-500 max-w-sm">
                Lưu sẵn địa chỉ nhà hoặc văn phòng để đặt lịch nhanh không cần nhập lại.
              </p>
              <div className="mt-5">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus className="w-4 h-4" aria-hidden="true" />}
                  onClick={handleOpenCreate}
                >
                  Thêm địa chỉ đầu tiên
                </Button>
              </div>
            </div>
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
                    className={`px-6 py-5 transition-colors duration-150 hover:bg-[#fafcff] ${
                      item.isDefault ? 'bg-[#f8fbff]/45' : ''
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
                          <MapPin
                            className={`w-4 h-4 shrink-0 ${
                              item.isDefault ? 'text-primary-600' : 'text-neutral-400'
                            }`}
                            aria-hidden="true"
                          />
                          <h3 className="text-[15px] font-bold text-ink truncate">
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

                        <div className="pl-[26px] space-y-1.5">
                          <p className="text-[14px] text-ink leading-relaxed">
                            {fullAddress}
                          </p>
                          <p className="text-[13px] text-neutral-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{item.recipientName}</span>
                            <span className="text-neutral-300" aria-hidden="true">·</span>
                            <span className="tabular-nums font-medium text-neutral-700">
                              {item.recipientPhone}
                            </span>
                          </p>
                          {item.instructions && (
                            <p className="text-[12.5px] text-neutral-500 leading-relaxed">
                              Chỉ dẫn: {item.instructions}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pl-[26px] sm:pl-0 shrink-0">
                        {!item.isDefault && (
                          <button
                            type="button"
                            disabled={isAnyBusy}
                            onClick={() => handleSetDefault(item)}
                            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] text-xs font-medium text-neutral-600 hover:text-primary-600 hover:bg-[#eff5ff] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
                          >
                            {isRowBusy && !isArchiving && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            )}
                            <span>Đặt mặc định</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isAnyBusy}
                          onClick={() => handleOpenEdit(item)}
                          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] text-xs font-medium text-neutral-700 bg-white border border-[#dce7f5] hover:bg-neutral-50 hover:text-ink transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Sửa</span>
                        </button>
                        <button
                          type="button"
                          disabled={isAnyBusy}
                          onClick={() => setConfirmArchiveItem(item)}
                          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] text-xs font-medium text-neutral-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-red-500/20"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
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
            <div className="nestify-modal-pop bg-white rounded-[12px] border border-[#dce7f5] shadow-2xl w-full max-w-md overflow-hidden overscroll-contain">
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
