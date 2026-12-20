import { ProviderBookingDetailModal } from '../../booking/components/ProviderBookingDetailModal'
import { RejectBookingModal } from '../../booking/components/RejectBookingModal'
import { ProviderCancelBookingModal } from '../../booking/components/ProviderCancelBookingModal'
import { ServiceActionModal } from '../../booking/components/ServiceActionModal'

export function BookingDialogs({ actions, now }) {
  const { dialog, open, close, confirm } = actions
  if (!dialog) return null

  const props = { isOpen: true, booking: dialog.booking, onClose: close }
  switch (dialog.type) {
    case 'DETAIL':
      return (
        <ProviderBookingDetailModal {...props} nowMs={now.getTime()}
          onAccept={booking => open('ACCEPT', booking)}
          onOpenReject={booking => open('REJECT', booking)}
          onOpenCancel={booking => open('CANCEL', booking)}
          onOpenStart={booking => open('START', booking)}
          onOpenComplete={booking => open('COMPLETE', booking)} />
      )
    case 'REJECT':
      return <RejectBookingModal {...props} onConfirmReject={confirm} />
    case 'CANCEL':
      return <ProviderCancelBookingModal {...props} onConfirmCancel={confirm} />
    case 'START':
    case 'COMPLETE':
      return <ServiceActionModal {...props} actionType={dialog.type} onConfirmAction={confirm} />
    default:
      return null
  }
}
