const VNPAY_RESPONSE_LABELS = {
  '00': 'Giao dịch thành công',
  '07': 'Giao dịch bị nghi ngờ bất thường',
  '09': 'Thẻ / tài khoản chưa đăng ký Internet Banking',
  '10': 'Xác thực thông tin thẻ không đúng quá 3 lần',
  '11': 'Đã hết hạn chờ thanh toán',
  '12': 'Thẻ / tài khoản bị khóa',
  '13': 'Nhập sai mật khẩu xác thực giao dịch (OTP)',
  '24': 'Khách hàng hủy giao dịch',
  '51': 'Tài khoản không đủ số dư',
  '65': 'Vượt quá hạn mức giao dịch trong ngày',
  '75': 'Ngân hàng thanh toán đang bảo trì',
  '79': 'Nhập sai mật khẩu thanh toán quá số lần quy định',
  '91': 'Không tìm thấy giao dịch trên cổng thanh toán',
}

export const extractReadableEvidence = (verifiedPayload) => {
  if (!verifiedPayload) return {}
  try {
    const parsed =
      typeof verifiedPayload === 'object'
        ? verifiedPayload
        : JSON.parse(verifiedPayload)
    if (!parsed || typeof parsed !== 'object') return {}

    let amountVnd = null
    if (parsed.vnp_Amount != null && /^\d+$/.test(String(parsed.vnp_Amount))) {
      const raw = Number(parsed.vnp_Amount)
      if (raw > 0) amountVnd = Math.round(raw / 100)
    } else if (parsed.amountVnd != null && Number(parsed.amountVnd) > 0) {
      amountVnd = Number(parsed.amountVnd)
    }

    const bankInfo = [parsed.vnp_BankCode, parsed.vnp_CardType]
      .map((item) => (item ? String(item).trim() : ''))
      .filter(Boolean)
      .join(' · ')

    const rc = parsed.vnp_ResponseCode ? String(parsed.vnp_ResponseCode).trim() : ''
    const ts = parsed.vnp_TransactionStatus
      ? String(parsed.vnp_TransactionStatus).trim()
      : ''

    let gatewayOutcome = ''
    // Khi truy vấn, mã phản hồi 00 chưa đủ để kết luận giao dịch thành công.
    if (rc === '00') {
      if (!ts || ts === '00') gatewayOutcome = VNPAY_RESPONSE_LABELS['00']
    } else if (rc && VNPAY_RESPONSE_LABELS[rc]) {
      gatewayOutcome = VNPAY_RESPONSE_LABELS[rc]
    } else if (ts && VNPAY_RESPONSE_LABELS[ts]) {
      gatewayOutcome = VNPAY_RESPONSE_LABELS[ts]
    } else if (rc || ts) {
      gatewayOutcome = `Giao dịch không thành công (mã ${rc || ts})`
    }

    const txNo =
      parsed.vnp_TransactionNo && String(parsed.vnp_TransactionNo).trim() !== '0'
        ? String(parsed.vnp_TransactionNo).trim()
        : ''

    return { amountVnd, bankInfo, gatewayOutcome, txNo, responseCode: rc, transactionStatus: ts, payload: parsed }
  } catch {
    return {}
  }
}
