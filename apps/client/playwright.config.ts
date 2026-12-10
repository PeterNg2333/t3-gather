import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

const port = Number(process.env.E2E_PORT ?? 5174)

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results/emulator',
  testIgnore: ['**/cloud/**', '**/live/**', '**/budget/**'],
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  failOnFlakyTests: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [
    [process.env.CI ? 'github' : 'list'],
    [
      '@flakiness/playwright',
      {
        disableUpload: true,
        shardBalancing: {
          timingsFile: fileURLToPath(new URL('./e2e/timings.json', import.meta.url)),
        },
      },
    ],
  ],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    actionTimeout: 15_000,
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    env: { T3_E2E: 'true' },
    command: `vite --host 127.0.0.1 --port ${port} --strictPort --bypass-lock`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
})
