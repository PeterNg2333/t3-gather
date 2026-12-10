import { defineConfig } from '@playwright/test'
import base from './playwright.config.ts'

const server = base.webServer
if (!server || Array.isArray(server)) throw new Error('Expected one E2E web server')

export default defineConfig({
  ...base,
  testDir: 'e2e/budget',
  testMatch: '**/*.budget.ts',
  testIgnore: [],
  outputDir: 'test-results/budget',
  retries: 0,
  failOnFlakyTests: false,
  timeout: 300_000,
  webServer: { ...server, env: { ...server.env, T3_BUDGET: 'true' } },
})
