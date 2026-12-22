import crypto from 'node:crypto'
import { test, expect } from '@playwright/test'
import {
  API_URL,
  BACKEND_URL,
  cleanupE2eDatabase,
  createApiCustomer,
  createEphemeralAdmin,
  fetchOtpFromMailpit,
  formatIsoDatePlusDays,
  promoteBookingConfirmedWithDepositPayment,
  runSql,
  sqlQuote,
} from './helpers/testEnv.js'

const RUN_ID = Date.now()
const CUSTOMER1_EMAIL = `e2e.c1.${RUN_ID}@nestify.local`
const CUSTOMER1_PASS_OLD = 'Password123!'
const CUSTOMER1_PASS_NEW = 'NewCustPass456!'

const CUSTOMER2_EMAIL = `e2e.c2.${RUN_ID}@nestify.local`
const CUSTOMER2_PASS = 'Password123!'

const PROVIDER_EMAIL = `e2e.prov.${RUN_ID}@nestify.local`
const PROVIDER_RESET_PASS = 'ProviderReset789!'

const ADMIN_EMAIL = `e2e.admin.${RUN_ID}@nestify.local`
const ADMIN_PASSWORD = 'AdminPass123!'

const VNPAY_TMN_CODE = 'LGMXGBXT'
const VNPAY_HASH_SECRET = 'KARDCZMSKKFQHVTGCPVKVBSLHNBUMRQW'

const TODAY = formatIsoDatePlusDays(0)
const DAY1 = formatIsoDatePlusDays(1)
const DAY2 = formatIsoDatePlusDays(2)

const parseSqlId = (raw) => {
  const line = String(raw || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => /^\d+$/.test(l))
  if (!line) {
    throw new Error(`Expected numeric id from psql, got: ${JSON.stringify(raw)}`)
  }
  return Number(line)
}

/**
 * Ký và gọi thật GET /api/payments/vnpay/ipn giống cổng VNPay v2.1.0 (HMAC-SHA512).
 */
async function sendSignedVnpayIpn({
  merchantReference,
  amountVnd,
  responseCode = '00',
  transactionStatus = '00',
  transactionNo = String(Date.now()).slice(-10),
}) {
  const vnNow = new Date(Date.now() + 7 * 3600 * 1000)
  const pad2 = (n) => String(n).padStart(2, '0')
  const payDate =
    `${vnNow.getUTCFullYear()}${pad2(vnNow.getUTCMonth() + 1)}${pad2(vnNow.getUTCDate())}` +
    `${pad2(vnNow.getUTCHours())}${pad2(vnNow.getUTCMinutes())}${pad2(vnNow.getUTCSeconds())}`

  const params = {
    vnp_Amount: String(Number(amountVnd) * 100),
    vnp_BankCode: 'NCB',
    vnp_CardType: 'ATM',
    vnp_OrderInfo: `ThanhToan_${merchantReference}`,
    vnp_PayDate: payDate,
    vnp_ResponseCode: responseCode,
    vnp_TmnCode: VNPAY_TMN_CODE,
    vnp_TransactionNo: transactionNo,
    vnp_TransactionStatus: transactionStatus,
    vnp_TxnRef: merchantReference,
  }

  // Giống VnpaySigner.buildSortedEncodedQuery (ASCII sort + URLEncoder)
  const sortedKeys = Object.keys(params).sort()
  const encodedQuery = sortedKeys
    .map(
      (k) =>
        `${encodeURIComponent(k)}=${encodeURIComponent(params[k]).replace(/%20/g, '+')}`
    )
    .join('&')

  const secureHash = crypto
    .createHmac('sha512', VNPAY_HASH_SECRET)
    .update(encodedQuery, 'utf8')
    .digest('hex')

  const url = `${BACKEND_URL}/api/payments/vnpay/ipn?${encodedQuery}&vnp_SecureHash=${secureHash}`
  const res = await fetch(url)
  const body = await res.json()
  return { status: res.status, body }
}

/**
 * Helper tạo 1 NCC đã duyệt (còn must_change_password = true) qua API thật.
 */
async function createApprovedProviderViaApi({
  adminEmail,
  adminPassword,
  providerEmail,
}) {
  const jar = new Map()
  const mergeCookies = (res) => {
    for (const raw of res.headers.getSetCookie?.() || []) {
      const pair = raw.split(';')[0]
      const eq = pair.indexOf('=')
      if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
    }
  }
  const cookieHeader = () =>
    Array.from(jar.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ')
  const getCsrf = async () => {
    const r = await fetch(`${API_URL}/auth/csrf`, {
      headers: { Cookie: cookieHeader() },
    })
    mergeCookies(r)
    return await r.json()
  }

  // 1. Nộp hồ sơ NCC
  let csrf = await getCsrf()
  const applyRes = await fetch(`${API_URL}/provider-applications`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader(),
      [csrf.headerName || 'X-CSRF-TOKEN']: csrf.token,
    },
    body: JSON.stringify({
      email: providerEmail,
      applicantName: `NCC E2E ${RUN_ID}`,
      phone: '0988777666',
      businessName: `Cơ sở Điện Lạnh E2E ${RUN_ID}`,
      description: 'Chuyên sửa chữa vệ sinh thiết bị điện lạnh tại nhà.',
      city: 'Hà Nội',
      documentUrl: 'https://drive.google.com/file/d/e2e-license-doc-001/view',
    }),
  })
  if (applyRes.status !== 201) {
    throw new Error(`Apply provider failed: ${applyRes.status} ${await applyRes.text()}`)
  }
  const applyData = await applyRes.json()

  // 2. Xác thực OTP hồ sơ NCC từ Mailpit
  const { otp } = await fetchOtpFromMailpit(providerEmail)
  csrf = await getCsrf()
  const verifyRes = await fetch(`${API_URL}/provider-applications/verify-email`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader(),
      [csrf.headerName || 'X-CSRF-TOKEN']: csrf.token,
    },
    body: JSON.stringify({
      email: providerEmail,
      code: otp,
      registrationToken: applyData.registrationToken ?? applyData.verificationToken,
    }),
  })
  if (!verifyRes.ok) {
    throw new Error(`Verify provider failed: ${verifyRes.status} ${await verifyRes.text()}`)
  }

  const applicationId = Number(
    runSql(`SELECT id FROM provider_applications WHERE email = ${sqlQuote(providerEmail)} ORDER BY id DESC LIMIT 1;`)
  )

  // 3. Admin đăng nhập và duyệt hồ sơ
  jar.clear()
  csrf = await getCsrf()
  const adminLoginRes = await fetch(`${API_URL}/auth/login/admin`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader(),
      [csrf.headerName || 'X-CSRF-TOKEN']: csrf.token,
    },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  })
  mergeCookies(adminLoginRes)
  if (!adminLoginRes.ok) {
    throw new Error(`Admin login failed: ${adminLoginRes.status}`)
  }
  const adminLogin = await adminLoginRes.json()
  const adminToken = adminLogin.accessToken

  csrf = await getCsrf()
  const approveRes = await fetch(
    `${API_URL}/admin/provider-applications/${applicationId}/approve`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        Cookie: cookieHeader(),
        [csrf.headerName || 'X-CSRF-TOKEN']: csrf.token,
      },
    }
  )
  if (!approveRes.ok) {
    throw new Error(`Approve provider failed: ${approveRes.status} ${await approveRes.text()}`)
  }

  const providerId = Number(
    runSql(`SELECT id FROM accounts WHERE email = ${sqlQuote(providerEmail)};`)
  )
  return { providerId, applicationId }
}

