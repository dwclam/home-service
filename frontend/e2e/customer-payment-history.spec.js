import { expect, test } from '@playwright/test'

const createdAt = '2026-12-19T07:15:00Z'
const deposit = {
  id: 11, kind: 'DEPOSIT', status: 'SUCCEEDED', allocationStatus: 'APPLIED', processor: 'VNPAY',
  merchantReference: 'NP20261219DEPOSIT', createdAt, expectedAmountVnd: 90000, receivedAmountVnd: 90000,
  refundedAmountVnd: 0, refundDueVnd: 0, remainingRefundVnd: 0, refunds: [],
}

function order(bookingId, serviceTitle, totalPaidVnd, overrides = {}) {
  return {
    bookingId, bookingCode: 'BK-20261219-21BC4' + bookingId, serviceTitle, bookingStatus: 'CONFIRMED',
    totalPaidVnd, depositPaid: true, balancePaid: false,
    payments: [{ ...deposit, id: bookingId * 10, expectedAmountVnd: totalPaidVnd, receivedAmountVnd: totalPaidVnd, ...overrides }],
  }
}

const sofa = order(2, 'Vệ sinh sofa phòng khách', 135000)
sofa.payments.unshift({
  ...deposit, id: 21, kind: 'BALANCE', status: 'PENDING', allocationStatus: null, receivedAmountVnd: null,
  merchantReference: 'NP20261221BALANCE', expectedAmountVnd: 315000, createdAt: '2026-12-21T01:35:00Z',
})
const orders = [
  order(1, 'Vệ sinh điều hòa treo tường', 90000),
  sofa,
  order(3, 'Bảo dưỡng máy giặt', 120000, {
    refundDueVnd: 60000, refundedAmountVnd: 60000, refundReason: 'CANCEL_POLICY',
    refunds: [{
      id: 31, status: 'SUCCEEDED', amountVnd: 60000, settledAmountVnd: 60000, requestedAt: createdAt,
      settledAt: createdAt, bankNameSnapshot: 'VCB', maskedAccountNumberSnapshot: '•••• 4505',
      externalRefundId: 'FT123456', merchantRefundReference: 'NR12345',
    }],
  }),
  order(4, 'Chăm sóc cây cảnh tại nhà', 75000, {
    refundDueVnd: 75000, remainingRefundVnd: 75000, refunds: [{ id: 41, status: 'PENDING' }],
  }),
  order(5, 'Tổng vệ sinh căn hộ', 650000, {
    expectedAmountVnd: 195000, receivedAmountVnd: 195000,
  }),
  order(6, 'Lắp đèn', 30000, { remainingRefundVnd: 30000, refundDueVnd: 30000 }),
]
orders[4].balancePaid = true
orders[4].payments.unshift({
  ...deposit, id: 51, kind: 'BALANCE', expectedAmountVnd: 455000, receivedAmountVnd: 455000,
  merchantReference: 'NP20261221FULL',
})

test.beforeEach(async ({ page }) => {
  await page.routeWebSocket('**/ws', () => {})
  await page.route('**/api/**', route => {
    const { pathname, searchParams } = new URL(route.request().url())
    const reply = json => route.fulfill({ json })
    if (pathname === '/api/auth/csrf') return reply({ token: 'test' })
    if (pathname === '/api/auth/refresh') {
      return reply({ accessToken: 'test', account: { id: 1, accountType: 'CUSTOMER', displayName: 'An Nguyễn' } })
    }
    if (pathname === '/api/v1/customer/payments/summary') {
      return reply({ totalPaidVnd: 1100000, totalRefundedVnd: 60000, pendingPaymentCount: 1, pendingRefundCount: 1 })
    }
    if (pathname === '/api/v1/customer/payments/by-booking') {
      const page = Number(searchParams.get('page'))
      const size = Number(searchParams.get('size'))
      const matched = searchParams.has('keyword') ? [sofa] : orders
      return reply({ success: true, data: {
        items: matched.slice(page * size, (page + 1) * size), size, page,
        totalElements: matched.length, totalPages: Math.ceil(matched.length / size),
      } })
    }
    if (pathname === '/api/v1/customer/bookings/6/payments') {
      return reply({ ...orders[5], canSubmitRefundBankAccount: true, remainingRefundVnd: 30000 })
    }
    return reply({ items: [], totalElements: 0 })
  })
})

test('Chân trang trên điện thoại luôn hiện các liên kết ở lịch sử thanh toán và đơn đặt', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/v1/customer/bookings/agenda?*', route => route.fulfill({
    json: { bookings: { items: [] }, paymentsDue: [], serverTime: createdAt },
  }))
  await page.goto('/customer/payments')
  const footer = page.locator('#footer')
  await expect(footer.getByRole('button')).toHaveCount(0)
  await expect(footer.getByRole('img', { name: 'Nestify' })).toBeVisible()
  await expect(footer.getByRole('link', { name: 'admin@nestify.vn' })).toBeVisible()
  await expect(footer.getByRole('link', { name: 'Chính sách cọc & hoàn tiền' })).toHaveAttribute('href', '/#faq')
  await footer.getByRole('link', { name: 'Đơn đặt của tôi' }).click()
  await expect(page).toHaveURL(/\/customer\/bookings$/)
  await expect(page.getByText('Bạn chưa có đơn đặt nào')).toBeVisible()
  await expect(footer.getByRole('link', { name: 'Lịch sử thanh toán' })).toBeVisible()
})

test('Năm đơn thanh toán và chân trang vừa màn hình laptop trước khi mở chi tiết', async ({ page }) => {
  await page.goto('/customer/payments')
  await expect(page.getByText('1–5 trong 6 đơn đặt')).toBeVisible()
  for (const [width, height] of [[1280, 720], [1366, 768], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('#footer')).toBeInViewport({ ratio: 1 })
  }
})

