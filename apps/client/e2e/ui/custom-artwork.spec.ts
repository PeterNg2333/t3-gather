import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const svg = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect x="8" y="8" width="48" height="48" rx="12" fill="#fc374a"/><circle cx="24" cy="26" r="5" fill="white"/><circle cx="42" cy="26" r="5" fill="white"/></svg>',
)

test('uploaded avatars and scene replacements reach another player and can be restored', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120000)
  const remoteContext = await browser.newContext({ baseURL })
  const remote = await remoteContext.newPage()
  try {
    await signInAs(page, 'alice')
    await signInAs(remote, 'bob')
    await page.getByRole('button', { name: 'People', exact: true }).click()
    await page.getByRole('button', { name: 'Edit profile', exact: true }).click()
    const upload = page.getByLabel('Custom avatar (SVG or PNG)')
    await upload.setInputFiles({
      name: 'unsafe.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      ),
    })
    await expect(page.getByRole('alert')).toBeVisible()
    await upload.setInputFiles({ name: 'avatar.svg', mimeType: 'image/svg+xml', buffer: svg })
    const preview = page.getByRole('img', { name: 'Custom avatar preview' })
    await expect(preview).toHaveAttribute('src', /^data:image\/png;base64,/)
    const normalized = (await preview.getAttribute('src'))!
    await page.getByRole('button', { name: 'Save profile' }).click()
    await remote.getByRole('button', { name: 'People', exact: true }).click()
    await expect(remote.getByRole('img', { name: "Alice's avatar" })).toHaveAttribute(
      'src',
      normalized,
    )
    await page.getByRole('button', { name: 'Edit profile', exact: true }).click()
    await page.getByRole('button', { name: 'Use preset', exact: true }).click()
    await page.getByRole('button', { name: 'Save profile' }).click()
    await expect(remote.getByRole('img', { name: "Alice's avatar" })).toHaveCount(0)
    await page.getByRole('button', { name: 'Close People' }).click()
    await remote.getByRole('button', { name: 'Close People' }).click()

    await page.getByRole('button', { name: 'Scene artwork', exact: true }).click()
    const select = page.getByRole('combobox', { name: 'Object', exact: true })
    await select.selectOption({ index: 1 })
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Shared red artwork')
    await page.getByLabel('SVG or PNG', { exact: true }).setInputFiles({
      name: 'object.png',
      mimeType: 'image/png',
      buffer: Buffer.from(normalized.split(',')[1], 'base64'),
    })
    await page.getByRole('button', { name: 'Save object' }).click()
    await expect(page.getByText('Scene artwork saved.', { exact: true })).toBeVisible()
    await remote.getByRole('button', { name: 'Scene artwork', exact: true }).click()
    await expect(remote.getByText('Shared red artwork', { exact: true })).toBeVisible()
    await expect(remote.getByLabel('Office floor', { exact: true })).toHaveAttribute(
      'data-scene-ready',
      'true',
    )
    await remote.reload()
    await remote.getByRole('button', { name: 'Scene artwork', exact: true }).click()
    await expect(remote.getByText('Shared red artwork', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Restore original', exact: true }).click()
    await expect(remote.getByText('Shared red artwork', { exact: true })).toHaveCount(0)
    await expect(page.getByLabel('Office floor', { exact: true })).toHaveAttribute(
      'data-scene-ready',
      'true',
    )
    await expect(page.getByLabel('Office floor', { exact: true }).locator('canvas')).toHaveCount(1)
    await select.selectOption('')
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Team plant')
    await page.getByRole('combobox', { name: 'Object type' }).selectOption('plant')
    await page.getByRole('button', { name: 'Save object' }).click()
    await expect(remote.getByText('Team plant', { exact: true })).toBeVisible()
    await remote.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(page.getByText('Team plant', { exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Close Scene artwork' }).click()
    await expect(page.getByLabel('Office floor', { exact: true })).toHaveAttribute(
      'data-scene-ready',
      'true',
    )
    await page.screenshot({ path: '../../output/playwright/custom-artwork.png' })
  } finally {
    await remoteContext.close()
  }
})
