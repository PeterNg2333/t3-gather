import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const openPanel = async (page: Page, label: 'People' | 'Profile'): Promise<void> => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: label, exact: true }).click()
}

test('personal status persists, reaches teammates and can be cleared without changing online state', async ({
  page,
  browser,
  baseURL,
}) => {
  const observerContext = await browser.newContext({ baseURL })
  const observer = await observerContext.newPage()
  try {
    await signInAs(page, 'alice')
    await signInAs(observer, 'bob')
    await openPanel(observer, 'People')
    await openPanel(page, 'Profile')
    await page.getByRole('button', { name: 'Edit profile', exact: true }).click()
    const status = page.getByRole('textbox', { name: 'Personal status', exact: true })
    await expect(status).toHaveAttribute('maxlength', '80')
    await status.fill('  Planting in my garden  ')
    await page.getByRole('button', { name: 'Save profile', exact: true }).click()
    const remoteStatus = observer.getByLabel("Alice's personal status", { exact: true })
    await expect(remoteStatus).toHaveText('Planting in my garden')
    const remoteRow = observer.getByRole('article', { name: 'Alice', exact: true })
    await expect(remoteRow.getByRole('img', { name: 'In the office', exact: true })).toBeVisible()
    await observer.setViewportSize({ width: 320, height: 480 })
    await expect(remoteStatus).toHaveAttribute('title', 'Planting in my garden')
    const compactRow = await remoteRow.boundingBox()
    expect(compactRow).not.toBeNull()
    expect(compactRow!.height).toBeLessThanOrEqual(52)
    expect(await remoteRow.evaluate((row) => row.scrollWidth <= row.clientWidth)).toBe(true)

    await page.reload()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await expect(page.getByLabel('Your personal status', { exact: true })).toHaveText(
      'Planting in my garden',
    )
    await page.getByRole('button', { name: 'Profile', exact: true }).click()
    await page.getByRole('button', { name: 'Edit profile', exact: true }).click()
    await expect(status).toHaveValue('Planting in my garden')
    await status.fill('   ')
    await page.getByRole('button', { name: 'Save profile', exact: true }).click()
    await expect(remoteStatus).toHaveCount(0, { timeout: 30_000 })
    await expect(remoteRow.getByRole('img', { name: 'In the office', exact: true })).toBeVisible()
    await page.reload()
    await openPanel(page, 'Profile')
    await page.getByRole('button', { name: 'Edit profile', exact: true }).click()
    await expect(status).toHaveValue('')
  } finally {
    await observerContext.close()
  }
})
