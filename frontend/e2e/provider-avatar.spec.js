import { expect, test } from '@playwright/test'

const original = '/api/uploads/00000000-0000-4000-8000-000000000001.png'
const uploaded = '/api/uploads/00000000-0000-4000-8000-000000000002.png'

test.beforeEach(async ({ page }) => {
  let profile = { businessName: 'Điện lạnh', city: 'Hà Nội', logoUrl: original }

  await page.routeWebSocket('**/ws', () => {})
  await page.route('**/api/**', route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path === '/api/auth/csrf') return route.fulfill({ json: { token: 'test' } })
    if (path === '/api/auth/refresh') {
      return route.fulfill({ json: {
        accessToken: 'test',
        account: { id: 1, accountType: 'PROVIDER', displayName: 'Nguyễn An' },
      } })
    }
    if (path === '/api/provider/profile') {
      if (request.method() === 'PUT') profile = request.postDataJSON()
      return route.fulfill({ json: { success: true, data: profile } })
    }
    if (path === '/api/v1/provider/uploads/images') {
      return route.fulfill({ json: { success: true, data: { url: uploaded } } })
    }
    if (path === original || path === uploaded) {
      return route.fulfill({ path: 'public/favicon.png', contentType: 'image/png' })
    }
    return route.fulfill({ json: { items: [], totalElements: 0 } })
  })
})

test('Ảnh trên thanh tài khoản theo bản xem trước và chỉ giữ thay đổi đã lưu', async ({ page }) => {
  const menu = page.getByRole('button', { name: 'Nguyễn An' })
  const avatar = menu.locator('img')
  const upload = page.locator('#logoFileInput')
  const save = page.getByRole('button', { name: 'Lưu hồ sơ' })
  await page.goto('/provider/profile')
  await expect(avatar).toHaveAttribute('src', original)
  await expect(avatar).toBeVisible()
  await upload.setInputFiles('public/favicon.png')
  await expect(avatar).toHaveAttribute('src', uploaded)
  await expect(page.locator('.prf-photo img')).toHaveAttribute('src', uploaded)
  await expect(page.locator('.prf-preview img')).toHaveAttribute('src', uploaded)
  await page.getByRole('button', { name: 'Hoàn tác' }).click()
  await expect(avatar).toHaveAttribute('src', original)

  await upload.setInputFiles('public/favicon.png')
  await expect(avatar).toHaveAttribute('src', uploaded)
  await save.click()
  await expect(page.getByText('Đã cập nhật hồ sơ.')).toBeVisible()
  await page.getByRole('button', { name: 'Gỡ ảnh' }).click()
  await expect(avatar).toHaveCount(0)
  await page.getByRole('link', { name: 'Đánh giá' }).click()
  await expect(avatar).toHaveAttribute('src', uploaded)
  await page.reload()
  await expect(avatar).toHaveAttribute('src', uploaded)

  await page.getByRole('link', { name: 'Hồ sơ cơ sở' }).click()
  await page.getByRole('button', { name: 'Gỡ ảnh' }).click()
  await save.click()
  await expect(page.getByText('Đã cập nhật hồ sơ.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Tải ảnh lên' })).toBeVisible()
  await expect(menu.getByText('N', { exact: true })).toBeVisible()
})

test('Trên di động, ảnh lỗi hiện chữ cái và có thể thay bằng ảnh mới', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**' + original, route => route.fulfill({ status: 404 }))
  const menu = page.getByRole('button', { name: 'Nguyễn An' })
  await page.goto('/provider/profile')
  await expect(page.getByRole('button', { name: 'Đổi ảnh' })).toBeVisible()
  await expect(menu.getByText('N', { exact: true })).toBeVisible()
  await page.locator('#logoFileInput').setInputFiles('public/favicon.png')
  await expect(menu.locator('img')).toHaveAttribute('src', uploaded)
  await expect(menu.locator('img')).toBeVisible()
  await menu.click()
  await expect(page.getByRole('menuitem', { name: 'Hồ sơ cơ sở' })).toBeVisible()
})
