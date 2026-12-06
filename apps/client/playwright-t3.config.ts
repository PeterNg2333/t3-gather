import { defineConfig } from '@playwright/test'
import config from './playwright.config.ts'

export default defineConfig({
  ...config,
  testDir: 'e2e/live',
  outputDir: 'test-results/t3',
  testIgnore: [],
  timeout: 120_000,
})
