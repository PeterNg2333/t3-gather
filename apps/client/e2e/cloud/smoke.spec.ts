import { expect, test } from '@playwright/test'
import { readSavedSession, savedSessions } from './sessions.ts'

if (savedSessions().length === 0) {
  test('a real Google session is required for cloud verification', () => {
    throw new Error('Run corepack pnpm e2e:cloud:login <account-name> before the cloud check.')
  })
}

for (const name of savedSessions()) {
  test(`saved Google account ${name} reaches the cloud office and survives reload`, async ({
    browser,
    baseURL,
  }) => {
    const storageState = readSavedSession(name, baseURL!)
    const context = await browser.newContext({ storageState })
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    try {
      await page.goto(baseURL!)
      const profile = page.getByRole('region', { name: 'Your profile' })
      await expect(profile).toBeVisible()
      if (process.env.E2E_RELEASE_SHA) {
        const release = await page.evaluate(async () =>
          (await fetch('/version.json', { cache: 'no-store' })).json(),
        )
        expect(release.commit).toBe(process.env.E2E_RELEASE_SHA)
      }
      await expect(page.getByText('Emulator mode')).toHaveCount(0)
      await expect(page.getByRole('main', { name: 'Office' }).locator('canvas')).toHaveCount(1)
      await page.getByRole('button', { name: 'People', exact: true }).click()
      await expect(page.getByRole('dialog', { name: 'People', exact: true })).toBeVisible()
      await page.reload()
      await expect(profile).toBeVisible()
      await expect(page.getByRole('main', { name: 'Office' }).locator('canvas')).toHaveCount(1)
      expect(errors).toEqual([])
    } finally {
      await context.close()
    }
  })
}
