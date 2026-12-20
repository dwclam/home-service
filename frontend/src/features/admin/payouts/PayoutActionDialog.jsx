import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { AlertTriangle, Info } from 'lucide-react'
import toast from 'react-hot-toast'
import { FormField } from '../../../components/ui/FormField'
import { Input } from '../../../components/ui/Input'
import { notifyNavBadgesRefresh } from '../../notifications/useNavBadges'
import { money } from '../dashboard/dashboard'
import { PaymentDrawer } from '../payments/PaymentDrawer'
import {
  confirmAdminPayoutSucceeded, confirmPayoutSchema, failPayoutSchema, markAdminPayoutFailed,
  unverifyAdminProviderBankAccount, unverifyProviderBankSchema, verifyAdminProviderBankAccount,
} from '../settlementAndPayoutApi'

const actions = {
  confirm: {
    title: 'Xác nhận đã chuyển tiền',
    submit: 'Ghi nhận đã chuyển',
    schema: confirmPayoutSchema,
    save: confirmAdminPayoutSucceeded,
    note: 'Chỉ ghi nhận khi ngân hàng đã chuyển tiền thành công. Nestify không thực hiện chuyển tiền tại bước này.',
  },
  fail: {
    title: 'Báo chuyển khoản thất bại',
    submit: 'Ghi nhận thất bại',
    reason: 'Lý do thất bại',
    schema: failPayoutSchema,
    save: markAdminPayoutFailed,
    note: 'Chỉ đánh dấu thất bại khi chắc chắn tiền chưa chuyển. Phiếu sẽ đóng, khoản phải trả cho đối tác vẫn được giữ nguyên.',
  },
  verify: {
    title: 'Xác minh tài khoản',
    submit: 'Xác nhận xác minh',
    save: verifyAdminProviderBankAccount,
    note: 'Xác nhận bạn đã đối chiếu đúng tài khoản nhận tiền của đối tác. Thao tác này không chuyển tiền.',
  },
  unverify: {
    title: 'Gỡ xác minh tài khoản',
    submit: 'Gỡ xác minh',
    reason: 'Lý do gỡ xác minh',
    schema: unverifyProviderBankSchema,
    save: unverifyAdminProviderBankAccount,
    note: 'Tài khoản sẽ quay lại trạng thái chờ xác minh. Thông tin trên các phiếu đã lập được giữ nguyên.',
  },
}

function TransferFields({ register, errors }) {
  return (
    <>
      <FormField label="Mã chuyển khoản" htmlFor="payout-ref" required error={errors.externalTransferReference?.message}>
        <Input placeholder="Mã giao dịch trên biên lai ngân hàng" {...register('externalTransferReference')} />
      </FormField>
      <FormField label="Phí chuyển khoản (đ, tùy chọn)" htmlFor="payout-fee" error={errors.processingFeeVnd?.message}>
        <Input type="number" min="0" step="1" placeholder="0" {...register('processingFeeVnd')} />
      </FormField>
      <FormField label="Liên kết biên lai (tùy chọn)" htmlFor="payout-receipt" error={errors.receiptUrl?.message}>
        <Input placeholder="https://…" {...register('receiptUrl')} />
      </FormField>
    </>
  )
}

function ReasonField({ label, control, register, error }) {
  const reason = useWatch({ control, name: 'reason', defaultValue: '' })
  return (
    <FormField label={label} htmlFor="payout-reason" required error={error}
      labelAction={<span className="text-xs text-neutral-500">{reason.trim().length}/500</span>}>
      <textarea rows={3} placeholder="Nhập lý do từ 5 đến 500 ký tự" {...register('reason')} />
    </FormField>
  )
}

function ReviewInfo({ data, bank }) {
  const name = bank ? data.businessName || data.displayName : data.providerBusinessName
  const code = bank ? data.bankCode : data.bankCodeSnapshot
  const number = bank ? data.accountNumber : data.accountNumberSnapshot || data.maskedAccountNumberSnapshot
  const holder = bank ? data.accountHolderName : data.accountHolderNameSnapshot
  return (
    <>
      {!bank && <p className="payout-amount">{money(data.amountVnd)}</p>}
      <dl>
        <div><dt>Đối tác</dt><dd>{name || '—'}<p>{bank ? data.email : data.providerEmail}</p></dd></div>
        {!bank && <div><dt>Đơn đặt lịch</dt><dd>{data.bookingCode}</dd></div>}
        <div><dt>Tài khoản nhận</dt><dd>{code || '—'} · {number || '—'}</dd></div>
        <div><dt>Chủ tài khoản</dt><dd className="uppercase">{holder || '—'}</dd></div>
      </dl>
    </>
  )
}

export function PayoutActionDialog({ action, data, onClose, onBack, onConflict }) {
  const { title, submit, schema, reason, note, save } = actions[action]
  const bank = action === 'verify' || action === 'unverify'
  const { register, control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: schema ? zodResolver(schema) : undefined,
  })

  async function apply(values) {
    const id = bank ? data.providerId : data.id
    if (!id) return
    if (action === 'confirm') {
      const number = data.accountNumberSnapshot?.replace(/\s+/g, '')
      for (const field of ['externalTransferReference', 'receiptUrl']) {
        if (number && values[field]?.replace(/\s+/g, '').includes(number)) {
          const label = field === 'receiptUrl' ? 'Liên kết biên lai' : 'Mã chuyển khoản'
          setError(field, { message: label + ' không được chứa số tài khoản nhận tiền.' })
          return
        }
      }
    }
    try {
      const result = await save(id, values)
      toast.success(result.message)
      if (bank) notifyNavBadgesRefresh()
      onClose()
    } catch (error) {
      const message = error.response?.data?.message || 'Không thể cập nhật lúc này. Vui lòng thử lại.'
      if (error.response?.status === 409) {
        toast.error(message)
        onConflict()
      } else {
        setError('root', { message })
      }
    }
  }

  return (
    <PaymentDrawer centered title={title} busy={isSubmitting} onClose={onClose} footer={
      <>
        <button className="ov-btn" onClick={onBack} disabled={isSubmitting}>Quay lại</button>
        <button className={'ov-btn ' + (reason ? 'payout-danger' : 'ov-primary')}
          form="payout-action" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Đang ghi nhận…' : submit}
        </button>
      </>
    }>
      <ReviewInfo data={data} bank={bank} />
      <form id="payout-action" onSubmit={handleSubmit(apply)}>
        <fieldset className="space-y-3" disabled={isSubmitting}>
          {action === 'confirm' && <TransferFields register={register} errors={errors} />}
          {reason && <ReasonField label={reason} register={register} control={control} error={errors.reason?.message} />}
        </fieldset>
        <p className={'pd-hint' + (reason ? ' payout-warning' : '')}>
          {reason ? <AlertTriangle size={16} /> : <Info size={16} />}{note}
        </p>
        {errors.root && <p className="mt-3 text-sm text-red-600" role="alert">{errors.root.message}</p>}
      </form>
    </PaymentDrawer>
  )
}
