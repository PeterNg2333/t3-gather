import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('unread feature and fix notes open on entry until acknowledged and remain available in Settings', async ({
  page,
}) => {
  await signInAs(page, 'alice', { readUpdates: false })
  const log = page.getByRole('dialog', { name: 'Update log', exact: true })
  await expect(log).toBeVisible()
  await expect(log.getByText('Feature', { exact: true }).first()).toBeVisible()
  await expect(log.getByText('Fix', { exact: true }).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(log).toHaveCount(0)
  await page.reload()
  await expect(log).toBeVisible()
  await log.getByRole('button', { name: 'Mark as read', exact: true }).click()
  await expect(log).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeVisible()
  await expect(log).toHaveCount(0)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Update log', exact: true }).click()
  await expect(log).toBeVisible()
  await expect(log.getByRole('region', { name: 'Feature and fix notes' })).toBeVisible()
  await log.getByRole('button', { name: 'Close Update log', exact: true }).click()
  await expect(log).toHaveCount(0)
})