async function uiLoginCustomer(page, email, password) {
  await page.goto('/login')
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(password)
  const loginResPromise = page.waitForResponse(
    (res) => res.url().includes('/api/auth/login') && res.request().method() === 'POST'
  )
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  return await loginResPromise
}

async function uiLogoutFromAccountMenu(page) {
  const menuTrigger = page.locator('header button[aria-haspopup="menu"]').first()
  await menuTrigger.click()
  await page.getByRole('menuitem', { name: 'Đăng xuất' }).click()
  await expect(menuTrigger).toHaveCount(0)
}

async function fillResetOtp(page, otp) {
  for (let i = 0; i < 6; i += 1) {
    await page.locator(`#reset-otp-${i}`).fill(otp[i])
  }
}

test.describe.serial('Nestify FE — Full Automated E2E Checklist (UC04 + UC43 + UC45)', () => {
  /** @type {import('@playwright/test').BrowserContext} */
  let context
  /** @type {import('@playwright/test').Page} */
  let page

  const pageErrors = []
  const unexpectedServerErrors = []

  let customer1Id = null
  let providerId = null
  let categoryId = null
  let serviceId = null

  // Các đơn dùng cho UC43 & UC45
  let bookingAId = null // Đơn COMPLETED nợ 70% quá hạn -> trả thật qua VNPay IPN
  let bookingACode = ''
  let balancePayment1Id = null
  let balancePayment1Ref = ''
  let balancePayment1Key = ''
  let balancePayment2Id = null
  let balancePayment2Ref = ''

  let bookingBId = null // Đơn CANCELLED có hoàn vượt nghĩa vụ (-50.000đ) + RETURN_REQUIRED refund PENDING
  let bookingCId = null // Đơn có lượt UNKNOWN (receivedAmountVnd=null, totalRefundDueVnd=null)

  test.beforeAll(async ({ browser }) => {
    const healthRes = await fetch(`${BACKEND_URL}/api/health`)
    expect(healthRes.ok).toBeTruthy()

    // Tạo Admin tạm, 2 Khách hàng, 1 NCC đã duyệt (còn must_change_password=true)
    createEphemeralAdmin(ADMIN_EMAIL, ADMIN_PASSWORD)

    await createApiCustomer({
      email: CUSTOMER1_EMAIL,
      password: CUSTOMER1_PASS_OLD,
      displayName: `Khách E2E 1 ${RUN_ID}`,
      phone: '0901234567',
    })
    await createApiCustomer({
      email: CUSTOMER2_EMAIL,
      password: CUSTOMER2_PASS,
      displayName: `Khách E2E 2 ${RUN_ID}`,
      phone: '0907654321',
    })

    customer1Id = Number(
      runSql(`SELECT id FROM accounts WHERE email = ${sqlQuote(CUSTOMER1_EMAIL)};`)
    )

    const prov = await createApprovedProviderViaApi({
      adminEmail: ADMIN_EMAIL,
      adminPassword: ADMIN_PASSWORD,
      providerEmail: PROVIDER_EMAIL,
    })
    providerId = prov.providerId

    // Seed danh mục + dịch vụ PUBLISHED (1.000.000 đ -> cọc 300k, phần còn lại 700k) + lịch rảnh DAY1, DAY2
    categoryId = parseSqlId(
      runSql(`
        INSERT INTO categories (name, slug, sort_order, is_active, created_at, updated_at)
        VALUES (${sqlQuote(`Danh mục E2E ${RUN_ID}`)}, ${sqlQuote(`e2e-cat-${RUN_ID}`)}, 0, TRUE, NOW(), NOW())
        RETURNING id;
      `)
    )

    serviceId = parseSqlId(
      runSql(`
        INSERT INTO services (provider_id, category_id, title, description, base_price_vnd, duration_minutes, status, created_at, updated_at)
        VALUES (${providerId}, ${categoryId}, ${sqlQuote(`Vệ sinh điều hòa E2E ${RUN_ID}`)},
                'Gói vệ sinh và kiểm tra điều hòa chuyên sâu tại nhà cho kiểm thử tự động.',
                1000000, 60, 'PUBLISHED', NOW(), NOW())
        RETURNING id;
      `)
    )

    // Mở lịch rảnh cho ngày mai & ngày kia để đặt đơn test MD09
    runSql(`
      INSERT INTO provider_availability (provider_id, starts_at, ends_at, state, created_at, updated_at)
      VALUES
        (${providerId}, ${sqlQuote(`${DAY1.iso}T01:00:00Z`)}, ${sqlQuote(`${DAY1.iso}T11:00:00Z`)}, 'AVAILABLE', NOW(), NOW()),
        (${providerId}, ${sqlQuote(`${DAY2.iso}T01:00:00Z`)}, ${sqlQuote(`${DAY2.iso}T11:00:00Z`)}, 'AVAILABLE', NOW(), NOW());
    `)

    context = await browser.newContext({
      viewport: { width: 1366, height: 860 },
    })
    page = await context.newPage()

    page.on('pageerror', (err) => {
      pageErrors.push(String(err?.message || err))
    })
    page.on('response', (res) => {
      const status = res.status()
      if (status >= 500 && res.url().includes('/api/')) {
        unexpectedServerErrors.push(`${status} ${res.url()}`)
      }
    })
  })

  test.afterAll(async () => {
    try {
      await context?.close()
    } finally {
      cleanupE2eDatabase(RUN_ID)
    }
  })

  // =========================================================================
  // PHASE 1: OpenAPI & UC04 (QUÊN / ĐẶT LẠI MẬT KHẨU)
  // =========================================================================

  test('[OpenAPI] Đối soát Backend /v3/api-docs có đầy đủ endpoint UC04, UC43, UC45', async () => {
    const res = await fetch(`${BACKEND_URL}/v3/api-docs`)
    expect(res.ok).toBeTruthy()
    const spec = await res.json()
    const paths = spec.paths || {}

    expect(paths['/api/auth/forgot-password']?.post).toBeTruthy()
    expect(paths['/api/auth/reset-password']?.post).toBeTruthy()
    expect(paths['/api/v1/customer/payments']?.get).toBeTruthy()
    expect(paths['/api/v1/customer/payments/by-booking']?.get).toBeTruthy()
    expect(paths['/api/v1/customer/bookings/{bookingId}/payments']?.get).toBeTruthy()
    expect(paths['/api/v1/customer/bookings/{bookingId}/payments']?.post).toBeTruthy()
    expect(paths['/api/v1/customer/payments/{paymentId}']?.get).toBeTruthy()
    expect(paths['/api/v1/customer/payments/{paymentId}/sync']?.post).toBeTruthy()
  })

  test('[UC04-01] Điểm vào đúng vai trò (/login, /provider/login có link; /admin/login KHÔNG có) & Anti-Enumeration', async () => {
    // Admin login KHÔNG có link Quên mật khẩu
    await page.goto('/admin/login')
    await expect(page.getByRole('heading', { name: /Quản trị/i })).toBeVisible()
    await expect(page.getByRole('link', { name: /Quên mật khẩu/i })).toHaveCount(0)

    // Customer login có link Quên mật khẩu -> bấm vào /forgot-password
    await page.goto('/login')
    const forgotLink = page.getByRole('link', { name: 'Quên mật khẩu?' })
    await expect(forgotLink).toBeVisible()
    await forgotLink.click()
    await expect(page).toHaveURL(/\/forgot-password$/)
    await expect(page.getByRole('heading', { name: 'Quên mật khẩu' })).toBeVisible()

    // Anti-Enumeration: gửi email chưa từng đăng ký vẫn trả 200 trung tính & sang Bước 2
    const fakeEmail = `unknown.e2e.${RUN_ID}@nestify.local`
    const reqPromise = page.waitForResponse(
      (r) => r.url().includes('/api/auth/forgot-password') && r.request().method() === 'POST'
    )
    await page.locator('#forgot-email').fill(fakeEmail)
    await page.getByRole('button', { name: 'Gửi mã xác thực' }).click()
    const res = await reqPromise
    expect(res.status()).toBe(200)

    await expect(page.getByRole('heading', { name: 'Đặt lại mật khẩu' })).toBeVisible()
    await expect(page.getByText(fakeEmail)).toBeVisible()
    await expect(page.getByRole('button', { name: /Gửi lại sau \d+s/i })).toBeDisabled()
    await expect(page.getByText(/không tồn tại/i)).toHaveCount(0)

    // Bấm Đổi email quay lại Bước 1
    await page.getByRole('button', { name: 'Đổi email' }).click()
    await expect(page.getByRole('heading', { name: 'Quên mật khẩu' })).toBeVisible()
  })

  test('[UC04-02] Khách hàng quên mật khẩu end-to-end qua Mailpit (PASSWORD_UNCHANGED giữ OTP, đặt lại thành công, thu hồi refresh cũ)', async ({ browser }) => {
    // Mở context phụ đăng nhập trước khi reset để chứng minh refresh token cũ bị thu hồi
    const staleCtx = await browser.newContext()
    const stalePage = await staleCtx.newPage()
    const staleLoginRes = await uiLoginCustomer(stalePage, CUSTOMER1_EMAIL, CUSTOMER1_PASS_OLD)
    expect(staleLoginRes.status()).toBe(200)
    await expect(stalePage).toHaveURL(/\/$/)

    // Context chính đi từ /login -> Quên mật khẩu
    await page.goto('/login')
    await page.getByRole('link', { name: 'Quên mật khẩu?' }).click()

    const beforeMailIso = new Date().toISOString()
    await page.locator('#forgot-email').fill(CUSTOMER1_EMAIL)
    await page.getByRole('button', { name: 'Gửi mã xác thực' }).click()
    await expect(page.getByRole('heading', { name: 'Đặt lại mật khẩu' })).toBeVisible()

    // Lấy OTP thật từ Mailpit
    const { otp } = await fetchOtpFromMailpit(CUSTOMER1_EMAIL, {
      afterIso: beforeMailIso,
    })
    expect(otp).toMatch(/^\d{6}$/)
    await fillResetOtp(page, otp)

    // 1. Test client-side validation xác nhận mật khẩu không khớp
    await page.locator('#reset-new-password').fill(CUSTOMER1_PASS_NEW)
    await page.locator('#reset-confirm-password').fill('KhongKhop123!')
    await page.getByRole('button', { name: 'Đặt lại mật khẩu' }).click()
    await expect(page.getByText('Mật khẩu xác nhận không khớp')).toBeVisible()

    // 2. Test PASSWORD_UNCHANGED: nhập trùng mật khẩu cũ -> lỗi ở newPassword NHƯNG OTP 6 ô GIỮ NGUYÊN
    await page.locator('#reset-new-password').fill(CUSTOMER1_PASS_OLD)
    await page.locator('#reset-confirm-password').fill(CUSTOMER1_PASS_OLD)
    const unchangedPromise = page.waitForResponse(
      (r) => r.url().includes('/api/auth/reset-password') && r.request().method() === 'POST'
    )
    await page.getByRole('button', { name: 'Đặt lại mật khẩu' }).click()
    const unchangedRes = await unchangedPromise
    expect(unchangedRes.status()).toBe(400)
    const unchangedBody = await unchangedRes.json()
    expect(unchangedBody.code).toBe('PASSWORD_UNCHANGED')

    for (let i = 0; i < 6; i += 1) {
      await expect(page.locator(`#reset-otp-${i}`)).toHaveValue(otp[i])
    }

    // 3. Nhập mật khẩu mới hợp lệ (không cần nhập lại OTP) -> 200 OK -> về /login
    await page.locator('#reset-new-password').fill(CUSTOMER1_PASS_NEW)
    await page.locator('#reset-confirm-password').fill(CUSTOMER1_PASS_NEW)
    const resetPromise = page.waitForResponse(
      (r) => r.url().includes('/api/auth/reset-password') && r.request().method() === 'POST'
    )
    await page.getByRole('button', { name: 'Đặt lại mật khẩu' }).click()
    const resetRes = await resetPromise
    expect(resetRes.status()).toBe(200)
    await expect(page).toHaveURL(/\/login$/)

    // 4. Kiểm tra mật khẩu cũ bị từ chối (401), mật khẩu mới đăng nhập thành công (200)
    const oldLoginRes = await uiLoginCustomer(page, CUSTOMER1_EMAIL, CUSTOMER1_PASS_OLD)
    expect(oldLoginRes.status()).toBe(401)

    const newLoginRes = await uiLoginCustomer(page, CUSTOMER1_EMAIL, CUSTOMER1_PASS_NEW)
    expect(newLoginRes.status()).toBe(200)
    await expect(page).toHaveURL(/\/$/)
    await uiLogoutFromAccountMenu(page)

    // 5. Kiểm tra phiên cũ trên staleCtx bị thu hồi khi F5 (refresh -> 401)
    const staleRefreshPromise = stalePage.waitForResponse(
      (r) => r.url().includes('/api/auth/refresh') && r.request().method() === 'POST'
    )
    await stalePage.reload()
    const staleRefreshRes = await staleRefreshPromise
    expect(staleRefreshRes.status()).toBe(401)
    await staleCtx.close()
  })

  test('[UC04-03] NCC quên mật khẩu (khi còn must_change_password=true) -> về /provider/login & đăng nhập thẳng /provider', async () => {
    await page.goto('/provider/login')
    const provForgotLink = page.getByRole('link', { name: 'Quên mật khẩu?' })
    await expect(provForgotLink).toBeVisible()
    await provForgotLink.click()
    await expect(page).toHaveURL(/\/forgot-password$/)

    const beforeMailIso = new Date().toISOString()
    await page.locator('#forgot-email').fill(PROVIDER_EMAIL)
    await page.getByRole('button', { name: 'Gửi mã xác thực' }).click()
    await expect(page.getByRole('heading', { name: 'Đặt lại mật khẩu' })).toBeVisible()

    const { otp } = await fetchOtpFromMailpit(PROVIDER_EMAIL, {
      afterIso: beforeMailIso,
    })
    await fillResetOtp(page, otp)
    await page.locator('#reset-new-password').fill(PROVIDER_RESET_PASS)
    await page.locator('#reset-confirm-password').fill(PROVIDER_RESET_PASS)

    const resetPromise = page.waitForResponse(
      (r) => r.url().includes('/api/auth/reset-password') && r.request().method() === 'POST'
    )
    await page.getByRole('button', { name: 'Đặt lại mật khẩu' }).click()
    const resetRes = await resetPromise
    expect(resetRes.status()).toBe(200)

    // Phải quay về đúng cổng /provider/login (KHÔNG phải /login)
    await expect(page).toHaveURL(/\/provider\/login$/)

    // Đăng nhập thẳng vào /provider mà không bị ép đổi mật khẩu lần đầu nữa
    await page.locator('#provider-email').fill(PROVIDER_EMAIL)
    await page.locator('#provider-password').fill(PROVIDER_RESET_PASS)
    await page.getByRole('button', { name: 'Đăng nhập Đối tác' }).click()
    await expect(page).toHaveURL(/\/provider$/)
    await uiLogoutFromAccountMenu(page)
  })

  test('[UC04-04] Nhập sai OTP 5 lần (OTP_ATTEMPTS_EXCEEDED) -> xóa trắng 6 ô OTP & mở nút "Gửi lại mã"', async () => {
    await page.goto('/forgot-password')
    const beforeMailIso = new Date().toISOString()
    await page.locator('#forgot-email').fill(CUSTOMER2_EMAIL)
    await page.getByRole('button', { name: 'Gửi mã xác thực' }).click()
    await expect(page.getByRole('heading', { name: 'Đặt lại mật khẩu' })).toBeVisible()

    const { otp } = await fetchOtpFromMailpit(CUSTOMER2_EMAIL, {
      afterIso: beforeMailIso,
    })
    const wrongOtp = otp === '000000' ? '999999' : '000000'

    await page.locator('#reset-new-password').fill('AnotherStrongPass9!')
    await page.locator('#reset-confirm-password').fill('AnotherStrongPass9!')

    let lastStatus = 0
    let lastCode = ''
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await fillResetOtp(page, wrongOtp)
      const resPromise = page.waitForResponse(
        (r) => r.url().includes('/api/auth/reset-password') && r.request().method() === 'POST'
      )
      await page.getByRole('button', { name: 'Đặt lại mật khẩu' }).click()
      const res = await resPromise
      lastStatus = res.status()
      const json = await res.json()
      lastCode = json.code
    }

    expect(lastStatus).toBe(429)
    expect(lastCode).toBe('OTP_ATTEMPTS_EXCEEDED')

    // Cả 6 ô OTP phải bị xóa trắng và nút "Gửi lại mã" được mở khóa ngay
    for (let i = 0; i < 6; i += 1) {
      await expect(page.locator(`#reset-otp-${i}`)).toHaveValue('')
    }
    await expect(page.getByRole('button', { name: 'Gửi lại mã' })).toBeEnabled()
  })

  // =========================================================================
  // PHASE 2: UC43 (THANH TOÁN 70% CÒN LẠI + QUÁ HẠN MD09 + VNPAY IPN THẬT)
  // =========================================================================

  test('[UC43-01 + MD09] Đơn COMPLETED quá hạn 70%: chặn đặt đơn mới sạch + hiện cảnh báo nhưng VẪN BẬT nút trả 70% + tạo lượt BALANCE thật', async () => {
    // Tạo Đơn A đã COMPLETED (cọc 300k đã APPLIED, 700k chưa trả, balance_due_at đã quá hạn 2 giờ!)
    bookingACode = `BK-E2E-A-${String(RUN_ID).slice(-6)}`
    bookingAId = parseSqlId(
      runSql(`
        INSERT INTO bookings (
          booking_code, customer_id, provider_id, service_id,
          service_title_snapshot, duration_minutes_snapshot,
          starts_at, ends_at, recipient_name, recipient_phone,
          address_line, ward, city,
          total_amount_vnd, deposit_percent, deposit_amount_vnd, balance_amount_vnd,
          platform_fee_percent, early_refund_percent,
          late_refund_percent, cancel_cutoff_minutes,
          provider_refund_percent, system_refund_percent,
          request_expires_at, status, settlement_status, completed_at, balance_due_at,
          client_request_key, version, created_at, updated_at
        )
        VALUES (
          ${sqlQuote(bookingACode)}, ${customer1Id}, ${providerId}, ${serviceId},
          ${sqlQuote(`Vệ sinh điều hòa E2E ${RUN_ID}`)}, 60,
          NOW() - INTERVAL '28 hours', NOW() - INTERVAL '27 hours',
          'Khách E2E 1', '0901234567',
          '12 Trần Duy Hưng', 'Trung Hòa', 'Hà Nội',
          1000000, 30, 300000, 700000,
          20, 50, 0, 30, 100, 100,
          NOW() - INTERVAL '28 hours 30 minutes', 'PENDING_DEPOSIT', 'DRAFT', NOW() - INTERVAL '26 hours', NOW() - INTERVAL '2 hours',
          ${sqlQuote(crypto.randomUUID())}, 0, NOW() - INTERVAL '29 hours', NOW()
        )
        RETURNING id;
      `)
    )

    // Gắn giao dịch cọc 300k SUCCEEDED + APPLIED và chuyển Đơn A sang COMPLETED
    promoteBookingConfirmedWithDepositPayment(bookingAId, customer1Id, 300000, {
      shiftToNow: false,
    })
    runSql(`
      UPDATE bookings
         SET status = 'COMPLETED',
             completed_at = NOW() - INTERVAL '26 hours',
             balance_due_at = NOW() - INTERVAL '2 hours',
             updated_at = NOW()
       WHERE id = ${bookingAId};
    `)

    // Đăng nhập Khách 1 bằng mật khẩu mới vừa đặt lại ở UC04
    const loginRes = await uiLoginCustomer(page, CUSTOMER1_EMAIL, CUSTOMER1_PASS_NEW)
    expect(loginRes.status()).toBe(200)

    // 1. Test MD09 chặn đặt đơn mới ở CreateBookingPage (không gán nhầm lỗi vào trường bookingTime)
    await page.goto(`/booking/new?serviceId=${serviceId}`)
    await expect(
      page.getByRole('heading', { name: 'Đặt lịch dịch vụ tại nhà' })
    ).toBeVisible()

    // Chọn ngày mai & khung giờ khả dụng đầu tiên
    await page.locator('#bookingDate').fill(DAY1.vi)
    await page.locator('#bookingDate').blur()
    await expect(page.getByText(/Đang tải lịch/i)).toHaveCount(0, { timeout: 10000 })

    // Chọn khung giờ rảnh khả dụng (nút slot chip dạng HH:mm)
    const slotChip = page
      .locator('button[aria-pressed]')
      .filter({ hasText: /^\d{2}:\d{2}$/ })
      .first()
    await expect(slotChip).toBeVisible({ timeout: 10000 })
    await slotChip.click()

    await page.locator('#recipientName').fill('Khách Test MD09')
    await page.locator('#recipientPhone').fill('0901234567')
    await page.locator('#city').fill('Hà Nội')
    await page.locator('#addressLine').fill('99 Nguyễn Chí Thanh')

    const md09Promise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/customer/bookings') && r.request().method() === 'POST'
    )
    await page.getByRole('button', { name: 'Xác nhận & Gửi yêu cầu đặt lịch' }).click()
    const md09Res = await md09Promise
    expect(md09Res.status()).toBe(400)
    const md09Body = await md09Res.json()
    expect(md09Body.message).toMatch(/quá hạn thanh toán 70%/i)

    // Phải hiện toast lỗi và KHÔNG gắn nhầm vào lỗi trường giờ hẹn
    await expect(page.getByText(/quá hạn thanh toán 70%/i).first()).toBeVisible()
    await expect(
      page.locator('p.text-red-500, p.text-red-600').filter({ hasText: /quá hạn thanh toán 70%/i })
    ).toHaveCount(0)

    // 2. Mở chi tiết Đơn A: kiểm tra khối "Thanh toán 70% còn lại", cảnh báo quá hạn & nút VẪN BẬT
    await page.goto(`/customer/bookings/${bookingAId}`)
    await expect(page.getByRole('heading', { name: 'Thanh toán 70% còn lại' })).toBeVisible()
    await expect(page.getByText('700.000 đ').first()).toBeVisible()
    await expect(
      page.getByText('Quá hạn thanh toán 70% — vui lòng hoàn tất để tiếp tục đặt dịch vụ mới')
    ).toBeVisible()

    const payBalanceBtn = page.getByRole('button', { name: 'Thanh toán 70% qua VNPay' })
    await expect(payBalanceBtn).toBeEnabled()

    // Đặt sẵn 1 khóa DEPOSIT cũ trong sessionStorage để chứng minh BALANCE dùng khóa riêng không bị trùng!
    const oldDepositKey = crypto.randomUUID()
    await page.evaluate(
      ({ id, key }) => sessionStorage.setItem(`nestify_deposit_req_${id}`, key),
      { id: bookingAId, key: oldDepositKey }
    )

    // Chặn browser điều hướng thật ra cổng sandbox.vnpaytest.vn bên ngoài để giữ phiên test mượt
    await page.route('https://sandbox.vnpaytest.vn/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>VNPay Sandbox Stub</body></html>' })
    )

    // Đọc nguyên văn response thật từ Spring Boot bằng route.fetch() trước khi window.location.assign điều hướng
    let capturedPaymentPost = null
    await page.route(`**/api/v1/customer/bookings/${bookingAId}/payments`, async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue()
        return
      }
      const response = await route.fetch()
      const json = await response.json()
      capturedPaymentPost = {
        status: response.status(),
        reqBody: route.request().postDataJSON(),
        json,
      }
      await route.fulfill({ response })
    })

    await payBalanceBtn.click()
    await expect.poll(() => capturedPaymentPost, { timeout: 15000 }).not.toBeNull()
    expect(capturedPaymentPost.status).toBe(201)

    const reqBody = capturedPaymentPost.reqBody
    expect(reqBody.kind).toBe('BALANCE')
    expect(reqBody.clientRequestKey).toBeTruthy()
    expect(reqBody.clientRequestKey).not.toBe(oldDepositKey)
    balancePayment1Key = reqBody.clientRequestKey

    const balJson = capturedPaymentPost.json
    expect(balJson.data.kind).toBe('BALANCE')
    expect(balJson.data.expectedAmountVnd).toBe(700000)
    expect(balJson.data.paymentUrl).toContain('sandbox.vnpaytest.vn')

    balancePayment1Id = balJson.data.id
    balancePayment1Ref = balJson.data.merchantReference
    await page.unroute(`**/api/v1/customer/bookings/${bookingAId}/payments`)
  })

  test('[UC43-02] BALANCE FAILED -> /payments/result hiển thị copy 70% & Thử lại sinh UUID mới -> IPN thật xác minh 100% + Gỡ chặn MD09', async () => {
    // 1. Gửi IPN thật báo thẻ không đủ số dư (rc=51, ts=02) -> Backend chuyển BALANCE #1 sang FAILED
    const failedIpn = await sendSignedVnpayIpn({
      merchantReference: balancePayment1Ref,
      amountVnd: 700000,
      responseCode: '51',
      transactionStatus: '02',
    })
    expect(failedIpn.status).toBe(200)
    expect(failedIpn.body.RspCode).toBe('00')

    // 2. Mở /payments/result cho lượt BALANCE #1 -> kiểm tra đúng copy 70% (KHÔNG hard-code chữ "đặt cọc")
    await page.goto(`/payments/result?paymentId=${balancePayment1Id}`)
    await expect(page.getByText('Phần còn lại (70%)')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Chưa hoàn tất thanh toán 70%' })).toBeVisible()
    await expect(page.getByText('Số tiền còn lại yêu cầu')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Lịch sử thanh toán' })).toBeVisible()

    // Bấm "Thử thanh toán lại" -> sinh UUID mới & tạo lượt BALANCE #2 thành công (201)
    let capturedRetryPost = null
    await page.route(`**/api/v1/customer/bookings/${bookingAId}/payments`, async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue()
        return
      }
      const response = await route.fetch()
      const json = await response.json()
      capturedRetryPost = {
        status: response.status(),
        reqBody: route.request().postDataJSON(),
        json,
      }
      await route.fulfill({ response })
    })

    await page.getByRole('button', { name: 'Thử thanh toán lại' }).click()
    await expect.poll(() => capturedRetryPost, { timeout: 15000 }).not.toBeNull()
    expect(capturedRetryPost.status).toBe(201)

    const retryReqBody = capturedRetryPost.reqBody
    expect(retryReqBody.kind).toBe('BALANCE')
    expect(retryReqBody.clientRequestKey).not.toBe(balancePayment1Key)

    const retryJson = capturedRetryPost.json
    balancePayment2Id = retryJson.data.id
    balancePayment2Ref = retryJson.data.merchantReference
    await page.unroute(`**/api/v1/customer/bookings/${bookingAId}/payments`)

    // 3. Gửi IPN thật xác nhận thành công 700.000 đ (rc=00, ts=00) -> SUCCEEDED + APPLIED!
    const successIpn = await sendSignedVnpayIpn({
      merchantReference: balancePayment2Ref,
      amountVnd: 700000,
      responseCode: '00',
      transactionStatus: '00',
    })
    expect(successIpn.status).toBe(200)
    expect(successIpn.body.RspCode).toBe('00')

    // 4. Mở /payments/result cho lượt BALANCE #2 -> đúng tiêu đề 70% + 100%
    await page.goto(`/payments/result?paymentId=${balancePayment2Id}`)
    await expect(page.getByText('Thanh toán 70% phần còn lại thành công')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Đơn đã thanh toán đủ 100%' })).toBeVisible()
    await expect(page.getByText('700.000 đ').first()).toBeVisible()

    // 5. Bấm "Xem chi tiết đơn hàng" -> mất khối Thanh toán 70%, hiện "Đã thanh toán đủ 100%" + BookingPaymentsPanel đủ 3 lượt
    await page.getByRole('button', { name: 'Xem chi tiết đơn hàng' }).click()
    await expect(page).toHaveURL(new RegExp(`/customer/bookings/${bookingAId}$`))
    await expect(page.getByRole('button', { name: 'Thanh toán 70% qua VNPay' })).toHaveCount(0)
    await expect(page.getByText('Đã thanh toán đủ 100%')).toBeVisible()

    // Kiểm tra BookingPaymentsPanel trong BookingDetailPage
    await page.getByRole('button', { name: 'Xem giao dịch' }).click()
    const panel = page.locator('section[aria-labelledby="booking-payments-panel-heading"]')
    await expect(panel).toBeVisible()
    await expect(panel.getByText('1.000.000 đ').first()).toBeVisible() // Tổng thực thu 300k + 700k
    await expect(panel.getByText(balancePayment1Ref)).toBeVisible()
    await expect(panel.getByText(balancePayment2Ref)).toBeVisible()
    await expect(panel.getByText('Chưa xác định').first()).toBeVisible() // receivedAmountVnd=null ở lượt FAILED

    // 6. Gỡ chặn MD09: thử đặt đơn mới trên CreateBookingPage -> thành công ngay!
    await page.goto(`/booking/new?serviceId=${serviceId}`)
    await expect(
      page.getByRole('heading', { name: 'Đặt lịch dịch vụ tại nhà' })
    ).toBeVisible()
    await page.locator('#bookingDate').fill(DAY2.vi)
    await page.locator('#bookingDate').blur()
    await expect(page.getByText(/Đang tải lịch/i)).toHaveCount(0, { timeout: 10000 })

    const slotChip2 = page
      .locator('button[aria-pressed]')
      .filter({ hasText: /^\d{2}:\d{2}$/ })
      .first()
    await expect(slotChip2).toBeVisible({ timeout: 10000 })
    await slotChip2.click()

    await page.locator('#recipientName').fill('Khách Sau Khi Trả Nợ 70%')
    await page.locator('#recipientPhone').fill('0901234567')
    await page.locator('#city').fill('Hà Nội')
    await page.locator('#addressLine').fill('88 Láng Hạ')

    const unblockResPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/customer/bookings') && r.request().method() === 'POST'
    )
    await page.getByRole('button', { name: 'Xác nhận & Gửi yêu cầu đặt lịch' }).click()
    const unblockRes = await unblockResPromise
    expect([200, 201]).toContain(unblockRes.status())
    await expect(page).toHaveURL(/\/customer\/bookings\/\d+$/)

    await page.unroute('https://sandbox.vnpaytest.vn/**')
  })

  // =========================================================================
  // PHASE 3: UC45 (LỊCH SỬ THANH TOÁN & HOÀN TIỀN KHÁCH HÀNG)
  // =========================================================================

  test('[UC45-01] Menu AccountMenu -> /customer/payments, lọc URL + DateInputVi (không lệch ngày), Back/Forward & Làm mới CHỈ gọi GET', async () => {
    // Đi từ AccountMenu trên header
    const menuTrigger = page.locator('header button[aria-haspopup="menu"]').first()
    await menuTrigger.click()
    await page.getByRole('menuitem', { name: 'Lịch sử thanh toán' }).click()
    await expect(page).toHaveURL(/\/customer\/payments$/)
    await expect(page.getByRole('heading', { name: 'Lịch sử thanh toán' })).toBeVisible()

    const listCard = page.getByRole('region', { name: 'Danh sách thanh toán' })
    const order = listCard.getByRole('button').filter({ hasText: bookingACode })
    const filter = listCard.getByRole('button', { name: 'Bộ lọc', exact: true })
    const apply = listCard.getByRole('button', { name: 'Áp dụng' })
    await order.click()
    const balances = listCard.getByRole('button', { name: /Phần còn lại 70%/ })
    await expect(balances).toHaveCount(2)
    for (const [index, ref] of [balancePayment2Ref, balancePayment1Ref].entries()) {
      await balances.nth(index).click()
      await expect(page.getByRole('dialog').getByText(ref)).toBeVisible()
      await page.keyboard.press('Escape')
    }

    // Lọc để chọn đơn có BALANCE, khi mở đơn vẫn phải thấy cả lần đặt cọc.
    await filter.click()
    await page.locator('#filter-payment-kind').selectOption('BALANCE')
    await apply.click()
    await expect(page).toHaveURL(/kind=BALANCE/)
    await order.click()
    await expect(balances).toHaveCount(2)
    await expect(listCard.getByText('Đặt cọc 30%')).toBeVisible()

    // Lọc theo ngày hôm nay (dd/MM/yyyy) -> chứng minh createdTo exclusive đầu ngày mai không làm mất giao dịch hôm nay
    await filter.click()
    await page.locator('#filter-from-date').fill(TODAY.vi)
    await page.locator('#filter-to-date').fill(TODAY.vi)
    await page.keyboard.press('Escape')
    await apply.click()
    await expect(page).toHaveURL(new RegExp(`fromDate=${TODAY.iso}`))
    await expect(page).toHaveURL(new RegExp(`toDate=${TODAY.iso}`))
    await expect(order).toBeVisible()

    // Thử nhập mã đơn không hợp lệ (abc) -> báo lỗi inline
    await page.goto('/customer/payments?bookingId=abc')
    await expect(page.getByText('Mã số đơn phải là số nguyên dương.')).toBeVisible()

    // Đặt lại bộ lọc -> về sạch
    await page.getByRole('button', { name: 'Đặt lại bộ lọc' }).click()
    await expect(page).toHaveURL(/\/customer\/payments$/)

    await order.click()
    await listCard.getByRole('button', { name: 'Lọc theo đơn' }).click()
    await expect(page).toHaveURL(new RegExp(`bookingId=${bookingAId}`))
    await expect(page.locator('section[aria-labelledby="booking-payments-panel-heading"]')).toBeVisible()

    // Nút "Làm mới" CHỈ được gọi GET, TUYỆT ĐỐI KHÔNG gọi POST /sync
    let syncPostCalls = 0
    let getHistoryCalls = 0
    const onReq = (req) => {
      if (req.url().includes('/payments/') && req.url().endsWith('/sync') && req.method() === 'POST') {
        syncPostCalls += 1
      }
      if (req.url().endsWith(`/api/v1/customer/bookings/${bookingAId}/payments`) && req.method() === 'GET') {
        getHistoryCalls += 1
      }
    }
    page.on('request', onReq)
    await page.getByRole('button', { name: 'Làm mới' }).first().click()
    await page.waitForTimeout(700)
    page.off('request', onReq)

    expect(getHistoryCalls).toBeGreaterThanOrEqual(1)
    expect(syncPostCalls).toBe(0)

    // Back trình duyệt giữ đúng trạng thái URL trước đó
    await page.goBack()
    await expect(page).toHaveURL(/\/customer\/payments$/)
  })

  test('[UC45-02] Kiểm chứng bất biến tiền (null -> Chưa xác định, số âm -50.000 đ, RETURN_REQUIRED, Refund PENDING) & Cô lập vai trò', async () => {
    // 1. Seed Đơn B (CANCELLED) có:
    //    - Payment DEPOSIT SUCCEEDED+APPLIED 300k, refundDue=150k, Refund SUCCEEDED settled=200k => remainingRefundVnd = -50.000 đ!
    //    - Payment BALANCE SUCCEEDED+RETURN_REQUIRED 650k (AMOUNT_MISMATCH), Refund PENDING amount=650k, settled=NULL!
    const bookingBCode = `BK-E2E-B-${String(RUN_ID).slice(-6)}`
    bookingBId = parseSqlId(
      runSql(`
        INSERT INTO bookings (
          booking_code, customer_id, provider_id, service_id,
          service_title_snapshot, duration_minutes_snapshot,
          starts_at, ends_at, recipient_name, recipient_phone,
          address_line, ward, city,
          total_amount_vnd, deposit_percent, deposit_amount_vnd, balance_amount_vnd,
          platform_fee_percent, early_refund_percent,
          late_refund_percent, cancel_cutoff_minutes,
          provider_refund_percent, system_refund_percent,
          request_expires_at, status, settlement_status,
          termination_kind, termination_actor_type, terminated_by_account_id,
          termination_reason_code, termination_reason, terminated_at, refund_percent,
          client_request_key, version, created_at, updated_at
        )
        VALUES (
          ${sqlQuote(bookingBCode)}, ${customer1Id}, ${providerId}, ${serviceId},
          ${sqlQuote(`Vệ sinh điều hòa E2E ${RUN_ID}`)}, 60,
          NOW() + INTERVAL '2 days', NOW() + INTERVAL '2 days 1 hour',
          'Khách E2E 1', '0901234567',
          '12 Trần Duy Hưng', 'Trung Hòa', 'Hà Nội',
          1000000, 30, 300000, 700000,
          20, 50, 0, 30, 100, 100,
          NOW() + INTERVAL '30 minutes', 'CANCELLED', 'DRAFT',
          'CANCEL', 'CUSTOMER', ${customer1Id},
          'CUSTOMER_CANCEL', 'Khách hủy trước giờ hẹn kiểm thử hoàn tiền', NOW() - INTERVAL '20 minutes', 50,
          ${sqlQuote(crypto.randomUUID())}, 0, NOW(), NOW()
        )
        RETURNING id;
      `)
    )

    const bPay1Ref = `E2E-B-DEP-${RUN_ID}`
    const bPay2Ref = `E2E-B-MIS-${RUN_ID}`
    const bRef1 = `E2E-RF-OVER-${RUN_ID}`
    const bRef2 = `E2E-RF-PEND-${RUN_ID}`

    runSql(`
      BEGIN;
      WITH p1 AS (
        INSERT INTO payment_transactions (
          booking_id, kind, processor, merchant_reference, client_request_key,
          expected_amount_vnd, received_amount_vnd, status, allocation_status,
          refund_due_vnd, refund_reason, gateway_paid_at, succeeded_at, expires_at, created_at, updated_at
        )
        VALUES (
          ${bookingBId}, 'DEPOSIT', 'VNPAY', ${sqlQuote(bPay1Ref)}, ${sqlQuote(crypto.randomUUID())},
          300000, 300000, 'SUCCEEDED', 'APPLIED',
          150000, 'CANCEL_POLICY', NOW() - INTERVAL '30 minutes', NOW() - INTERVAL '29 minutes', NOW(), NOW() - INTERVAL '35 minutes', NOW()
        )
        RETURNING id
      ),
      p2 AS (
        INSERT INTO payment_transactions (
          booking_id, kind, processor, merchant_reference, client_request_key,
          expected_amount_vnd, received_amount_vnd, status, allocation_status,
          refund_due_vnd, refund_reason, gateway_paid_at, succeeded_at, expires_at, created_at, updated_at
        )
        VALUES (
          ${bookingBId}, 'BALANCE', 'VNPAY', ${sqlQuote(bPay2Ref)}, ${sqlQuote(crypto.randomUUID())},
          700000, 650000, 'SUCCEEDED', 'RETURN_REQUIRED',
          650000, 'AMOUNT_MISMATCH', NOW() - INTERVAL '10 minutes', NOW() - INTERVAL '9 minutes', NOW(), NOW() - INTERVAL '15 minutes', NOW()
        )
        RETURNING id
      )
      INSERT INTO refunds (
        payment_transaction_id, processor, merchant_refund_reference,
        amount_vnd, settled_amount_vnd, status, requested_at, settled_at, created_at, updated_at
      )
      SELECT p1.id, 'VNPAY', ${sqlQuote(bRef1)},
             200000, 200000, 'SUCCEEDED', NOW() - INTERVAL '15 minutes', NOW() - INTERVAL '14 minutes', NOW() - INTERVAL '15 minutes', NOW()
      FROM p1
      UNION ALL
      SELECT p2.id, 'VNPAY', ${sqlQuote(bRef2)},
             650000, NULL, 'PENDING', NOW() - INTERVAL '5 minutes', NULL, NOW() - INTERVAL '5 minutes', NOW()
      FROM p2;
      COMMIT;
    `)

    // 2. Seed Đơn C có lượt UNKNOWN (received_amount_vnd=NULL, refund_due_vnd=NULL -> tổng nghĩa vụ hoàn = NULL!)
    const bookingCCode = `BK-E2E-C-${String(RUN_ID).slice(-6)}`
    const cPayRef = `E2E-C-UNK-${RUN_ID}`
    bookingCId = parseSqlId(
      runSql(`
        INSERT INTO bookings (
          booking_code, customer_id, provider_id, service_id,
          service_title_snapshot, duration_minutes_snapshot,
          starts_at, ends_at, recipient_name, recipient_phone,
          address_line, ward, city,
          total_amount_vnd, deposit_percent, deposit_amount_vnd, balance_amount_vnd,
          platform_fee_percent, early_refund_percent,
          late_refund_percent, cancel_cutoff_minutes,
          provider_refund_percent, system_refund_percent,
          request_expires_at, status, settlement_status, client_request_key, version, created_at, updated_at
        )
        VALUES (
          ${sqlQuote(bookingCCode)}, ${customer1Id}, ${providerId}, ${serviceId},
          ${sqlQuote(`Vệ sinh điều hòa E2E ${RUN_ID}`)}, 60,
          NOW() + INTERVAL '3 days', NOW() + INTERVAL '3 days 1 hour',
          'Khách E2E 1', '0901234567',
          '12 Trần Duy Hưng', 'Trung Hòa', 'Hà Nội',
          1000000, 30, 300000, 700000,
          20, 50, 0, 30, 100, 100,
          NOW() + INTERVAL '30 minutes', 'PENDING_DEPOSIT', 'DRAFT', ${sqlQuote(crypto.randomUUID())}, 0, NOW(), NOW()
        )
        RETURNING id;
      `)
    )
    runSql(`
      INSERT INTO payment_transactions (
        booking_id, kind, processor, merchant_reference, client_request_key,
        expected_amount_vnd, received_amount_vnd, status, allocation_status,
        refund_due_vnd, failure_reason, expires_at, created_at, updated_at
      )
      VALUES (
        ${bookingCId}, 'DEPOSIT', 'VNPAY', ${sqlQuote(cPayRef)}, ${sqlQuote(crypto.randomUUID())},
        300000, NULL, 'UNKNOWN', NULL,
        NULL, 'Ghi nhận nội bộ không được lộ', NOW() + INTERVAL '10 minutes', NOW(), NOW()
      );
    `)

    // 3. Kiểm tra Đơn B trên /customer/payments?bookingId=B
    await page.goto(`/customer/payments?bookingId=${bookingBId}`)
    const panelB = page.locator('section[aria-labelledby="booking-payments-panel-heading"]')
    await expect(panelB).toBeVisible()
    await expect(panelB.getByText('950.000 đ').first()).toBeVisible() // Tổng thực thu 300k + 650k
    await expect(panelB.getByText('800.000 đ').first()).toBeVisible() // Tổng nghĩa vụ hoàn 150k + 650k
    await expect(panelB.getByText('200.000 đ').first()).toBeVisible() // Đã thực hoàn 200k
    await expect(panelB.getByText('600.000 đ').first()).toBeVisible() // Còn phải hoàn toàn đơn 600k
    await expect(panelB.getByText('-50.000 đ · Hoàn vượt nghĩa vụ')).toBeVisible() // Giữ nguyên số âm ở Payment #1!
    await expect(panelB.getByText('Đã thu · Cần hoàn lại', { exact: true })).toBeVisible() // RETURN_REQUIRED
    await expect(
      panelB.getByText('Số tiền thực thu không khớp yêu cầu — cần hoàn lại')
    ).toBeVisible() // AMOUNT_MISMATCH
    await expect(panelB.getByText('Đang chờ hoàn', { exact: true })).toBeVisible() // Refund PENDING
    await expect(panelB.getByText(bRef1)).toBeVisible()
    await expect(panelB.getByText(bRef2)).toBeVisible()
    await expect(panelB.getByText('Đang có yêu cầu hoàn tiền chờ xử lý')).toBeVisible()
    // Refund PENDING có settledAmountVnd=null -> phải hiển thị "Chưa xác định"
    await expect(panelB.getByText('Chưa xác định').first()).toBeVisible()

    // 4. Kiểm tra Đơn C trên /customer/payments?bookingId=C (UNKNOWN -> null = "Chưa xác định", KHÔNG thành "0 đ")
    await page.goto(`/customer/payments?bookingId=${bookingCId}`)
    const panelC = page.locator('section[aria-labelledby="booking-payments-panel-heading"]')
    await expect(panelC).toBeVisible()
    await expect(panelC.getByText('Đang có lượt thanh toán chờ xác minh')).toBeVisible()
    await expect(panelC.getByText('Chưa rõ kết quả')).toBeVisible()
    // Cả Nghĩa vụ hoàn, Còn phải hoàn, Thực thu đều là Chưa xác định
    expect(await panelC.getByText('Chưa xác định').count()).toBeGreaterThanOrEqual(3)
    // Backend sanitize failureReason cho khách, không lộ ghi chú nội bộ
    await expect(panelC.getByText('Ghi nhận nội bộ không được lộ')).toHaveCount(0)

    // 5. Cô lập vai trò: Đăng xuất Khách -> Đăng nhập NCC -> vào /customer/payments bị đẩy về /provider
    await uiLogoutFromAccountMenu(page)
    await page.goto('/provider/login')
    await page.locator('#provider-email').fill(PROVIDER_EMAIL)
    await page.locator('#provider-password').fill(PROVIDER_RESET_PASS)
    await page.getByRole('button', { name: 'Đăng nhập Đối tác' }).click()
    await expect(page).toHaveURL(/\/provider$/)

    await page.goto('/customer/payments')
    await expect(page).toHaveURL(/\/provider$/)
    await uiLogoutFromAccountMenu(page)
  })

  test('[Anti-Slop & Mobile 390×844 & Zero Errors] Kiểm tra không tràn ngang, không lộ raw enum/UC ID, 0 pageerror & 0 lỗi 5xx', async () => {
    await page.setViewportSize({ width: 390, height: 844 })

    // 1. /forgot-password trên mobile
    await page.goto('/forgot-password')
    await expect(page.getByRole('heading', { name: 'Quên mật khẩu' })).toBeVisible()
    const overflowForgot = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
    expect(overflowForgot).toBeLessThanOrEqual(2)

    // 2. Đăng nhập Khách 1 và audit 3 màn thanh toán trên mobile
    const loginRes = await uiLoginCustomer(page, CUSTOMER1_EMAIL, CUSTOMER1_PASS_NEW)
    expect(loginRes.status()).toBe(200)

    const pagesToAudit = [
      `/customer/payments?bookingId=${bookingBId}`,
      `/customer/bookings/${bookingAId}`,
      `/payments/result?paymentId=${balancePayment2Id}`,
    ]

    for (const targetUrl of pagesToAudit) {
      await page.goto(targetUrl)
      await page.waitForLoadState('networkidle')

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      )
      expect(overflow, `Mobile overflow on ${targetUrl}`).toBeLessThanOrEqual(2)

      // Không để lộ mã enum hay mã UC ra văn bản hiển thị
      const bodyText = await page.locator('body').innerText()
      for (const forbidden of [
        'RETURN_REQUIRED',
        'PENDING_DEPOSIT',
        'AMOUNT_MISMATCH',
        'UC04',
        'UC43',
        'UC45',
      ]) {
        expect(bodyText, `Forbidden raw code "${forbidden}" on ${targetUrl}`).not.toContain(
          forbidden
        )
      }
    }

    expect(pageErrors, `Runtime JS errors: ${pageErrors.join('; ')}`).toEqual([])
    expect(
      unexpectedServerErrors,
      `Unexpected 5xx errors: ${unexpectedServerErrors.join('; ')}`
    ).toEqual([])
  })
})
