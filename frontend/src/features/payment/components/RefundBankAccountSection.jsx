import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import toast from 'react-hot-toast'
import {
  AlertCircle,
  CheckCircle2,
  Landmark,
  Lock,
  Pencil,
} from 'lucide-react'

import {
  customerRefundBankAccountSchema,
  upsertCustomerRefundBankAccount,
} from '../customerPaymentApi'
import { formatDateTimeVi } from '../../../lib/date'
import { Button } from '../../../components/ui/Button'
import { FormField } from '../../../components/ui/FormField'
import { Input } from '../../../components/ui/Input'

const CONFLICT_FALLBACK_MESSAGES = {
  REFUND_OBLIGATION_UNRESOLVED:
    'Đơn hàng đang chờ đối soát giao dịch thu nên chưa thể cập nhật tài khoản nhận hoàn.',
  REFUND_NOT_REQUIRED: 'Đơn hàng hiện không còn khoản cần hoàn tiền.',
  REFUND_IN_PROGRESS:
    'Đang có lệnh hoàn tiền chờ xử lý nên tạm thời chưa thể thay đổi tài khoản nhận hoàn.',
}

const formatVndExact = (amount) => {
  if (amount === null || amount === undefined) return ''
  const num = Number(amount)
  if (Number.isNaN(num)) return ''
  return `${new Intl.NumberFormat('vi-VN').format(num)} đ`
}

