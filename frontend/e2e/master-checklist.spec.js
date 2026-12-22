import { test, expect } from '@playwright/test'
import {
  API_URL,
  BACKEND_URL,
  BASE_URL,
  cleanupE2eDatabase,
  createApiCustomer,
  createEphemeralAdmin,
  fetchOtpFromMailpit,
  fetchProviderTempPassword,
  formatIsoDatePlusDays,
  promoteBookingConfirmedWithDepositPayment,
  providerReplyInConversation,
  runSql,
  sqlQuote,
} from './helpers/testEnv.js'

const RUN_ID = Date.now()
const CUSTOMER_EMAIL = `e2e.customer.${RUN_ID}@nestify.local`
const CUSTOMER_PASSWORD = 'Password123!'
const SUSPEND_TARGET_EMAIL = `e2e.suspend.${RUN_ID}@nestify.local`
const PROVIDER_EMAIL = `e2e.provider.${RUN_ID}@nestify.local`
const PROVIDER_NEW_PASSWORD = 'ProviderPass123!'
const ADMIN_EMAIL = `e2e.admin.${RUN_ID}@nestify.local`
const ADMIN_PASSWORD = 'AdminPass123!'

const SERVICE_AC_TITLE = `Vệ sinh điều hòa E2E ${RUN_ID}`
const SERVICE_PLUMB_TITLE = `Sửa ống nước E2E ${RUN_ID}`
const CATEGORY_NAME = `Danh mục E2E ${RUN_ID}`
const CATEGORY_SLUG = `e2e-cat-${RUN_ID}`

const DAY1 = formatIsoDatePlusDays(1)
const DAY2 = formatIsoDatePlusDays(2)
const DAY_FAR = formatIsoDatePlusDays(20)

async function submitLoginHandlingRateLimit(page, buttonName) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const btn = page.getByRole('button', { name: buttonName, exact: true })
    const resPromise = page.waitForResponse(
      (res) => res.url().includes('/api/auth/login') && res.request().method() === 'POST'
    )
    await btn.click()
    const res = await resPromise
    if (res.status() !== 429) return res
    await expect(btn).toBeEnabled({ timeout: 68_000 })
  }
  throw new Error(`Login button "${buttonName}" remained rate-limited (429) after retry`)
}

async function uiLoginCustomer(page, email = CUSTOMER_EMAIL, password = CUSTOMER_PASSWORD) {
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(password)
  await submitLoginHandlingRateLimit(page, 'Đăng nhập')
}

async function uiLogoutFromAccountMenu(page) {
  const menuTrigger = page.locator('header button[aria-haspopup="menu"]').first()
  await menuTrigger.click()
  await page.getByRole('menuitem', { name: 'Đăng xuất' }).click()
  await expect(menuTrigger).toHaveCount(0)
}

async function fillOtpDigits(page, otp) {
  for (let i = 0; i < 6; i += 1) {
    const input = page.locator('input[inputmode="numeric"]').nth(i)
    await input.fill(otp[i])
  }
}

