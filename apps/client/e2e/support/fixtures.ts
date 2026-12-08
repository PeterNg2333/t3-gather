import { test as base, expect } from '@playwright/test'
import { captureVerificationViews } from './verification.ts'

const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: [
    async ({ page }, provide, testInfo) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await provide(errors)
      if (process.env.VERIFY_SCREENSHOT_DIR && testInfo.status === 'passed') {
        await captureVerificationViews(page, testInfo.title)
      }
      expect(errors, 'uncaught page errors').toEqual([])
    },
    { auto: true },
  ],
})

export { expect, test }
