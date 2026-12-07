import { defineConfig } from '@playwright/test'

const isHeadless = process.env.PW_HEADLESS === '1'
const slowMo = Number.isFinite(Number(process.env.PW_SLOWMO))
  ? Number(process.env.PW_SLOWMO)
  : isHeadless
    ? 0
    : 120

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: {
    timeout: 12_000,
  },
  // Không xuất HTML report theo đúng yêu cầu: in checklist trực tiếp ra terminal
  reporter: [['list']],
  use: {
    channel: 'chrome',
    baseURL: 'http://localhost:5173',
    headless: isHeadless,
    viewport: { width: 1366, height: 860 },
    actionTimeout: 15_000,
    navigationTimeout: 20_000,
    launchOptions: {
      slowMo,
      args: ['--no-sandbox'],
    },
  },
})
