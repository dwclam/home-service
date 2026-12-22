import { expect, test } from '@playwright/test'

const reference = Date.parse('2026-12-21T15:00:00+07:00')
const inMinutes = n => new Date(reference + n * 60000).toISOString()

function booking(id, serviceTitle, providerName, status, day, hour, duration, totalAmountVnd) {
  const startsAt = '2026-12-' + day + 'T' + hour + ':00:00+07:00'
  return {
    id, bookingCode: 'BK-20261218-81561' + id, serviceTitle, providerName, providerId: 2, status,
    startsAt, endsAt: new Date(Date.parse(startsAt) + duration * 60000).toISOString(),
    addressLine: '18 Tạ Quang Bửu', ward: 'Bạch Mai', city: 'Hà Nội', version: 4,
    totalAmountVnd, depositAmountVnd: totalAmountVnd * 0.3,
  }
}

async function setup(page, balanceMinutes = 1140) {
  const deposit = { ...booking(2, 'Vệ sinh điều hòa treo tường', 'Điện lạnh An Phát', 'PENDING_DEPOSIT', 22, '09', 90, 300000), depositDueAt: inMinutes(12) }
  const items = [
    { ...booking(1, 'Lắp đèn phòng khách', 'Điện Minh Quang', 'PENDING_PROVIDER', 24, '08', 60, 250000), requestExpiresAt: inMinutes(30) },
    deposit,
    booking(3, 'Tổng vệ sinh căn hộ', 'Nhà Sạch 365', 'CONFIRMED', 22, '14', 180, 600000),
    booking(4, 'Vệ sinh sofa phòng khách', 'Sạch Như Mới', 'COMPLETED', 21, '08', 120, 450000),
    booking(5, 'Chăm sóc cây cảnh', 'Vườn Xanh Hà Nội', 'COMPLETED', 19, '15', 90, 250000),
    booking(6, 'Vệ sinh máy giặt', 'Điện lạnh An Phát', 'CANCELLED', 18, '10', 60, 500000),
  ]
  const state = { paid: false, writes: [], serverTime: inMinutes(0) }
  await page.routeWebSocket('**/ws', () => {})
  await page.route('**/api/**', route => {
    const req = route.request()
    const { pathname, searchParams } = new URL(req.url())
    const reply = json => route.fulfill({ json })
    if (pathname === '/api/auth/csrf') return reply({ token: 'test' })
    if (pathname === '/api/auth/refresh') {
      return reply({ accessToken: 'test', account: { id: 1, accountType: 'CUSTOMER', displayName: 'Trần Thu Hà' } })
    }
    if (pathname.startsWith('/api/v1/customer/') && req.method() === 'POST') state.writes.push(req.postDataJSON())
    if (pathname === '/api/v1/customer/bookings/agenda') {
      const page = Number(searchParams.get('page'))
      const size = Number(searchParams.get('size'))
      const view = searchParams.get('view')
      const status = searchParams.get('status')
      const keyword = searchParams.get('keyword') || ''
      const paymentsDue = []
      if (Date.parse(state.serverTime) < Date.parse(deposit.depositDueAt)) {
        paymentsDue.push({ bookingId: 2, status: deposit.status, amountVnd: 90000, dueAt: deposit.depositDueAt })
      }
      if (!state.paid) paymentsDue.push({
        bookingId: 4, bookingCode: items[3].bookingCode, status: 'COMPLETED', dueAt: inMinutes(balanceMinutes), amountVnd: 315000,
      })
      const matched = items.filter(b => {
        if (status && b.status !== status) return false
        if (view === 'DUE' && !paymentsDue.some(due => due.bookingId === b.id)) return false
        if (view === 'UPCOMING' && b.id > 3) return false
        if (view === 'ENDED' && b.id <= 3) return false
        return b.serviceTitle.includes(keyword) || b.bookingCode.includes(keyword)
      })
      return reply({ success: true, data: {
        bookings: { items: matched.slice(page * size, (page + 1) * size), page, size,
          totalPages: Math.ceil(matched.length / size), totalElements: matched.length },
        serverTime: state.serverTime, paymentsDue,
      } })
    }
    if (pathname === '/api/v1/customer/bookings/1/cancel') {
      items[0].status = 'CANCELLED'
      return reply({ success: true, data: items[0] })
    }
    if (pathname === '/api/v1/customer/conversations' && req.method() === 'POST') return reply({ id: 99 })
    return reply({ items: [], totalElements: 0 })
  })
  await page.goto('/customer/bookings')
  await expect(page.getByText('1–5 trong 6 đơn đặt')).toBeVisible()
  return state
}