export const RefundBankAccountSection = ({
  bookingId,
  refundBankAccount = null,
  canSubmitRefundBankAccount = false,
  hasPendingRefund = false,
  remainingRefundVnd = null,
  onSaved,
  onConflictRefresh,
}) => {
  const [isEditing, setIsEditing] = useState(false)
  const [serverError, setServerError] = useState('')

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(customerRefundBankAccountSchema),
    defaultValues: {
      bankName: refundBankAccount?.bankName || '',
      accountNumber: '',
      accountHolderName: refundBankAccount?.accountHolderName || '',
    },
  })

  if (!canSubmitRefundBankAccount && !refundBankAccount) {
    return null
  }

  const showForm = Boolean(
    canSubmitRefundBankAccount && (!refundBankAccount || isEditing)
  )
  const isUpdatingExisting = Boolean(refundBankAccount)

  const handleOpenEdit = () => {
    setServerError('')
    reset({
      bankName: refundBankAccount?.bankName || '',
      accountNumber: '',
      accountHolderName: refundBankAccount?.accountHolderName || '',
    })
    setIsEditing(true)
  }

  const handleCancelEdit = () => {
    setServerError('')
    setIsEditing(false)
  }

  const onSubmit = async (values) => {
    setServerError('')
    try {
      const saved = await upsertCustomerRefundBankAccount(bookingId, values)
      toast.success('Đã lưu thông tin tài khoản nhận hoàn tiền.')
      setIsEditing(false)
      reset({
        bankName: saved?.bankName || values.bankName.trim(),
        accountNumber: '',
        accountHolderName:
          saved?.accountHolderName || values.accountHolderName.trim(),
      })
      onSaved?.(saved)
    } catch (error) {
      const status = error?.response?.status
      const code = error?.response?.data?.code
      const message =
        error?.response?.data?.message ||
        (code && CONFLICT_FALLBACK_MESSAGES[code]) ||
        'Không thể lưu thông tin tài khoản nhận hoàn tiền. Vui lòng thử lại.'

      setServerError(message)
      toast.error(message)

      if (status === 409) {
        setIsEditing(false)
        onConflictRefresh?.()
      }
    }
  }

  const remainingAmountLabel =
    remainingRefundVnd != null && Number(remainingRefundVnd) > 0
      ? formatVndExact(remainingRefundVnd)
      : ''

  return (
    <div
      id="refund-bank-account"
      className={`rounded-md border p-4 space-y-3.5 ${
        canSubmitRefundBankAccount && !refundBankAccount
          ? 'border-amber-200 bg-amber-50/50'
          : 'border-neutral-200 bg-neutral-50/60'
      }`}
    >
      {/* Tiêu đề khối */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-2">
          <Landmark
            className={`w-4 h-4 shrink-0 ${
              canSubmitRefundBankAccount && !refundBankAccount
                ? 'text-amber-700'
                : 'text-primary-600'
            }`}
            aria-hidden="true"
          />
          <h3 className="text-sm font-semibold text-ink">
            Tài khoản ngân hàng nhận hoàn tiền
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {refundBankAccount?.updatedAt && (
            <span className="text-xs text-neutral-500 tabular-nums">
              Cập nhật: {formatDateTimeVi(refundBankAccount.updatedAt)}
            </span>
          )}
          {canSubmitRefundBankAccount && refundBankAccount && !isEditing && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Pencil className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={handleOpenEdit}
            >
              Cập nhật tài khoản
            </Button>
          )}
        </div>
      </div>

      {/* Thông tin tài khoản đã cung cấp */}
      {refundBankAccount && !showForm && (
        <div className="space-y-2.5">
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-white border border-neutral-200 rounded-md p-3.5">
            <div>
              <dt className="text-neutral-500">Ngân hàng</dt>
              <dd className="mt-0.5 font-semibold text-ink">
                {refundBankAccount.bankName}
              </dd>
            </div>
            <div>
              <dt className="text-neutral-500">Số tài khoản</dt>
              <dd className="mt-0.5 font-mono font-semibold text-ink tabular-nums">
                {refundBankAccount.maskedAccountNumber}
              </dd>
            </div>
            <div>
              <dt className="text-neutral-500">Chủ tài khoản</dt>
              <dd className="mt-0.5 font-semibold text-ink">
                {refundBankAccount.accountHolderName}
              </dd>
            </div>
          </dl>

          {hasPendingRefund ? (
            <p className="text-xs text-amber-700 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                Đang có lệnh hoàn tiền chờ xử lý. Tạm thời không thể thay đổi
                tài khoản nhận hoàn trong lúc quản trị viên đang chuyển khoản.
              </span>
            </p>
          ) : canSubmitRefundBankAccount ? (
            <p className="text-xs text-neutral-600 flex items-center gap-1.5">
              <CheckCircle2
                className="w-3.5 h-3.5 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
              <span>
                Quản trị viên sẽ hoàn tiền vào tài khoản này. Bạn vẫn có thể cập
                nhật trước khi lệnh hoàn được tạo.
              </span>
            </p>
          ) : null}
        </div>
      )}

      {/* Lỗi từ server (nếu bị 409 đóng form vẫn hiển thị thông báo rõ) */}
      {serverError && !showForm && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      {/* Form nhập / sửa tài khoản nhận hoàn — chỉ hiển thị khi canSubmitRefundBankAccount === true */}
      {showForm && (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5" noValidate>
          <p className="text-xs text-neutral-700 leading-relaxed">
            {isUpdatingExisting ? (
              <>
                Nhập lại đầy đủ thông tin tài khoản mới để thay thế tài khoản đã
                lưu ({refundBankAccount.bankName} ·{' '}
                <span className="font-mono">
                  {refundBankAccount.maskedAccountNumber}
                </span>
                ).
              </>
            ) : (
              <>
                Đơn đặt lịch này có khoản cần hoàn
                {remainingAmountLabel ? (
                  <>
                    {' '}
                    <strong className="text-ink tabular-nums">
                      {remainingAmountLabel}
                    </strong>
                  </>
                ) : null}
                . Vui lòng nhập chính xác thông tin tài khoản ngân hàng để quản
                trị viên chuyển khoản hoàn tiền cho bạn.
              </>
            )}
          </p>

          {serverError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 flex items-start gap-2"
            >
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{serverError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <FormField
              label="Tên ngân hàng"
              htmlFor={`refund-bank-name-${bookingId}`}
              required
              error={errors.bankName?.message}
            >
              <Input
                id={`refund-bank-name-${bookingId}`}
                placeholder="VD: MB Bank, Vietcombank"
                maxLength={100}
                autoComplete="organization"
                disabled={isSubmitting}
                error={Boolean(errors.bankName)}
                {...register('bankName')}
              />
            </FormField>

            <FormField
              label="Số tài khoản"
              htmlFor={`refund-account-number-${bookingId}`}
              required
              error={errors.accountNumber?.message}
            >
              <Input
                id={`refund-account-number-${bookingId}`}
                type="text"
                inputMode="text"
                placeholder="VD: 0987654321"
                maxLength={40}
                autoComplete="off"
                spellCheck={false}
                disabled={isSubmitting}
                error={Boolean(errors.accountNumber)}
                {...register('accountNumber')}
              />
            </FormField>

            <FormField
              label="Tên chủ tài khoản"
              htmlFor={`refund-account-holder-${bookingId}`}
              required
              error={errors.accountHolderName?.message}
            >
              <Input
                id={`refund-account-holder-${bookingId}`}
                placeholder="VD: NGUYEN VAN A"
                maxLength={150}
                autoComplete="name"
                disabled={isSubmitting}
                error={Boolean(errors.accountHolderName)}
                {...register('accountHolderName')}
              />
            </FormField>
          </div>

          <p className="text-[11px] text-neutral-500 leading-relaxed">
            Số tài khoản (6–30 ký tự, giữ nguyên chữ số 0 ở đầu nếu có) được mã
            hóa bảo mật và chỉ hiển thị cho quản trị viên xử lý hoàn tiền. Không
            ghi số tài khoản vào ô tên ngân hàng hoặc tên chủ tài khoản.
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {isUpdatingExisting && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isSubmitting}
                onClick={handleCancelEdit}
              >
                Hủy
              </Button>
            )}
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isSubmitting}
            >
              {isUpdatingExisting
                ? 'Lưu thay đổi tài khoản'
                : 'Lưu tài khoản nhận hoàn'}
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}

export default RefundBankAccountSection