test('Theo đơn đặt, chỉ đọc khi xem chi tiết và làm mới', async ({ page }) => {
  const writes = []
  page.on('request', req => {
    if (req.url().includes('/customer/') && !['GET', 'OPTIONS'].includes(req.method())) writes.push(req.method())
  })
  await page.goto('/customer/payments')
  await expect(page.getByText('1–5 trong 6 đơn đặt')).toBeVisible()
  await expect(page.getByText('Đã đặt cọc', { exact: true })).toBeVisible()
  await expect(page.getByText('Đã trả đủ')).toBeVisible()
  await expect(page.getByText('Hoàn một phần')).toBeVisible()
  await expect(page.getByText('Đang hoàn tiền')).toBeVisible()
  const group = page.getByRole('button', { name: /Vệ sinh sofa/ })
  await expect(group).toContainText('135.000 đ')
  await expect(group).toContainText('Chờ thanh toán')
  await group.click()
  const balance = page.getByRole('button', { name: /Phần còn lại 70%/ })
  await expect(balance).toContainText('315.000 đ')
  await balance.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('NP20261221BALANCE')
  await expect(dialog.getByRole('link', { name: 'Xem kết quả thanh toán' })).toHaveAttribute('href', '/payments/result?paymentId=21')
  await page.keyboard.press('Escape')
  await expect(balance).toBeFocused()
  await page.getByRole('button', { name: /Bảo dưỡng máy giặt/ }).click()
  await expect(balance).toBeHidden()
  await page.getByRole('button', { name: /Đặt cọc 30%/ }).click()
  await expect(dialog).toContainText('•••• 4505')
  await expect(dialog).toContainText('FT123456')
  await dialog.getByText('Chi tiết lần hoàn').click()
  await expect(dialog.getByText('NR12345')).toBeVisible()
  await dialog.getByRole('button', { name: 'Đóng chi tiết' }).click()
  await page.getByRole('button', { name: 'Làm mới' }).click()
  await expect(page.getByRole('button', { name: 'Làm mới' })).toBeEnabled()
  expect(writes).toEqual([])
})

test('Phân trang và tài khoản nhận hoàn của đơn', async ({ page }) => {
  await page.goto('/customer/payments')
  await page.getByRole('button', { name: 'Trang sau' }).click()
  await expect(page.getByText('6–6 trong 6 đơn đặt')).toBeVisible()
  await page.getByRole('button', { name: /Lắp đèn/ }).click()
  await page.getByRole('button', { name: 'Tài khoản nhận hoàn' }).click()
  await expect(page).toHaveURL(/bookingId=6/)
  await expect(page.getByRole('heading', { name: /Lịch sử thanh toán & hoàn tiền/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Lưu tài khoản nhận hoàn/ })).toBeVisible()
  await page.goBack()
  await expect(page.getByText('6–6 trong 6 đơn đặt')).toBeVisible()
})

test('Tìm theo giao dịch, lọc và xóa bộ lọc trên điện thoại', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/customer/payments')
  await page.getByRole('searchbox').fill('NP20261221BALANCE')
  await expect(page.getByText('1–1 trong 1 đơn đặt')).toBeVisible()
  await page.getByRole('button', { name: 'Bộ lọc', exact: true }).click()
  await page.getByLabel('Loại thanh toán').selectOption('BALANCE')
  await page.getByLabel('Trạng thái giao dịch').selectOption('PENDING')
  await page.getByLabel('Từ ngày').fill('21/12/2026')
  await page.getByLabel('Đến ngày').fill('21/12/2026')
  await page.keyboard.press('Escape')
  const request = page.waitForRequest(req => req.url().includes('/payments/by-booking?') && req.url().includes('kind=BALANCE'))
  await page.getByRole('button', { name: 'Áp dụng' }).click()
  const params = new URL((await request).url()).searchParams
  expect(params.get('status')).toBe('PENDING')
  expect(params.get('keyword')).toBe('NP20261221BALANCE')
  expect(Date.parse(params.get('createdTo')) - Date.parse(params.get('createdFrom'))).toBe(86400000)
  await page.getByRole('button', { name: 'Xóa bộ lọc và từ khóa' }).click()
  await expect(page.getByRole('searchbox')).toHaveValue('')
  await page.getByRole('button', { name: /Vệ sinh sofa/ }).click()
  await expect(page.getByRole('button', { name: /Đặt cọc 30%/ })).toBeVisible()
  expect(await page.locator('.ph-history').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('Không nhầm khoản chưa xác minh với giao dịch đã thu hay số tiền hoàn bằng 0', async ({ page }) => {
  const unresolved = order(7, 'Sửa điện', 0, {
    status: 'UNKNOWN', allocationStatus: null, receivedAmountVnd: null, expectedAmountVnd: 70000,
    refundDueVnd: null, remainingRefundVnd: null,
  })
  unresolved.depositPaid = false
  const extra = order(8, 'Giặt rèm', 300000, {
    refundDueVnd: 150000, refundedAmountVnd: 200000, remainingRefundVnd: -50000,
  })
  await page.route('**/payments/by-booking?*', route => route.fulfill({
    json: { items: [unresolved, extra], page: 0, size: 5, totalElements: 2, totalPages: 1 },
  }))
  await page.goto('/customer/payments')
  await page.getByRole('button', { name: /Sửa điện.*Chưa rõ kết quả/ }).click()
  const payment = page.getByRole('button', { name: /Đặt cọc 30%/ })
  await payment.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Chưa xác định')).toHaveCount(3)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /Giặt rèm/ }).click()
  await payment.click()
  await expect(dialog).toContainText('-50.000 đ · Hoàn vượt nghĩa vụ')
})
