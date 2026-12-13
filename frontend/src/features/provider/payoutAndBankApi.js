import { z } from 'zod'
import { http, unwrapResponse } from '../../lib/http'

const ACCOUNT_NUMBER_RE = /^[A-Za-z0-9]{6,30}$/
const ACCOUNT_HOLDER_RE = /^[A-Za-z ]{2,200}$/

const normalizeAccountNumber = (val = '') =>
  String(val).replace(/\s+/g, '').toUpperCase()

const normalizeAccountHolder = (val = '') =>
  String(val)
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[đĐ]/g, 'D')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()

export const providerBankAccountSchema = z
  .object({
    bankCode: z
      .string()
      .max(50, 'Tên hoặc mã ngân hàng tối đa 50 ký tự.')
      .refine((val) => !/[\r\n]/.test(val), 'Mã ngân hàng phải nằm trên một dòng.')
      .transform((val) => val.trim())
      .pipe(
        z
          .string()
          .min(2, 'Vui lòng nhập tên hoặc mã ngân hàng (2–50 ký tự).')
          .max(50, 'Tên hoặc mã ngân hàng tối đa 50 ký tự.')
      ),
    accountNumber: z
      .string()
      .max(40, 'Số tài khoản tối đa 40 ký tự.')
      .refine(
        (val) => ACCOUNT_NUMBER_RE.test(String(val).replace(/\s+/g, '')),
        'Số tài khoản phải gồm 6–30 chữ số hoặc chữ cái không dấu.'
      ),
    accountHolderName: z
      .string()
      .max(200, 'Tên chủ tài khoản tối đa 200 ký tự.')
      .refine(
        (val) => ACCOUNT_HOLDER_RE.test(normalizeAccountHolder(val)),
        'Tên chủ tài khoản chỉ gồm chữ cái và khoảng trắng (2–200 ký tự).'
      ),
  })
  .superRefine((values, ctx) => {
    const normalizedNum = normalizeAccountNumber(values.accountNumber)
    if (!normalizedNum) return

    if (values.bankCode.replace(/\s+/g, '').toUpperCase().includes(normalizedNum)) {
      ctx.addIssue({
        code: 'custom',
        path: ['bankCode'],
        message: 'Tên ngân hàng không được chứa số tài khoản.',
      })
    }

    if (
      normalizeAccountHolder(values.accountHolderName)
        .replace(/\s+/g, '')
        .includes(normalizedNum)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['accountHolderName'],
        message: 'Tên chủ tài khoản không được chứa số tài khoản.',
      })
    }
  })

/**
 * UC44 — Lấy thông tin tài khoản nhận tiền hiện tại của Nhà cung cấp.
 */
export const getProviderBankAccount = async (config = {}) => {
  const response = await http.get('/v1/provider/bank-account', {
    signal: config.signal,
  })
  return unwrapResponse(response.data)
}

/**
 * UC44 — Khai báo hoặc cập nhật tài khoản nhận tiền của Nhà cung cấp.
 */
export const upsertProviderBankAccount = async ({
  bankCode,
  accountNumber,
  accountHolderName,
}) => {
  const response = await http.put('/v1/provider/bank-account', {
    bankCode: String(bankCode || '').trim(),
    accountNumber: String(accountNumber || '').replace(/\s+/g, ''),
    accountHolderName: String(accountHolderName || '').trim(),
  })
  return {
    data: unwrapResponse(response.data),
    message:
      response.data?.message || 'Đã cập nhật tài khoản ngân hàng nhận tiền.',
  }
}

/**
 * UC48 — Lấy danh sách lịch sử các lần nhận tiền chi trả của Nhà cung cấp.
 */
export const getProviderPayouts = async (filter = {}, config = {}) => {
  const params = {
    page: filter.page ?? 0,
    size: filter.size ?? 15,
  }
  if (filter.status && filter.status !== 'ALL') {
    params.status = filter.status
  }

  const response = await http.get('/v1/provider/payouts', {
    params,
    signal: config.signal,
  })
  const unwrapped = unwrapResponse(response.data)
  const items = Array.isArray(unwrapped)
    ? unwrapped
    : unwrapped?.items || unwrapped?.content || []

  return {
    items,
    page: unwrapped?.page ?? params.page,
    size: unwrapped?.size ?? params.size,
    totalElements: unwrapped?.totalElements ?? items.length,
    totalPages: unwrapped?.totalPages ?? (items.length > 0 ? 1 : 0),
  }
}
