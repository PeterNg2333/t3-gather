import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e/cloud',
  outputDir: 'test-results/cloud',
  globalSetup: './e2e/cloud/setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: process.env.E2E_CLOUD_URL ?? 'https://t3-gather-daddc576.web.app',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'cloud-chromium', use: { ...devices['Desktop Chrome'] } }],
})
