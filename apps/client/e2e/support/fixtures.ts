import { test as base, expect } from '@playwright/test'
import { captureVerificationViews } from './verification.ts'

const test = base.extend<{ pageErrors: string[] }, { warmBrowser: void }>({
  warmBrowser: [
    async ({ browser }, provide, workerInfo) => {
      const context = await browser.newContext({ baseURL: workerInfo.project.use.baseURL })
      const page = await context.newPage()
      await page.goto('/')
      await page.getByRole('button', { name: 'Sign in with Google' }).waitFor()
      await context.close()
      await provide()
    },
    { scope: 'worker', auto: true, timeout: 120_000 },
  ],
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