test.describe.serial('Nestify FE — Full Checklist Verification (Tuần 3–4 + Fix 1–2 + UC09 VNPay)', () => {
  /** @type {import('@playwright/test').BrowserContext} */
  let context
  /** @type {import('@playwright/test').Page} */
  let page

  const pageErrors = []
  const unexpectedServerErrors = []
  const visitedPathsForAudit = [
    '/',
    '/services',
    '/booking/new',
    '/customer/profile',
    '/customer/addresses',
    '/customer/bookings',
    '/customer/messages',
    '/customer/complaints',
    '/payments/result',
  ]

  let customerAccountId = null
  let providerId = null
  let acServiceId = null
  let booking1Id = null
  let booking1Code = ''
  let booking2Id = null
  let booking2Code = ''
  let booking3Code = ''
  let booking4Id = null
  let realDepositPaymentId = null
  let conversationId = null
  let complaintUrl = ''

  test.beforeAll(async ({ browser }) => {
    const healthRes = await fetch(`${BACKEND_URL}/api/health`)
    expect(healthRes.ok).toBeTruthy()

    createEphemeralAdmin(ADMIN_EMAIL, ADMIN_PASSWORD)
    await createApiCustomer({
      email: SUSPEND_TARGET_EMAIL,
      password: CUSTOMER_PASSWORD,
      displayName: `Target Khóa ${RUN_ID}`,
      phone: '0911222333',
    })

    context = await browser.newContext({
      viewport: { width: 1366, height: 860 },
    })
    page = await context.newPage()

    page.on('pageerror', (err) => {
      pageErrors.push(String(err?.message || err))
    })
    page.on('response', (res) => {
      const status = res.status()
      // 503 là hành vi hợp lệ có chủ đích khi PAYMENT_ENABLED=false
      if (status >= 500 && status !== 503 && res.url().includes('/api/')) {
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
  // PHASE 0: OpenAPI Contract & Onboarding (UC01, UC35, UC16, UC36, UC28, UC42)
  // =========================================================================

  test('[OpenAPI] Đối soát Backend /v3/api-docs khớp mọi endpoint FE mới', async () => {
    const res = await fetch(`${BACKEND_URL}/v3/api-docs`)
    expect(res.ok).toBeTruthy()
    const spec = await res.json()
    const paths = Object.keys(spec.paths || {})

    const requiredEndpoints = [
      '/api/auth/login',
      '/api/auth/login/provider',
      '/api/auth/login/admin',
      '/api/auth/refresh',
      '/api/v1/customer/profile',
      '/api/v1/customer/addresses',
      '/api/v1/admin/users',
      '/api/v1/customer/bookings/{bookingId}/review',
      '/api/v1/customer/conversations',
      '/api/v1/provider/conversations',
      '/api/v1/customer/bookings/{bookingId}/payments',
      '/api/v1/customer/payments/{paymentId}',
      '/api/v1/customer/payments/{paymentId}/sync',
    ]
    for (const ep of requiredEndpoints) {
      expect(paths, `Thiếu endpoint ${ep} trong OpenAPI`).toContain(ep)
    }
  })

  test('[Onboarding UC01+UC35] Đăng ký Khách hàng qua UI & xác thực OTP từ Mailpit', async () => {
    await page.goto('/register')
    await expect(page.getByRole('heading', { name: 'Đăng ký tài khoản' })).toBeVisible()

    await page.locator('input[name="displayName"]').fill(`Khách E2E ${RUN_ID}`)
    await page.locator('input[name="email"]').fill(CUSTOMER_EMAIL)
    await page.locator('input[name="phone"]').fill('0912345678')
    await page.locator('input[name="password"]').fill(CUSTOMER_PASSWORD)
    await page.locator('input[name="confirmPassword"]').fill(CUSTOMER_PASSWORD)
    await page.getByRole('button', { name: /Đăng ký/i }).click()

    await expect(page).toHaveURL(/\/verify-otp/)
    const { otp } = await fetchOtpFromMailpit(CUSTOMER_EMAIL)
    await fillOtpDigits(page, otp)
    await page.getByRole('button', { name: 'Xác thực tài khoản' }).click()

    await expect(page).toHaveURL(/\/login/)
    customerAccountId = Number(
      runSql(`SELECT id FROM accounts WHERE email = ${sqlQuote(CUSTOMER_EMAIL)};`)
    )
    expect(customerAccountId).toBeGreaterThan(0)
  })

  test('[Onboarding UC16+UC36+UC28+UC42] Nộp hồ sơ NCC -> Admin duyệt -> Đổi mật khẩu lần đầu', async () => {
    await page.goto('/provider/apply')
    await page.locator('input[name="applicantName"]').fill(`Chủ Cơ Sở E2E`)
    await page.locator('input[name="phone"]').fill('0988111222')
    await page.locator('input[name="email"]').fill(PROVIDER_EMAIL)
    await expect(page.locator('input[name="businessName"]')).toBeHidden()
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
    await page.locator('input[name="businessName"]').fill(`Cơ sở E2E ${RUN_ID}`)
    await page.getByRole('button', { name: 'Sửa thông tin liên hệ' }).click()
    await expect(page.locator('input[name="email"]')).toHaveValue(PROVIDER_EMAIL)
    await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
    await expect(page.locator('input[name="businessName"]')).toHaveValue(`Cơ sở E2E ${RUN_ID}`)
    await page.locator('input[name="city"]').fill('Hà Nội')
    await page.locator('input[name="documentUrl"]').fill('https://drive.google.com/drive/folders/e2e-demo')
    await page.locator('textarea[name="description"]').fill('Đội ngũ kỹ thuật viên sửa chữa bảo dưỡng điện lạnh dân dụng tại Hà Nội chuyên nghiệp.')
    await page.getByRole('button', { name: 'Nộp hồ sơ đăng ký' }).click()

    await expect(page).toHaveURL(/\/provider\/verify-otp/)
    const { otp } = await fetchOtpFromMailpit(PROVIDER_EMAIL)
    await fillOtpDigits(page, otp)
    await page.getByRole('button', { name: 'Xác thực hồ sơ' }).click()
    await expect(page.getByText('Hồ sơ đang chờ xét duyệt')).toBeVisible()

    // Admin đăng nhập & duyệt hồ sơ (UC27 + UC28)
    await page.goto('/admin/login')
    await page.locator('input[name="email"]').fill(ADMIN_EMAIL)
    await page.locator('input[name="password"]').fill(ADMIN_PASSWORD)
    await submitLoginHandlingRateLimit(page, 'Đăng nhập Quản trị')
    await expect(page).toHaveURL(/\/admin\/dashboard/)

    await page.getByRole('link', { name: 'Duyệt đối tác' }).click()
    await expect(page).toHaveURL(/\/admin\/provider-applications/)

    await page.getByRole('button', { name: `Cơ sở E2E ${RUN_ID}` }).click()
    const profile = page.getByRole('article', { name: 'Chi tiết hồ sơ' })
    await expect(profile.getByText(PROVIDER_EMAIL, { exact: true })).toBeVisible()
    await profile.getByRole('button', { name: 'Duyệt hồ sơ' }).click()
    await page.getByRole('button', { name: 'Xác nhận duyệt' }).click()
    await page.getByRole('button', { name: 'Xem hồ sơ' }).click({ timeout: 15000 })
    await expect(profile.getByText(PROVIDER_EMAIL, { exact: true })).toBeVisible()
    await expect(profile.getByText('Đã gửi mật khẩu tạm')).toBeVisible()

    const { tempPassword } = await fetchProviderTempPassword(PROVIDER_EMAIL)

    await uiLogoutFromAccountMenu(page)
    await expect(page).toHaveURL(/\/admin\/login/)

    // Provider đăng nhập mật khẩu tạm -> Đổi mật khẩu lần đầu (UC17 + UC42)
    await page.goto('/provider/login')
    await page.locator('#provider-email').fill(PROVIDER_EMAIL)
    await page.locator('#provider-password').fill(tempPassword)
    await submitLoginHandlingRateLimit(page, 'Đăng nhập Đối tác')

    await expect(page.getByRole('heading', { name: 'Đổi mật khẩu lần đầu' })).toBeVisible()
    await page.locator('#newPassword').fill(PROVIDER_NEW_PASSWORD)
    await page.locator('#confirmPassword').fill(PROVIDER_NEW_PASSWORD)
    await page.getByRole('button', { name: 'Xác nhận đổi mật khẩu' }).click()

    await expect(page).toHaveURL(/\/provider$/)
    providerId = Number(
      runSql(`SELECT id FROM accounts WHERE email = ${sqlQuote(PROVIDER_EMAIL)};`)
    )
    expect(providerId).toBeGreaterThan(0)

    await uiLogoutFromAccountMenu(page)
    await expect(page).toHaveURL(/\/provider\/login/)
  })

  // =========================================================================
  // PHASE 1: Fix Lỗi 2 — Cô lập Vai trò Tuyệt đối & Đồng bộ Phiên Đa Tab (TC-01..09)
  // =========================================================================

  test('[TC-01 + TC-02] Guest xem /, /services?keyword=dien -> Bấm Đăng nhập Khách hàng -> Quay đúng URL', async () => {
    await page.goto('/')
    await expect(page.getByRole('link', { name: 'Trở thành đối tác' }).first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Đăng nhập' }).first()).toBeVisible()
    await page.getByRole('button', { name: 'Dịch vụ', exact: true }).click()
    await page.locator('#service-options').getByRole('link', { name: 'Sửa điện', exact: true }).click()
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByText(/Tiếp tục tìm/)).toContainText('sửa điện')

    await page.goto('/services?keyword=dien')
    await expect(page.getByRole('heading', { name: 'Đăng nhập để xem danh sách dịch vụ' })).toBeVisible()
    await expect(page.getByText('Không tìm thấy dịch vụ phù hợp')).toHaveCount(0)

    await page.getByRole('button', { name: 'Đăng nhập Khách hàng' }).click()
    await expect(page).toHaveURL(/\/login/)

    await uiLoginCustomer(page)
    await expect(page).toHaveURL(/\/services\?keyword=dien/)

    // Khi đã đăng nhập Customer: ẩn "Trở thành đối tác", hiển thị AccountMenu đủ 5 mục
    await expect(page.getByRole('link', { name: 'Trở thành đối tác' })).toHaveCount(0)
    const menuTrigger = page.locator('header button[aria-haspopup="menu"]').first()
    await menuTrigger.click()
    for (const label of ['Hồ sơ cá nhân', 'Sổ địa chỉ', 'Đơn đặt của tôi', 'Tin nhắn', 'Hỗ trợ & Khiếu nại', 'Đăng xuất']) {
      await expect(page.getByRole('menuitem', { name: label })).toBeVisible()
    }
    await page.keyboard.press('Escape')
  })

  test('[TC-03] Customer F5 reload trên /services & /customer/bookings giữ nguyên phiên', async () => {
    await page.goto('/services', { waitUntil: 'networkidle' })
    let refreshCalls = 0
    const countRefresh = (req) => {
      if (req.url().includes('/api/auth/refresh') && req.method() === 'POST') {
        refreshCalls += 1
      }
    }
    page.on('request', countRefresh)
    await page.reload({ waitUntil: 'networkidle' })
    page.off('request', countRefresh)

    expect(refreshCalls).toBe(1)
    await expect(page).toHaveURL(/\/services/)
    await expect(page.locator('header button[aria-haspopup="menu"]').first()).toBeVisible()

    await page.goto('/customer/bookings')
    await page.reload({ waitUntil: 'networkidle' })
    await expect(page).toHaveURL(/\/customer\/bookings/)
    await expect(page.getByRole('heading', { name: 'Đơn đặt của tôi' })).toBeVisible()
  })

  test('[TC-04 + TC-05 + TC-06] Cô lập vai trò PROVIDER (không có link Về trang khách, chặn /, /services, /customer/*)', async () => {
    // Đang đăng nhập Customer: thử vào /admin/bookings & /provider bị đẩy về /
    await page.goto('/admin/bookings')
    await expect(page).toHaveURL(`${BASE_URL}/`)
    await page.goto('/provider')
    await expect(page).toHaveURL(`${BASE_URL}/`)

    await uiLogoutFromAccountMenu(page)

    // Đăng nhập PROVIDER
    await page.goto('/provider/login')
    await page.locator('#provider-email').fill(PROVIDER_EMAIL)
    await page.locator('#provider-password').fill(PROVIDER_NEW_PASSWORD)
    await submitLoginHandlingRateLimit(page, 'Đăng nhập Đối tác')
    await expect(page).toHaveURL(/\/provider$/)

    // Dropdown AccountMenu không còn "Về trang khách hàng"
    const menuTrigger = page.locator('header button[aria-haspopup="menu"]').first()
    await menuTrigger.click()
    await expect(page.getByRole('menuitem', { name: 'Về trang khách hàng' })).toHaveCount(0)
    await expect(page.getByRole('menuitem', { name: 'Hồ sơ cơ sở' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Đăng xuất' })).toBeVisible()
    await page.keyboard.press('Escape')

    // Thử truy cập mọi trang Khách / Login -> tự đẩy về /provider
    for (const restrictedPath of ['/', '/services', '/services/1', '/providers/1', '/provider/apply', '/login', '/customer/bookings', '/booking/new']) {
      await page.goto(restrictedPath)
      await expect(page, `Route ${restrictedPath} phải chặn PROVIDER và đẩy về /provider`).toHaveURL(/\/provider$/)
    }
  })

  test('[TC-07] Cô lập vai trò ADMIN (chặn /, /services, /provider; không có link Về trang khách)', async () => {
    await uiLogoutFromAccountMenu(page)
    await page.goto('/admin/login')
    await page.locator('input[name="email"]').fill(ADMIN_EMAIL)
    await page.locator('input[name="password"]').fill(ADMIN_PASSWORD)
    await submitLoginHandlingRateLimit(page, 'Đăng nhập Quản trị')
    await expect(page).toHaveURL(/\/admin\/dashboard/)

    const menuTrigger = page.locator('header button[aria-haspopup="menu"]').first()
    await menuTrigger.click()
    await expect(page.getByRole('menuitem', { name: 'Về trang khách hàng' })).toHaveCount(0)
    await page.keyboard.press('Escape')

    for (const restrictedPath of ['/', '/services', '/provider']) {
      await page.goto(restrictedPath)
      await expect(page, `Route ${restrictedPath} phải đẩy ADMIN về /admin/dashboard`).toHaveURL(/\/admin\/dashboard/)
    }

    await uiLogoutFromAccountMenu(page)
    await expect(page).toHaveURL(/\/admin\/login/)
  })

  test('[TC-08 + TC-09] Đồng bộ phiên Đa Tab (BroadcastChannel + Web Lock): đổi Customer -> Provider & Logout đa tab', async () => {
    // Tab 1: Customer ở /customer/bookings
    await page.goto('/login')
    await uiLoginCustomer(page)
    await expect(page).toHaveURL(`${BASE_URL}/`)
    await page.goto('/customer/bookings')
    await expect(page.getByRole('heading', { name: 'Đơn đặt của tôi' })).toBeVisible()

    // Tab 2 trong CÙNG BrowserContext (dùng chung Refresh Cookie)
    const tab2 = await context.newPage()
    await tab2.goto('/provider/login')
    await tab2.locator('#provider-email').fill(PROVIDER_EMAIL)
    await tab2.locator('#provider-password').fill(PROVIDER_NEW_PASSWORD)
    await submitLoginHandlingRateLimit(tab2, 'Đăng nhập Đối tác')
    await expect(tab2).toHaveURL(/\/provider$/)

    // Chuyển lại Tab 1 -> tự đồng bộ phiên Provider & đẩy khỏi /customer/bookings sang /provider
    await page.bringToFront()
    await page.waitForTimeout(400)
    await expect(page).toHaveURL(/\/provider/, { timeout: 10000 })

    // TC-09: Logout trên Tab 2 -> Tab 1 cũng tự đăng xuất khỏi /provider
    await tab2.bringToFront()
    await uiLogoutFromAccountMenu(tab2)
    await expect(tab2).toHaveURL(/\/provider\/login/)

    await page.bringToFront()
    await page.waitForTimeout(400)
    await expect(page).toHaveURL(/\/provider\/login/, { timeout: 10000 })
    await tab2.close()
  })

  // =========================================================================
  // PHASE 2: Khu vực Nhà cung cấp — Hồ sơ, Dịch vụ, Lịch rảnh, Tổng quan (TC-10..14)
  // =========================================================================

  test('[TC-10 + TC-14] NCC xem Tổng quan & Cập nhật Hồ sơ cơ sở (UC18)', async () => {
    await page.goto('/provider/login')
    await page.locator('#provider-email').fill(PROVIDER_EMAIL)
    await page.locator('#provider-password').fill(PROVIDER_NEW_PASSWORD)
    await submitLoginHandlingRateLimit(page, 'Đăng nhập Đối tác')
    await expect(page).toHaveURL(/\/provider$/)

    // TC-14 Tổng quan
    await expect(page.getByRole('heading', { name: 'Tổng quan Đối tác' })).toBeVisible()

    // TC-10 Hồ sơ cơ sở
    await page.getByRole('link', { name: 'Hồ sơ cơ sở' }).first().click()
    await expect(page).toHaveURL(/\/provider\/profile/)
    await page.locator('#city').fill('Hà Nội')
    await page.locator('#address').fill('12 Xuân Thủy, Cầu Giấy')
    await page.locator('#bio').fill('Chuyên điện lạnh & sửa chữa dân dụng nhanh chóng tại Hà Nội.')
    await page.getByRole('button', { name: 'Lưu hồ sơ' }).click()

    await expect(page.getByText('Đã cập nhật hồ sơ.')).toBeVisible()
    await page.reload()
    await expect(page.locator('#address')).toHaveValue('12 Xuân Thủy, Cầu Giấy')
  })

  test('[TC-11 + TC-12] NCC tạo 2 gói dịch vụ + ảnh & công khai/chỉnh sửa (UC19)', async () => {
    await page.getByRole('link', { name: 'Gói dịch vụ' }).first().click()
    await expect(page).toHaveURL(/\/provider\/services/)

    const selectFirstValidCategory = async () => {
      const categorySelect = page.locator('#service-category')
      const firstValidOption = categorySelect
        .locator('option:not([value=""])')
        .first()
      await expect(firstValidOption).toBeAttached({ timeout: 10000 })
      const categoryValue = await firstValidOption.getAttribute('value')
      expect(categoryValue).toBeTruthy()
      await categorySelect.selectOption(categoryValue)
    }

    // Gói 1: Công khai + có URL ảnh hợp lệ
    await page.getByRole('button', { name: 'Thêm gói dịch vụ' }).click()
    await page.locator('#service-title').fill(SERVICE_AC_TITLE)
    await selectFirstValidCategory()
    await page.locator('#service-status').selectOption('PUBLISHED')
    await page.locator('#service-price').fill('250000')
    await page.locator('#service-duration').fill('60')
    await page.locator('#service-description').fill('Vệ sinh dàn lạnh, dàn nóng, kiểm tra áp suất gas và khử khuẩn điều hòa.')
    await page.getByRole('button', { name: 'Thêm ảnh' }).click()
    await page.locator('input[name="images.0.imageUrl"]').fill('https://res.cloudinary.com/demo/image/upload/v1/nestify-e2e-ac.jpg')
    await page.locator('input[name="images.0.altText"]').fill('Ảnh dịch vụ vệ sinh điều hòa')
    await page.locator('[role="dialog"]').getByRole('button', { name: 'Tạo gói dịch vụ' }).click()

    await expect(page.locator('td', { hasText: SERVICE_AC_TITLE })).toBeVisible()

    // Gói 2: Tạo Bản nháp -> Sửa giá -> Bấm Công khai nhanh
    await page.getByRole('button', { name: 'Thêm gói dịch vụ' }).click()
    await page.locator('#service-title').fill(SERVICE_PLUMB_TITLE)
    await selectFirstValidCategory()
    await page.locator('#service-status').selectOption('DRAFT')
    await page.locator('#service-price').fill('180000')
    await page.locator('#service-duration').fill('45')
    await page.locator('#service-description').fill('Kiểm tra và xử lý rò rỉ vòi nước, ống dẫn nước sinh hoạt.')
    await page.locator('[role="dialog"]').getByRole('button', { name: 'Tạo gói dịch vụ' }).click()

    const row2 = page.locator('tr', { hasText: SERVICE_PLUMB_TITLE })
    await expect(row2).toBeVisible()
    await row2.getByRole('button', { name: 'Sửa' }).click()
    await page.locator('#service-price').fill('190000')
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
    await expect(row2.getByText('190.000 đ')).toBeVisible()

    await row2.getByRole('button', { name: 'Công khai' }).click()
    await expect(row2.getByText('Đang công khai')).toBeVisible()

    acServiceId = Number(
      runSql(`SELECT id FROM services WHERE provider_id = ${providerId} AND title = ${sqlQuote(SERVICE_AC_TITLE)};`)
    )
    expect(acServiceId).toBeGreaterThan(0)
  })

  test('[TC-13] NCC mở lịch rảnh ngày mai & ngày kia + kiểm tra chặn chồng lịch (UC20)', async () => {
    await page.getByRole('link', { name: 'Lịch làm việc' }).first().click()
    await expect(page).toHaveURL(/\/provider\/availability/)

    // Slot 1: Ngày mai sáng 08:00 - 12:00
    await page.getByRole('button', { name: 'Thêm khung lịch' }).first().click()
    await page.locator('#slot-date').fill(DAY1.iso)
    await page.locator('#slot-start').fill('08:00')
    await page.locator('#slot-end').fill('12:00')
    await page.locator('#slot-state').selectOption('AVAILABLE')
    await page.locator('[role="dialog"]').getByRole('button', { name: 'Thêm khung lịch' }).click()
    await expect(page.locator('[role="dialog"]')).toHaveCount(0)
    await expect(page.locator('[data-testid="timeline-slot"]', { hasText: '08:00' }).first()).toBeVisible()

    // Slot 2: Ngày mai chiều 13:30 - 17:30
    await page.getByRole('button', { name: 'Thêm khung lịch' }).first().click()
    await page.locator('#slot-date').fill(DAY1.iso)
    await page.locator('#slot-start').fill('13:30')
    await page.locator('#slot-end').fill('17:30')
    await page.locator('[role="dialog"]').getByRole('button', { name: 'Thêm khung lịch' }).click()
    await expect(page.locator('[role="dialog"]')).toHaveCount(0)
    await expect(page.locator('[data-testid="timeline-slot"]', { hasText: '13:30' }).first()).toBeVisible()

    // Slot 3: Ngày kia 09:00 - 16:00
    await page.getByRole('button', { name: 'Thêm khung lịch' }).first().click()
    await page.locator('#slot-date').fill(DAY2.iso)
    await page.locator('#slot-start').fill('09:00')
    await page.locator('#slot-end').fill('16:00')
    await page.locator('[role="dialog"]').getByRole('button', { name: 'Thêm khung lịch' }).click()
    await expect(page.locator('[role="dialog"]')).toHaveCount(0)
    await expect(page.locator('[data-testid="timeline-slot"]', { hasText: '09:00' }).first()).toBeVisible()

    // Slot 4 (chồng lấn 09:00 - 11:00 ngày mai): Backend tự gộp gọn với 08:00–12:00, không tạo dòng trùng
    await page.getByRole('button', { name: 'Thêm khung lịch' }).first().click()
    await page.locator('#slot-date').fill(DAY1.iso)
    await page.locator('#slot-start').fill('09:00')
    await page.locator('#slot-end').fill('11:00')
    await page.locator('[role="dialog"]').getByRole('button', { name: 'Thêm khung lịch' }).click()
    await expect(page.getByText('Đã thêm khung lịch mới.').last()).toBeVisible()
    await expect(page.locator('[data-testid="timeline-slot"]')).toHaveCount(3)

    // Kiểm tra validation: giờ kết thúc < giờ bắt đầu ít nhất 30 phút
    await page.getByRole('button', { name: 'Thêm khung lịch' }).first().click()
    await page.locator('#slot-date').fill(DAY1.iso)
    await page.locator('#slot-start').fill('15:00')
    await page.locator('#slot-end').fill('14:00')
    await page.locator('[role="dialog"]').getByRole('button', { name: 'Thêm khung lịch' }).click()
    await expect(page.locator('[role="dialog"]').getByText('Giờ kết thúc phải lớn hơn giờ bắt đầu ít nhất 30 phút')).toBeVisible()
    await page.locator('[role="dialog"]').getByRole('button', { name: 'Hủy' }).click()

    await uiLogoutFromAccountMenu(page)
  })

  // =========================================================================
  // PHASE 3: Hồ sơ Khách (UC14), Sổ Địa chỉ (UC37) & Catalog (UC05/06/07/38) (TC-15..22)
  // =========================================================================

  test('[TC-15] Hồ sơ cá nhân Khách hàng (UC14): cập nhật AccountMenu ngay + validation SĐT + F5 bền vững', async () => {
    await page.goto('/login')
    await uiLoginCustomer(page)
    await expect(page).toHaveURL(`${BASE_URL}/`)

    await page.goto('/customer/profile')
    await expect(page.getByRole('heading', { name: 'Hồ sơ cá nhân' })).toBeVisible()

    // Thử SĐT sai -> lỗi inline đỏ
    await page.locator('#phone').fill('12345')
    await page.locator('#phone').blur()
    await expect(page.locator('#phone-error')).toBeVisible()

    const updatedName = `Khách VIP ${RUN_ID}`
    await page.locator('#displayName').fill(updatedName)
    await page.locator('#phone').fill('0987654321')
    await page.getByRole('button', { name: 'Lưu thay đổi' }).click()

    await expect(page.locator('header button[aria-haspopup="menu"]').first()).toContainText(updatedName)
    await page.reload()
    await expect(page.locator('#displayName')).toHaveValue(updatedName)
    await expect(page.locator('#phone')).toHaveValue('0987654321')
  })

  test('[TC-16 + TC-17] Sổ địa chỉ (UC37): Thêm 2 địa chỉ, check Modal Escape + Top 0px, Đặt mặc định, Sửa, Xóa', async () => {
    await page.goto('/customer/addresses')
    await expect(page.getByRole('heading', { name: 'Sổ địa chỉ' })).toBeVisible()

    // Mở modal -> check overlay không tụt top do space-y -> Escape đóng modal
    await page.getByRole('button', { name: 'Thêm địa chỉ', exact: true }).click()
    const dialog = page.locator('[role="dialog"]')
    await expect(dialog).toBeVisible()
    const box = await dialog.boundingBox()
    expect(box.y).toBe(0)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)

    // Thêm Địa chỉ 1: Nhà riêng (tự mặc định)
    await page.getByRole('button', { name: 'Thêm địa chỉ', exact: true }).click()
    await page.locator('#address-label').fill('Nhà riêng')
    await page.locator('#address-recipient-name').fill('Trần Văn Nam')
    await page.locator('#address-recipient-phone').fill('0912345678')
    await page.locator('#address-city').fill('Hà Nội')
    await page.locator('#address-ward').fill('Dịch Vọng')
    await page.locator('#address-line').fill('101 Xuân Thủy')
    await page.locator('#address-instructions').fill('Cổng màu xanh')
    await dialog.getByRole('button', { name: 'Thêm địa chỉ', exact: true }).click()
    await expect(page.getByText('Nhà riêng')).toBeVisible()
    await expect(page.getByText('Mặc định')).toBeVisible()

    // Thêm Địa chỉ 2: Văn phòng
    await page.getByRole('button', { name: 'Thêm địa chỉ', exact: true }).click()
    await page.locator('#address-label').fill('Văn phòng')
    await page.locator('#address-recipient-name').fill('Trần Văn Nam')
    await page.locator('#address-recipient-phone').fill('0987654321')
    await page.locator('#address-city').fill('Hà Nội')
    await page.locator('#address-ward').fill('Láng Hạ')
    await page.locator('#address-line').fill('88 Láng Hạ')
    await page.locator('#address-instructions').fill('Tầng 10')
    await dialog.getByRole('button', { name: 'Thêm địa chỉ', exact: true }).click()
    await expect(page.getByText('Văn phòng')).toBeVisible()

    // Thêm Địa chỉ 3 (nháp) -> Xóa
    await page.getByRole('button', { name: 'Thêm địa chỉ', exact: true }).click()
    await page.locator('#address-label').fill('Địa chỉ nháp E2E')
    await page.locator('#address-city').fill('Hà Nội')
    await page.locator('#address-line').fill('99 Đường Nháp')
    await dialog.getByRole('button', { name: 'Thêm địa chỉ', exact: true }).click()
    await expect(page.getByText('Địa chỉ nháp E2E')).toBeVisible()

    // Đặt Văn phòng làm mặc định
    const officeRow = page.locator('div.p-5', { hasText: 'Văn phòng' }).first()
    await officeRow.getByRole('button', { name: /Đặt mặc định/i }).click()
    await expect(officeRow.getByText('Mặc định')).toBeVisible()

    // Sửa Nhà riêng
    const homeRow = page.locator('div.p-5', { hasText: 'Nhà riêng' }).first()
    await homeRow.getByRole('button', { name: /^Sửa$/i }).click()
    await page.locator('#address-recipient-name').fill('Trần Văn Nam (Sửa)')
    await page.locator('[role="dialog"]').getByRole('button', { name: 'Lưu thay đổi' }).click()
    await expect(page.getByText('Trần Văn Nam (Sửa)')).toBeVisible()

    // Xóa Địa chỉ nháp
    const draftRow = page.locator('div.p-5', { hasText: 'Địa chỉ nháp E2E' }).first()
    await draftRow.getByRole('button', { name: /^Xóa$/i }).click()
    await page.locator('[role="dialog"]').getByRole('button', { name: 'Xác nhận xóa' }).click()
    await expect(page.getByText('Địa chỉ nháp E2E')).toHaveCount(0)
  })

  test('[TC-18 + TC-19 + TC-20 + TC-21 + TC-22] Trang chủ / + Tìm kiếm UC05 + Chi tiết UC06/38 + Hồ sơ NCC UC07 + Mở Chat', async () => {
    // TC-18 Trang chủ dữ liệu thật
    await page.goto('/')
    await expect(page.getByText(SERVICE_AC_TITLE).first()).toBeVisible()

    // TC-19 Tìm kiếm & Lọc UC05
    await page.goto('/services')
    await page.getByPlaceholder(/Tìm tên dịch vụ/i).fill('điều hòa')
    await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click()
    await expect(page.getByText(SERVICE_AC_TITLE)).toBeVisible()
    await expect(page.getByText(SERVICE_PLUMB_TITLE)).toHaveCount(0)

    await page.getByRole('button', { name: 'Đặt lại tất cả' }).click()
    await expect(page.getByText(SERVICE_PLUMB_TITLE)).toBeVisible()

    // TC-21 + TC-22 Hồ sơ công khai NCC UC07 & nút Nhắn tin
    await page.goto(`/providers/${providerId}`)
    await expect(page.getByRole('heading', { name: `Cơ sở E2E ${RUN_ID}` })).toBeVisible()
    await expect(page.getByText(PROVIDER_EMAIL)).toHaveCount(0)

    // Mở chat từ Provider Profile
    await page.getByRole('button', { name: 'Nhắn tin' }).click()
    await expect(page).toHaveURL(/\/customer\/messages\/\d+/)

    // TC-20 Chi tiết dịch vụ UC06/UC38 -> Chọn ngày/giờ -> Đặt lịch
    await page.goto(`/services/${acServiceId}`)
    await expect(page.getByRole('heading', { name: SERVICE_AC_TITLE })).toBeVisible()
    await page.locator('button', { hasText: new RegExp(DAY1.shortVi.replace('/', '[-/]')) }).first().click()
    await page.getByRole('button', { name: '09:00', exact: true }).first().click()
    await page.getByRole('button', { name: 'Tiếp tục đặt lịch' }).click()
    await expect(page).toHaveURL(new RegExp(`/booking/new\\?serviceId=${acServiceId}`))
  })

  // =========================================================================
  // PHASE 4: Fix Lỗi 1 (dd/MM/yyyy & 24h) + Đặt lịch UC08 + Sổ Địa chỉ (TC-23..28)
  // =========================================================================

  test('[TC-23 + TC-24 + TC-25 + TC-26] Check DateInputVi (dd/MM/yyyy), TimeSelect24h (24h), Popover lịch & Sổ địa chỉ', async () => {
    await page.goto(`/booking/new?serviceId=${acServiceId}`)
    await expect(page.getByRole('heading', { name: 'Đặt lịch dịch vụ tại nhà' })).toBeVisible()

    // Không dùng native date/time
    await expect(page.locator('input[type="date"], input[type="time"]')).toHaveCount(0)

    // Đúng 1 icon lịch trong cụm ngày & tự động chọn ngày rảnh gần nhất (ngày mai) dạng dd/MM/yyyy
    await expect(page.getByRole('button', { name: 'Mở lịch chọn ngày' })).toHaveCount(1)
    await expect(page.locator('#bookingDate')).toHaveValue(DAY1.vi)
    await expect(page.getByText(`Lịch rảnh ngày ${DAY1.vi}:`)).toBeVisible()

    // TimeSelect24h có mốc giờ 24h và KHÔNG có AM/PM
    const timeOptions = await page.locator('#bookingTime option').allTextContents()
    expect(timeOptions.some((o) => o === '13:30')).toBeTruthy()
    expect(timeOptions.some((o) => /AM|PM/i.test(o))).toBeFalsy()

    // TC-24: Mở Popover lịch tháng Việt -> Đóng bằng Escape -> Chọn ngày kia trong Popover
    await page.getByRole('button', { name: 'Mở lịch chọn ngày' }).click()
    const calDialog = page.getByRole('dialog', { name: 'Chọn ngày thực hiện' })
    await expect(calDialog).toBeVisible()
    for (const wd of ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']) {
      await expect(calDialog.getByText(wd, { exact: true })).toBeVisible()
    }
    await calDialog.getByRole('button', { name: `Ngày ${DAY2.vi}` }).click()
    await expect(calDialog).toHaveCount(0)
    await expect(page.locator('#bookingDate')).toHaveValue(DAY2.vi)
    await expect(page.getByText(`Lịch rảnh ngày ${DAY2.vi}:`)).toBeVisible()

    // Mở lại rồi Escape để đóng
    await page.getByRole('button', { name: 'Mở lịch chọn ngày' }).click()
    await expect(calDialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(calDialog).toHaveCount(0)

    // TC-25: Gõ ngày sai lịch (31/02/2026) -> blur phục hồi
    const dateInput = page.locator('#bookingDate')
    await dateInput.fill('31/02/2026')
    await dateInput.blur()
    await expect(dateInput).toHaveValue(DAY2.vi)

    // Gõ ngày tương lai không có lịch rảnh -> TimeSelect24h disable với emptyLabel rõ ràng
    await dateInput.fill(DAY_FAR.vi)
    await dateInput.blur()
    await expect(page.locator('#bookingTime')).toBeDisabled()
    await expect(page.locator('#bookingTime option').first()).toContainText('Không có giờ rảnh trong ngày này')

    // Quay lại ngày mai qua nút chip
    await page.getByRole('button', { name: new RegExp(DAY1.shortVi) }).first().click()
    await expect(dateInput).toHaveValue(DAY1.vi)

    // TC-26: Sổ địa chỉ tự chọn mặc định (Văn phòng) và ẩn 6 ô nhập tay; đổi sang Nhà riêng; bấm Nhập địa chỉ khác để mở form tay rồi chọn lại Văn phòng
    const officeBtn = page.locator('button', { hasText: 'Văn phòng' })
    const homeBtn = page.locator('button', { hasText: 'Nhà riêng' })
    await expect(officeBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(officeBtn).toContainText('88 Láng Hạ')
    await expect(page.locator('#addressLine')).toHaveCount(0)

    await homeBtn.click()
    await expect(homeBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(homeBtn).toContainText('101 Xuân Thủy')
    await expect(page.locator('#addressLine')).toHaveCount(0)

    const manualBtn = page.getByRole('button', { name: /Nhập địa chỉ khác/i })
    await manualBtn.click()
    await expect(manualBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#addressLine')).toBeVisible()
    await page.locator('#addressLine').fill('102 Xuân Thủy')

    await officeBtn.click()
    await expect(officeBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#addressLine')).toHaveCount(0)
  })

  test('[TC-27 + TC-28] Tạo Đơn #1 (hủy UC11), Đơn #2 (cọc/hoàn thành/đánh giá), Đơn #3 (từ chối), Đơn #4 (NCC hủy)', async () => {
    const createBookingViaUi = async (dateVi, time24, note) => {
      await page.goto(`/booking/new?serviceId=${acServiceId}`)
      const card = page.locator('button', { hasText: SERVICE_AC_TITLE }).first()
      if ((await card.count()) > 0) await card.click()

      await page.locator('#bookingDate').fill(dateVi)
      await page.locator('#bookingDate').blur()
      await page.locator('#bookingTime').selectOption(time24)
      await page.locator('#customerNote').fill(note)
      await page.getByRole('button', { name: 'Xác nhận & Gửi yêu cầu đặt lịch' }).click()

      await expect(page).toHaveURL(/\/customer\/bookings\/\d+$/)
      const urlParts = page.url().split('/')
      const id = Number(urlParts[urlParts.length - 1])
      const codeHeading = page.locator('h1', { hasText: /^BK-/ })
      await expect(codeHeading).toBeVisible()
      const code = (await codeHeading.innerText()).trim()
      return { id, code }
    }

    const b1 = await createBookingViaUi(DAY1.vi, '09:00', 'Đơn 1 test khách hủy')
    booking1Id = b1.id
    booking1Code = b1.code
    await expect(page.getByText('Đang chờ thợ xác nhận')).toBeVisible()

    const b2 = await createBookingViaUi(DAY1.vi, '14:00', 'Đơn 2 test cọc & hoàn thành')
    booking2Id = b2.id
    booking2Code = b2.code

    const b3 = await createBookingViaUi(DAY2.vi, '10:00', 'Đơn 3 test NCC từ chối')
    expect(b3.id).toBeGreaterThan(0)
    booking3Code = b3.code

    const b4 = await createBookingViaUi(DAY2.vi, '14:00', 'Đơn 4 test NCC hủy đơn đã nhận')
    booking4Id = b4.id
  })

  // =========================================================================
  // PHASE 5 & 6: Vòng đời Đơn (UC10, UC11, UC21, UC22, UC40, UC41) + UC09/UC49 VNPay
  // =========================================================================

  test('[TC-29 + TC-30] Khách xem danh sách đơn (UC10) & Hủy Đơn #1 (UC11 + Escape + Fix CancelBookingModal)', async () => {
    await page.goto('/customer/bookings')
    const card1 = page.locator('article', { hasText: booking1Code })
    await expect(card1).toBeVisible()
    await expect(page.locator('article', { hasText: booking2Code })).toBeVisible()
    await card1.getByRole('button', { name: new RegExp(booking1Code) }).click()
    await expect(page.getByRole('dialog', { name: 'Thông tin lịch hẹn' })).toContainText(booking1Code)
    await card1.getByRole('button', { name: 'Hủy đơn' }).click()

    const cancelDialog = page.locator('[role="dialog"]')
    await expect(cancelDialog).toBeVisible()
    // Xác minh Fix CancelBookingModal hiện đúng tiêu đề chính sách hủy miễn phí
    await expect(cancelDialog.getByText(/Hủy miễn phí/i)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(cancelDialog).toHaveCount(0)

    await card1.getByRole('button', { name: new RegExp(booking1Code) }).click()
    await card1.getByRole('button', { name: 'Hủy đơn' }).click()
    await cancelDialog.locator('textarea').fill('Thay đổi kế hoạch cá nhân E2E')
    await cancelDialog.getByRole('button', { name: 'Xác nhận hủy đơn' }).click()

    await expect(card1.getByText('Đã hủy')).toBeVisible()

    // Kiểm tra chi tiết đơn #1 ghi nhận lịch sử trạng thái
    await page.goto(`/customer/bookings/${booking1Id}`)
    await expect(page.getByText('Lịch sử trạng thái đơn')).toBeVisible()
    await expect(page.getByText(/Chờ xác nhận → Đã hủy/)).toBeVisible()
    await uiLogoutFromAccountMenu(page)
  })

  test('[TC-31 + TC-32 + TC-33] NCC xem đơn (UC40), Từ chối Đơn #3 (validation lý do) & Chấp nhận Đơn #2, #4 (UC21)', async () => {
    await page.goto('/provider/login')
    await page.locator('#provider-email').fill(PROVIDER_EMAIL)
    await page.locator('#provider-password').fill(PROVIDER_NEW_PASSWORD)
    await submitLoginHandlingRateLimit(page, 'Đăng nhập Đối tác')
    await expect(page).toHaveURL(/\/provider$/)
    await page.goto('/provider/bookings')

    // Từ chối Đơn #3 (kiểm tra validation lý do trống)
    const card3 = page.locator('article', { hasText: booking3Code })
    await expect(card3).toBeVisible()
    await card3.getByRole('button', { name: 'Từ chối' }).click()
    const rejectDialog = page.locator('[role="dialog"]')
    await rejectDialog.getByRole('button', { name: 'Xác nhận từ chối' }).click()
    await expect(rejectDialog.getByRole('alert')).toBeVisible()
    await rejectDialog.locator('textarea').fill('Lịch sửa chữa trùng ca đột xuất')
    await rejectDialog.getByRole('button', { name: 'Xác nhận từ chối' }).click()
    await expect(card3.getByText('Từ chối')).toBeVisible()

    // Chấp nhận Đơn #2 & Đơn #4
    const card2 = page.locator('article', { hasText: booking2Code })
    await card2.getByRole('button', { name: 'Chấp nhận' }).click()
    await expect(card2.getByText('Chờ đặt cọc')).toBeVisible()

    const booking4Code = runSql(`SELECT booking_code FROM bookings WHERE id = ${booking4Id};`)
    const b4Card = page.locator('article', { hasText: booking4Code })
    await b4Card.getByRole('button', { name: 'Chấp nhận' }).click()
    await expect(b4Card.getByText('Chờ đặt cọc')).toBeVisible()

    // UC41: Hủy Đơn #4 vừa chấp nhận (lý do >= 5 ký tự)
    await b4Card.getByRole('button', { name: 'Hủy đơn' }).click()
    const cancelDialog = page.locator('[role="dialog"]')
    await cancelDialog.getByRole('button').filter({ hasText: 'Kỹ thuật viên' }).click()
    await cancelDialog.getByRole('button', { name: 'Xác nhận hủy đơn' }).click()
    await expect(b4Card.getByText('Đã hủy')).toBeVisible()

    await uiLogoutFromAccountMenu(page)
  })

  test('[TC-34 + TC-36 + TC-37 + TC-38 + TC-39] UC09/UC49: Nút Thanh toán cọc, 503 Maintenance, URL /payments/result & Auth ReturnUrl', async () => {
    // TC-39: Guest vào /payments/result?paymentId=123 -> login Khách -> quay lại đúng URL
    await page.goto('/payments/result?paymentId=123')
    await expect(page).toHaveURL(/\/login/)
    await uiLoginCustomer(page)
    await expect(page).toHaveURL(/\/payments\/result\?paymentId=123/)

    // TC-37: paymentId thiếu / returnStatus=unverified / sai định dạng
    await page.goto('/payments/result?returnStatus=unverified')
    await expect(page.getByRole('heading', { name: 'Không thể xác minh thông tin giao dịch' })).toBeVisible()

    await page.goto('/payments/result?paymentId=abc')
    await expect(page.getByRole('heading', { name: 'Không thể xác minh thông tin giao dịch' })).toBeVisible()

    // TC-38: paymentId không tồn tại (404)
    await page.goto('/payments/result?paymentId=999999')
    await expect(page.getByRole('heading', { name: 'Không thể lấy thông tin giao dịch' })).toBeVisible()

    // TC-34: CustomerBookingsPage hiển thị nút "Thanh toán cọc" cho Đơn #2 -> nhảy tới #deposit
    await page.goto('/customer/bookings')
    const card2 = page.locator('article', { hasText: booking2Code })
    await card2.getByRole('button', { name: /Thanh toán cọc/i }).click()
    await expect(page).toHaveURL(new RegExp(`/customer/bookings/${booking2Id}#deposit`))
    await expect(page.getByRole('heading', { name: 'Thanh toán tiền cọc 30%' })).toBeVisible()

    // TC-36: Bấm "Thanh toán cọc qua VNPay" (local PAYMENT_ENABLED=false -> bắt đúng request POST + xử lý 503 sạch)
    const payPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/v1/customer/bookings/${booking2Id}/payments`) &&
        res.request().method() === 'POST'
    )
    await page.getByRole('button', { name: 'Thanh toán cọc qua VNPay' }).click()
    const payRes = await payPromise
    const payReqBody = payRes.request().postDataJSON()
    expect(payReqBody.kind).toBe('DEPOSIT')
    expect(payReqBody.clientRequestKey).toBeTruthy()
    expect([200, 201, 503]).toContain(payRes.status())
    if (payRes.status() === 503) {
      await expect(page.getByText(/tạm bảo trì/i)).toBeVisible()
    }
  })

  test('[TC-40..43 + TC-35 + TC-44] PaymentResult SUCCEEDED (DB thật) + FAILED/429 UI -> NCC Bắt đầu/Hoàn thành (UC22) -> Đánh giá (UC12)', async () => {
    // Tạo giao dịch cọc SUCCEEDED + APPLIED hợp lệ cho Đơn #2 trong DB & chuyển giờ bắt đầu về hiện tại để test UC22
    const depAmount = Number(
      runSql(`SELECT deposit_amount_vnd FROM bookings WHERE id = ${booking2Id};`)
    )
    realDepositPaymentId = promoteBookingConfirmedWithDepositPayment(
      booking2Id,
      customerAccountId,
      depAmount,
      { shiftToNow: true }
    )

    // TC-43: /payments/result?paymentId=<real> đọc API thật từ Backend
    await page.goto(`/payments/result?paymentId=${realDepositPaymentId}`)
    await expect(page.getByText(/Thanh toán cọc( 30%)? thành công/)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Đã ghi nhận tiền đặt cọc' })).toBeVisible()
    await expect(page.getByText('Đã xác nhận').first()).toBeVisible()
    await expect(page.getByText('Môi trường thử nghiệm VNPay Sandbox')).toBeVisible()

    // Không lộ raw enum
    await expect(page.getByText('PENDING_DEPOSIT')).toHaveCount(0)
    await expect(page.getByText('CONFIRMED')).toHaveCount(0)

    // Bấm "Xem chi tiết đơn hàng" -> Đơn #2 đã "Đã xác nhận" & "Đã thanh toán"
    await page.getByRole('button', { name: 'Xem chi tiết đơn hàng' }).click()
    await expect(page).toHaveURL(new RegExp(`/customer/bookings/${booking2Id}`))
    await expect(page.getByText('Đã xác nhận').first()).toBeVisible()
    await expect(page.getByText('Đã thanh toán').first()).toBeVisible()

    // TC-41 + TC-42: Kiểm thử giao diện nhánh FAILED + nút Thử thanh toán lại + 429 Sync Too Soon countdown
    let syncHit = 0
    await page.route(`${API_URL}/v1/customer/payments/999001`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'OK',
          data: {
            id: 999001,
            bookingId: booking2Id,
            bookingStatus: 'PENDING_DEPOSIT',
            kind: 'DEPOSIT',
            processor: 'VNPAY',
            environment: 'sandbox',
            merchantReference: 'NPSYNTHETIC01',
            expectedAmountVnd: 75000,
            receivedAmountVnd: null,
            status: 'FAILED',
            allocationStatus: null,
            refundDueVnd: null,
            refundReason: null,
            expiresAt: new Date(Date.now() + 600000).toISOString(),
            gatewayPaidAt: null,
            succeededAt: null,
            failureReason: 'Tài khoản không đủ số dư để thực hiện giao dịch (rc=51, ts=02).',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        }),
      })
    })
    await page.route(`${API_URL}/v1/customer/payments/999001/sync`, async (route) => {
      syncHit += 1
      await route.fulfill({
        status: 429,
        headers: { 'Retry-After': '8', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: 'PAYMENT_SYNC_TOO_SOON',
          message: 'Vui lòng chờ trước khi đồng bộ lại.',
        }),
      })
    })
    await page.goto('/payments/result?paymentId=999001')
    await expect(page.getByText('Thanh toán chưa thành công')).toBeVisible()
    await expect(page.getByText(/không đủ số dư/i)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Thử thanh toán lại' })).toBeVisible()
    await page.getByRole('button', { name: 'Đồng bộ trạng thái' }).click()
    await expect(page.getByRole('button', { name: /Đồng bộ lại sau \d+s/i })).toBeDisabled()
    expect(syncHit).toBe(1)
    await page.unroute(`${API_URL}/v1/customer/payments/999001`)
    await page.unroute(`${API_URL}/v1/customer/payments/999001/sync`)

    await uiLogoutFromAccountMenu(page)

    // TC-35: NCC Bắt đầu -> Hoàn thành Đơn #2 (kiểm tra luôn fix ServiceActionModal actionType!)
    await page.goto('/provider/login')
    await page.locator('#provider-email').fill(PROVIDER_EMAIL)
    await page.locator('#provider-password').fill(PROVIDER_NEW_PASSWORD)
    await submitLoginHandlingRateLimit(page, 'Đăng nhập Đối tác')
    await expect(page).toHaveURL(/\/provider$/)
    await page.goto('/provider/bookings')

    const provCard2 = page.locator('article', { hasText: booking2Code })
    await provCard2.getByRole('button', { name: 'Bắt đầu' }).click()
    await expect(page.locator('#service-action-modal-title')).toHaveText('Bắt đầu dịch vụ')
    await page.locator('#service-action-note').fill('Đã kiểm tra thiết bị trước khi làm')
    await page.locator('[role="dialog"]').getByRole('button', { name: 'Bắt đầu dịch vụ' }).click()
    await expect(provCard2.getByText('Đang thực hiện')).toBeVisible()

    await provCard2.getByRole('button', { name: 'Hoàn thành' }).click()
    await expect(page.locator('#service-action-modal-title')).toHaveText('Hoàn thành dịch vụ')
    await page.locator('#service-action-note').fill('Đã vệ sinh sạch sẽ và chạy thử ổn định')
    await page.locator('[role="dialog"]').getByRole('button', { name: 'Xác nhận hoàn thành' }).click()
    await expect(provCard2.getByText('Hoàn thành')).toBeVisible()

    await uiLogoutFromAccountMenu(page)

    // TC-44: Khách hàng Đánh giá Đơn #2 (UC12)
    await page.goto('/login')
    await uiLoginCustomer(page)
    await expect(page).toHaveURL(`${BASE_URL}/`)
    await page.goto('/customer/bookings')
    const custCard2 = page.locator('article', { hasText: booking2Code })
    await custCard2.getByRole('button', { name: 'Đánh giá' }).click()
    await expect(page).toHaveURL(new RegExp(`/customer/bookings/${booking2Id}#review`))

    await page.getByRole('radio', { name: /5 sao/i }).click()
    await page.locator('#bookingReviewComment').fill('Thợ đến đúng giờ, làm sạch sẽ và nhiệt tình!')
    await page.getByRole('button', { name: 'Gửi đánh giá' }).click()

    await expect(page.getByText('5/5')).toBeVisible()
    await expect(page.getByText('Thợ đến đúng giờ, làm sạch sẽ và nhiệt tình!')).toBeVisible()
    await page.reload()
    await expect(page.getByText('5/5')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Gửi đánh giá' })).toHaveCount(0)
  })

  // =========================================================================
  // PHASE 7: Chat Realtime WebSocket STOMP (UC13) & Khiếu nại (UC39) (TC-45..49)
  // =========================================================================

  test('[TC-45 + TC-46 + TC-47] Chat từ BookingDetail, WebSocket STOMP /ws live push & Đã xem (UC13)', async () => {
    await page.goto(`/customer/bookings/${booking2Id}`)

    let wsConnectedUrl = ''
    const wsListener = (ws) => {
      if (ws.url().includes('/ws')) {
        wsConnectedUrl = ws.url()
      }
    }
    page.on('websocket', wsListener)

    await page.getByRole('button', { name: 'Nhắn tin nhà cung cấp' }).click()
    await expect(page).toHaveURL(/\/customer\/messages\/\d+/)
    conversationId = Number(page.url().split('/').pop())
    expect(conversationId).toBeGreaterThan(0)

    // Xác minh STOMP /ws đã kết nối (hoặc sau reload trang messages)
    if (!wsConnectedUrl) {
      await page.reload()
      await page.waitForTimeout(800)
    }
    page.off('websocket', wsListener)
    expect(wsConnectedUrl).toContain('/ws')

    // Kiểm tra badge ngữ cảnh mã đơn
    await expect(page.getByText(booking2Code).first()).toBeVisible()

    // Khách gửi tin bằng phím Enter
    const composer = page.getByPlaceholder(/Nhập tin nhắn/i).first()
    await composer.fill('Chào anh, hóa đơn E2E hoàn tất chưa ạ?')
    await composer.press('Enter')
    await expect(page.getByText('Chào anh, hóa đơn E2E hoàn tất chưa ạ?').last()).toBeVisible()

    // F5 kiểm tra bền vững DB
    await page.reload()
    await expect(page.getByText('Chào anh, hóa đơn E2E hoàn tất chưa ạ?').last()).toBeVisible()

    // Nhà cung cấp phản hồi thật từ Backend -> Khách nhận REALTIME qua WebSocket không cần F5!
    await providerReplyInConversation({
      email: PROVIDER_EMAIL,
      password: PROVIDER_NEW_PASSWORD,
      conversationId,
      body: 'Dạ xong xuôi rồi ạ, cảm ơn quý khách đã đánh giá 5 sao!',
    })
    await expect(
      page.getByText('Dạ xong xuôi rồi ạ, cảm ơn quý khách đã đánh giá 5 sao!').last()
    ).toBeVisible({ timeout: 10000 })
  })

  test('[TC-48 + TC-49] Tạo Yêu cầu Hỗ trợ từ BookingDetail & Nhắn tin Hỗ trợ dùng chung (UC39)', async () => {
    await page.goto(`/customer/bookings/${booking2Id}`)
    await page.getByRole('button', { name: 'Gửi yêu cầu hỗ trợ' }).click()
    await expect(page).toHaveURL(new RegExp(`/customer/complaints\\?bookingId=${booking2Id}`))

    const supportForm = page.getByRole('form', { name: 'Gửi yêu cầu hỗ trợ' })
    await expect(supportForm.locator('#complaint-booking-id')).toHaveValue(String(booking2Id))
    await supportForm.locator('#complaint-category').selectOption('PAYMENT')
    await supportForm.locator('#complaint-subject').fill(`Hỗ trợ đối soát E2E ${booking2Code}`)
    await supportForm.locator('#complaint-description').fill('Kiểm tra đối soát giao dịch tiền cọc cho đơn thử nghiệm hoàn tất.')
    await supportForm.getByRole('button', { name: 'Gửi yêu cầu' }).click()

    await expect(page).toHaveURL(/\/customer\/complaints\/\d+/)
    complaintUrl = page.url()

    const supportComposer = page.getByPlaceholder(/Nhập tin nhắn|Nội dung/i).first()
    await supportComposer.fill('Nhờ bộ phận CSKH kiểm tra giúp em trường hợp này nhé.')
    await supportComposer.press('Enter')
    await expect(page.getByText('Nhờ bộ phận CSKH kiểm tra giúp em trường hợp này nhé.')).toBeVisible()

    await page.reload()
    await expect(page.getByText('Nhờ bộ phận CSKH kiểm tra giúp em trường hợp này nhé.')).toBeVisible()
    expect(complaintUrl).toMatch(/\/customer\/complaints\/\d+/)

    await uiLogoutFromAccountMenu(page)
  })

  // =========================================================================
  // PHASE 8: Admin Quản trị (UC29, UC30, UC31) + Anti-AI-Slop + Mobile Responsive (TC-50..55)
  // =========================================================================

  test('[TC-50 + TC-51] Admin Quản lý Người dùng (UC29): Lọc/tìm, tự bảo vệ Admin, Khóa -> chặn login -> Mở khóa -> login lại', async ({ browser }) => {
    await page.goto('/admin/login')
    await page.locator('input[name="email"]').fill(ADMIN_EMAIL)
    await page.locator('input[name="password"]').fill(ADMIN_PASSWORD)
    await submitLoginHandlingRateLimit(page, 'Đăng nhập Quản trị')
    await expect(page).toHaveURL(/\/admin\/dashboard/)

    await page.getByRole('link', { name: /^Người dùng/ }).click()
    await expect(page).toHaveURL(/\/admin\/users/)

    // Kiểm tra dòng Admin không có nút Khóa
    const search = page.getByRole('textbox', { name: 'Tìm theo tên hoặc email' })
    await search.fill(ADMIN_EMAIL)
    await search.press('Enter')
    const adminRow = page.locator('tr', { hasText: ADMIN_EMAIL })
    await adminRow.getByRole('button', { name: `Thao tác với ${ADMIN_EMAIL}` }).click()
    await expect(adminRow.getByRole('button', { name: 'Sao chép email' })).toBeVisible()
    await expect(adminRow.getByRole('button', { name: 'Khóa tài khoản' })).toHaveCount(0)
    await page.keyboard.press('Escape')

    // Tìm khách hàng test để Khóa
    await search.fill(SUSPEND_TARGET_EMAIL)
    await search.press('Enter')
    const targetRow = page.locator('tr', { hasText: SUSPEND_TARGET_EMAIL })
    await expect(targetRow).toBeVisible()
    await expect(targetRow.getByText('Hoạt động')).toBeVisible()

    await targetRow.getByRole('button', { name: 'Chi tiết', exact: true }).click()
    const detail = page.getByRole('dialog', { name: 'Chi tiết tài khoản' })
    await expect(detail).toContainText(SUSPEND_TARGET_EMAIL)
    await expect(page).toHaveURL(/\/admin\/users\?/)
    await detail.getByRole('button', { name: 'Khóa tài khoản' }).click()
    const lockDialog = page.getByRole('dialog', { name: 'Khóa tài khoản' })
    const reason = 'Vi phạm chính sách kiểm thử E2E'
    await lockDialog.locator('textarea').fill(reason)
    await lockDialog.getByRole('button', { name: 'Xác nhận khóa' }).click()
    await expect(targetRow.getByText('Đã khóa')).toBeVisible()
    await targetRow.getByRole('button', { name: 'Chi tiết', exact: true }).click()
    await expect(detail.getByText(ADMIN_EMAIL, { exact: true }).filter({ visible: true })).toBeVisible()
    await page.keyboard.press('Escape')

    // Thử đăng nhập tài khoản bị khóa ở phiên trình duyệt tách biệt -> bị chặn
    const blockedCtx = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 1366, height: 860 } })
    try {
      const tabBlocked = await blockedCtx.newPage()
      await tabBlocked.goto('/login')
      await uiLoginCustomer(tabBlocked, SUSPEND_TARGET_EMAIL, CUSTOMER_PASSWORD)
      await expect(tabBlocked.getByText(/tạm khóa|bị khóa|vô hiệu hóa|suspended/i).first()).toBeVisible()
      await expect(tabBlocked).toHaveURL(/\/login/)
    } finally {
      await blockedCtx.close()
    }

    // Quay lại Admin -> Mở khóa
    await targetRow.getByRole('button', { name: `Thao tác với ${SUSPEND_TARGET_EMAIL}` }).click()
    await targetRow.getByRole('button', { name: 'Mở khóa tài khoản' }).click()
    const unlockDialog = page.getByRole('dialog', { name: 'Mở khóa tài khoản' })
    await expect(unlockDialog).toContainText(reason)
    await expect(unlockDialog.getByText(ADMIN_EMAIL, { exact: true })).toBeVisible()
    await unlockDialog.getByRole('button', { name: 'Xác nhận mở khóa' }).click()
    await expect(targetRow.getByText('Hoạt động')).toBeVisible()
    await targetRow.getByRole('button', { name: 'Chi tiết', exact: true }).click()
    await detail.getByText('Lịch sử khóa/mở khóa').click()
    const history = detail.getByRole('listitem')
    await expect(history.first()).toContainText('Mở khóa tài khoản')
    await expect(history.nth(1)).toContainText(reason)
    await expect(history.nth(1)).toContainText(ADMIN_EMAIL)
    await page.keyboard.press('Escape')

    // Xác nhận khách đã mở khóa đăng nhập lại được ở phiên trình duyệt tách biệt
    const okCtx = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 1366, height: 860 } })
    try {
      const tabOk = await okCtx.newPage()
      await tabOk.goto('/login')
      await uiLoginCustomer(tabOk, SUSPEND_TARGET_EMAIL, CUSTOMER_PASSWORD)
      await expect(tabOk).toHaveURL(`${BASE_URL}/`)
      await uiLogoutFromAccountMenu(tabOk)
    } finally {
      await okCtx.close()
    }
  })

  test('[TC-52 + TC-53] Admin Quản lý Danh mục (UC30) & Đơn hàng (UC31)', async () => {
    // TC-52 Danh mục
    await page.getByRole('link', { name: /^(Quản lý )?Danh mục/ }).click()
    await expect(page).toHaveURL(/\/admin\/categories/)

    await page.getByRole('button', { name: 'Thêm danh mục' }).click()
    const catDialog = page.getByRole('dialog', { name: 'Thêm danh mục' })
    await catDialog.locator('input[name="name"]').fill(CATEGORY_NAME)
    await catDialog.locator('input[name="slug"]').fill(CATEGORY_SLUG)
    await catDialog.getByRole('button', { name: 'Tạo danh mục' }).click()
    await expect(page.locator('tr', { hasText: CATEGORY_NAME })).toBeVisible()

    // Tạm ẩn rồi Kích hoạt lại
    const catRow = page.locator('tr', { hasText: CATEGORY_NAME })
    const actions = catRow.getByRole('button', { name: `Thao tác với ${CATEGORY_NAME}` })
    await actions.click()
    await catRow.getByRole('button', { name: `Tạm ẩn danh mục ${CATEGORY_NAME}` }).click()
    await expect(catRow.getByText('Tạm ẩn')).toBeVisible()
    await actions.click()
    await catRow.getByRole('button', { name: `Kích hoạt danh mục ${CATEGORY_NAME}` }).click()
    await expect(catRow.getByText('Hoạt động')).toBeVisible()

    // TC-53 Admin Đơn hàng & Chi tiết
    await page.getByRole('link', { name: 'Đơn đặt lịch' }).click()
    await expect(page).toHaveURL(/\/admin\/bookings/)
    await page.getByPlaceholder('Tìm theo mã đơn hàng').fill(booking2Code)
    await page.getByPlaceholder('Tìm theo mã đơn hàng').press('Enter')

    const bRow = page.locator('tr', { hasText: booking2Code })
    await expect(bRow).toBeVisible()
    await bRow.getByRole('link', { name: booking2Code }).click()
    await expect(page).toHaveURL(new RegExp(`/admin/bookings/${booking2Id}`))
    await expect(page.getByText('Hoàn thành').first()).toBeVisible()
    await expect(page.getByText(SERVICE_AC_TITLE)).toBeVisible()

    await uiLogoutFromAccountMenu(page)
  })

  test('[TC-54 + TC-55] Kiểm định Anti-AI-Slop & Mobile Responsive (390×844) + Tổng kết 0 JS errors', async () => {
    await page.goto('/login')
    await uiLoginCustomer(page)
    await expect(page).toHaveURL(`${BASE_URL}/`)

    await page.setViewportSize({ width: 390, height: 844 })

    const rawEnumRegex = /\b(PENDING_PROVIDER|PENDING_DEPOSIT|IN_PROGRESS|WAITING_CONFIRMATION|RETURN_REQUIRED|LATE_AFTER_EXPIRY|PAYMENT_IN_PROGRESS)\b/
    const ucRegex = /\bUC\d{2}\b/

    for (const p of visitedPathsForAudit) {
      const targetUrl =
        p === '/payments/result' && realDepositPaymentId
          ? `/payments/result?paymentId=${realDepositPaymentId}`
          : p
      await page.goto(targetUrl, { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(500)

      // Kiểm tra tràn ngang mobile
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )
      expect(overflowPx, `Tràn ngang Mobile trên ${targetUrl} (${overflowPx}px)`).toBeLessThanOrEqual(2)

      // Kiểm tra không lộ raw enum hoặc mã UC ra giao diện người dùng
      const visibleText = await page.locator('body').innerText()
      expect(visibleText, `Lộ raw enum trên ${targetUrl}`).not.toMatch(rawEnumRegex)
      expect(visibleText, `Lộ mã UCxx trên ${targetUrl}`).not.toMatch(ucRegex)

      // Không có animate-ping AI slop
      await expect(page.locator('.animate-ping')).toHaveCount(0)
    }

    await page.setViewportSize({ width: 1366, height: 860 })
    await uiLogoutFromAccountMenu(page)

    expect(pageErrors, `Có lỗi JavaScript console: ${pageErrors.join(' | ')}`).toEqual([])
    expect(unexpectedServerErrors, `Có API 500 bất ngờ: ${unexpectedServerErrors.join(' | ')}`).toEqual([])
  })
})
