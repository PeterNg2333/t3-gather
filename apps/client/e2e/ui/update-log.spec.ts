import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { UPDATE_LOG } from '#client/plugins/auto-update/update-log.catalog.ts'

test('feature and fix notes appear once per account and version and remain available in Settings', async ({
  page,
  browser,
  baseURL,
}) => {
  if (!process.env.FIRESTORE_EMULATOR_HOST || process.env.GCLOUD_PROJECT !== 'demo-t3-gather')
    throw new Error('Update log checks require the local demo emulator.')
  const account = `updates-${crypto.randomUUID().slice(0, 8)}`
  const options = { readUpdates: false, email: `${account}@team.example.com` }
  await signInAs(page, account, options)
  await page.getByRole('main', { name: 'Office', exact: true }).waitFor()
  const log = page.getByRole('dialog', { name: 'Update log', exact: true })
  await expect(log).toBeVisible()
  await expect(log.getByText('Feature', { exact: true }).first()).toBeVisible()
  await expect(log.getByText('Fix', { exact: true }).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(log).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeVisible()
  await expect(log).toHaveCount(0)
  const secondContext = await browser.newContext({ baseURL })
  const second = await secondContext.newPage()
  try {
    await signInAs(second, account, options)
    const secondLog = second.getByRole('dialog', { name: 'Update log', exact: true })
    await expect
      .poll(() =>
        second.evaluate(
          (releaseId) =>
            Object.keys(localStorage).some(
              (key) =>
                key.startsWith('gather:update-log:') &&
                JSON.parse(localStorage.getItem(key)!).releaseId === releaseId,
            ),
          UPDATE_LOG[0].id,
        ),
      )
      .toBe(true)
    await expect(secondLog).toHaveCount(0)
    await second.reload()
    await expect(second.getByRole('button', { name: 'Settings', exact: true })).toBeVisible()
    await expect(secondLog).toHaveCount(0)
  } finally {
    await secondContext.close()
  }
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