test('Theo ngày hẹn, hạn trả 70% và lọc các khoản cần trả', async ({ page }) => {
  const state = await setup(page)
  const day = page.getByRole('heading', { name: 'Ngày mai, 22/12' })
  await expect(day).toHaveCount(1)
  const group = page.locator('.agenda-group', { has: day })
  await expect(group.getByRole('article')).toHaveCount(2)
  await expect(group.getByRole('article').first()).toContainText('09:00')
  await expect(group.getByRole('article').last()).toContainText('14:00')
  await expect(page.getByText('Hạn trả 10:00 · 22/12')).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Đặt lịch mới', exact: true })).toHaveAttribute('href', '/booking/new')
  await page.getByRole('button', { name: 'Trang sau' }).click()
  await expect(page.getByText('6–6 trong 6 đơn đặt')).toBeVisible()
  await page.getByRole('button', { name: '2 đơn cần thanh toán' }).click()
  await expect(page.locator('article')).toHaveCount(2)
  await page.getByRole('button', { name: 'Bộ lọc' }).click()
  await page.getByRole('button', { name: 'Đã xác nhận', exact: true }).click()
  await expect(page.locator('article')).toHaveCount(1)
  await page.getByRole('button', { name: 'Tất cả', exact: true }).click()
  await page.getByRole('searchbox').fill('815616')
  await expect(page.getByText('Vệ sinh máy giặt', { exact: false })).toBeVisible()
  await page.getByRole('searchbox').fill('xyz')
  await page.getByRole('button', { name: 'Xóa bộ lọc và từ khóa' }).click()
  expect(state.writes).toEqual([])
  await page.getByRole('button', { name: /Thanh toán cọc/ }).click()
  await expect(page).toHaveURL(/bookings\/2#deposit$/)
})

test('Cảnh báo xuyên bộ lọc, thanh toán đúng đơn, cọc còn chờ không chặn đặt lịch', async ({ page }) => {
  const state = await setup(page, -10)
  await expect(page.getByText('Quá hạn 14:50 · 21/12')).toBeVisible()
  await page.getByRole('button', { name: 'Sắp tới' }).click()
  await expect(page.locator('article')).toHaveCount(3)
  await expect(page.getByRole('button', { name: 'Đặt lịch mới' })).toBeDisabled()
  await expect(page.getByRole('link', { name: 'Thanh toán ngay' })).toHaveAttribute('href', '/customer/bookings/4#balance')
  state.paid = true
  await page.getByRole('button', { name: 'Làm mới' }).click()
  await expect(page.getByText('Tạm ngừng đặt lịch mới')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Đặt lịch mới', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '1 đơn cần thanh toán' }).click()
  await expect(page.locator('article')).toHaveCount(1)
})

test('Tự chuyển sang quá hạn và ngừng cho đặt cọc hết hạn', async ({ page }) => {
  await page.clock.install({ time: new Date(reference) })
  const state = await setup(page, 2)
  state.serverTime = inMinutes(3)
  await page.clock.fastForward(180000)
  await expect(page.getByText('Tạm ngừng đặt lịch mới')).toBeVisible()
  state.serverTime = inMinutes(13)
  await page.clock.fastForward(600000)
  await expect(page.getByRole('button', { name: /Thanh toán cọc/ })).toHaveCount(0)
  await expect(page.getByText('Hết hạn đặt cọc')).toBeVisible()
  await page.getByRole('link', { name: 'Thanh toán ngay' }).click()
  await expect(page).toHaveURL(/bookings\/4#balance$/)
})

test('Xem nhanh, hủy theo phiên bản và nhắn tin đúng đối tác', async ({ page }) => {
  const state = await setup(page)
  await page.getByRole('button', { name: /Lắp đèn/ }).click()
  await expect(page.getByRole('link', { name: 'Chi tiết đơn' })).toHaveAttribute('href', '/customer/bookings/1')
  await page.getByRole('button', { name: 'Hủy đơn' }).click()
  await page.getByRole('textbox').fill('Bận đột xuất')
  await page.getByRole('button', { name: 'Xác nhận hủy đơn' }).click()
  await expect(page.getByText('Đã hủy', { exact: true })).toBeVisible()
  expect(state.writes).toEqual([{ version: 4, reason: 'Bận đột xuất' }])
  await page.locator('article', { hasText: 'Tổng vệ sinh' }).getByRole('button', { name: 'Nhắn tin' }).click()
  await expect(page).toHaveURL(/customer\/messages\/99$/)
  expect(state.writes.at(-1)).toEqual({ providerId: 2, bookingId: 3 })
})

test('Năm đơn và chân trang vừa màn hình laptop kể cả khi có cảnh báo quá hạn', async ({ page }) => {
  await setup(page, -10)
  await expect(page.getByText('Tạm ngừng đặt lịch mới')).toBeVisible()
  for (const [width, height] of [[1280, 720], [1366, 768], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('#footer')).toBeInViewport({ ratio: 1 })
  }
})

test('Bố cục nhỏ và thao tác đánh giá', async ({ page }) => {
  await setup(page)
  for (const width of [320, 390, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: 850 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.getByRole('button', { name: 'Đánh giá', exact: true }).click()
  await expect(page).toHaveURL(/bookings\/5#review$/)
})

test('Chân trang đồng nhất giữa đơn đặt, trang chủ, dịch vụ và cách hoạt động', async ({ page }) => {
  await setup(page)
  const footer = page.locator('#footer')
  await expect(footer.getByRole('button')).toHaveCount(0)
  const logo = footer.getByRole('link', { name: 'Nestify - Về trang chủ' })
  await expect(logo).toHaveAttribute('href', '/')
  await expect(logo.getByRole('img')).toHaveAttribute('src', await page.locator('#top img[alt="Nestify"]').getAttribute('src'))
  await expect(footer.getByRole('link', { name: /Hỗ trợ & Khiếu nại/ })).toHaveAttribute('href', '/customer/complaints')
  await expect(footer.getByRole('link', { name: 'Lịch sử thanh toán' })).toHaveAttribute('href', '/customer/payments')
  await footer.getByRole('link', { name: 'Chính sách cọc & hoàn tiền' }).click()
  await expect(page).toHaveURL(/\/#faq$/)
  await expect(page.locator('#faq')).toBeVisible()
  await expect(footer.getByRole('heading', { name: 'Tài khoản của bạn' })).toBeVisible()
  await expect(footer.getByRole('heading', { name: 'Liên hệ hỗ trợ' })).toBeVisible()
  await footer.getByRole('link', { name: 'Khám phá dịch vụ' }).click()
  await expect(page).toHaveURL(/\/services$/)
  await expect(footer.getByRole('heading', { name: 'Liên hệ hỗ trợ' })).toBeVisible()
  await footer.getByRole('link', { name: 'Quy trình hoạt động' }).click()
  await expect(page).toHaveURL(/\/#how-it-works$/)
  await expect(page.locator('#how-it-works')).toBeVisible()
  await expect(logo).toBeVisible()
})
