// Phân biệt nghĩa vụ hoàn của giao dịch và kết quả từng lệnh hoàn.
export function getRefundDetails(payment) {
  const { status, allocationStatus, remainingRefundVnd: remaining, refundDueVnd: due,
    customerRefundBankAccount: account, hasPendingRefund } = payment
  const refunds = payment.refunds ?? []
  const open = refunds.find(r => r.status === 'PENDING' || r.status === 'UNKNOWN')
  const pending = Boolean(hasPendingRefund || open)
  const canCreate = status === 'SUCCEEDED' && allocationStatus !== 'UNRESOLVED' &&
    remaining > 0 && !pending && Boolean(account)
  const unresolved = allocationStatus === 'UNRESOLVED' || due == null || remaining == null
  const settled = status === 'SUCCEEDED' && !unresolved && !pending && due > 0 && remaining === 0
  const latest = refunds.at(-1)
  const snapshot = open ?? (settled ? refunds.findLast(r => r.status === 'SUCCEEDED') : null)

  return {
    open, canCreate, pending, settled, unresolved, snapshot,
    visible: Boolean(due > 0 || remaining < 0 || refunds.length || pending || payment.refundedAmountVnd > 0),
    previous: canCreate && changedAfterFailure(account, latest) ? latest : null,
  }
}

// Chỉ so sánh được ngân hàng và 4 số cuối của tài khoản trong lệnh cũ.
function changedAfterFailure(account, previous) {
  if (previous?.status !== 'FAILED' || !(Date.parse(account.updatedAt) > Date.parse(previous.updatedAt))) return false
  const bankChanged = account.bankName && previous.bankNameSnapshot && account.bankName !== previous.bankNameSnapshot
  const lastDigits = value => value?.match(/\d{4}$/)?.[0]
  const current = lastDigits(account.maskedAccountNumber ?? account.accountNumber)
  const old = lastDigits(previous.maskedAccountNumberSnapshot)
  return bankChanged || (current && old && current !== old)
}
