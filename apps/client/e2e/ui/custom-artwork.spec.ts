import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { openArtWorkshop } from '#e2e/support/lobby.ts'

const svg = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect x="8" y="8" width="48" height="48" rx="12" fill="#fc374a"/><circle cx="24" cy="26" r="5" fill="white"/><circle cx="42" cy="26" r="5" fill="white"/></svg>',
)
const avatarPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWL6n8bwHwAAAP//t07F4gAAAAZJREFUAwAGPAJnX5i+PwAAAABJRU5ErkJggg==',
  'base64',
)

const applyAppearance = async (page: Page): Promise<void> => {
  const upload = page.getByRole('region', { name: 'Replace appearance', exact: true })
  await upload.getByRole('button', { name: 'Use this image', exact: true }).click()
  await expect(upload.getByRole('button', { name: 'Replacing…', exact: true })).toBeHidden({
    timeout: 45_000,
  })
  await expect(upload.getByRole('alert')).toHaveText([])
  await expect(upload.getByRole('status')).toHaveText('Appearance applied. Preview it in Gallery.')
  await expect(upload.getByRole('status')).toBeVisible()
}

test('uploaded avatars and scene replacements reach another player and can be restored', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180000)
  const remoteContext = await browser.newContext({ baseURL })
  const remote = await remoteContext.newPage()
  try {
    await signInAs(page, 'alice')
    await signInAs(remote, 'bob')
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Profile', exact: true }).click()
    await page.getByRole('button', { name: 'Edit profile', exact: true }).click()
    const upload = page.getByLabel('Choose appearance image', { exact: true })
    await upload.setInputFiles({
      name: 'unsafe.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      ),
    })
    await page.getByRole('button', { name: 'Use this image' }).click()
    await expect(page.getByRole('alert')).toContainText('SVG must contain static shapes')
    await upload.setInputFiles({ name: 'avatar.svg', mimeType: 'image/svg+xml', buffer: svg })
    await applyAppearance(page)
    await upload.setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: avatarPng })
    await applyAppearance(page)
    const normalized = `data:image/png;base64,${avatarPng.toString('base64')}`
    await page.getByRole('button', { name: 'Save profile' }).click()
    await page.getByRole('button', { name: 'Open appearance gallery' }).click()
    const gallery = page.getByRole('dialog', { name: 'Appearance gallery' })
    await expect(gallery.getByRole('button', { name: 'Preview my appearance' })).toBeVisible()
    await gallery.getByRole('button', { name: 'Preview my appearance' }).click()
    await expect(gallery.getByLabel('Appearance details')).toContainText('My image')
    await gallery.getByRole('button', { name: 'Close gallery' }).click()
    await remote.getByRole('button', { name: 'Settings', exact: true }).click()
    await remote.getByRole('button', { name: 'People', exact: true }).click()
    await expect(remote.getByRole('article', { name: 'Alice' })).toBeVisible()
    await expect(remote.getByLabel('Office floor', { exact: true })).toHaveAttribute(
      'data-scene-ready',
      'true',
    )
    await page.getByRole('button', { name: 'Edit profile', exact: true }).click()
    await page.getByRole('combobox', { name: 'Avatar', exact: true }).selectOption('avatar-2')
    await page.getByRole('button', { name: 'Save profile' }).click()
    await page.getByRole('button', { name: 'Edit profile', exact: true }).click()
    await page.getByRole('combobox', { name: 'Appearance type' }).selectOption('actions')
    const actions = page.getByLabel('Choose action sheet', { exact: true })
    await actions.setInputFiles({
      name: 'wrong-pattern.svg',
      mimeType: 'image/svg+xml',
      buffer: svg,
    })
    await page.getByRole('button', { name: 'Use this image' }).click()
    await expect(page.getByRole('alert')).toContainText('256 × 320')
    await actions.setInputFiles({
      name: 'actions.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="320">' +
          Array.from(
            { length: 20 },
            (_, i) =>
              `<rect x="${(i % 4) * 64 + 16}" y="${Math.floor(i / 4) * 64 + 8}" width="32" height="48" rx="8" fill="${i % 2 ? '#66b8a0' : '#78cbb0'}"/>`,
          ).join('') +
          '</svg>',
      ),
    })
    await applyAppearance(page)
    await page.getByRole('button', { name: 'Save profile' }).click()
    await expect(remote.getByRole('img', { name: "Alice's avatar" })).toHaveCount(0)
    await page.getByRole('button', { name: 'Open appearance gallery' }).click()
    const actionGallery = page.getByRole('dialog', { name: 'Appearance gallery' })
    await expect(
      actionGallery.getByRole('button', { name: 'Preview my appearance' }),
    ).toContainText('My action sheet')
    await actionGallery.getByRole('button', { name: 'Use default' }).click()
    await page.getByRole('button', { name: 'Close Profile' }).click()
    await remote.getByRole('button', { name: 'Close People' }).click()

    await openArtWorkshop(page)
    await openArtWorkshop(remote)
    const select = page.getByRole('combobox', { name: 'Object', exact: true })
    await select.selectOption({ index: 1 })
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Shared red artwork')
    await page.getByLabel('Upload furniture', { exact: true }).setInputFiles({
      name: 'object.png',
      mimeType: 'image/png',
      buffer: Buffer.from(normalized.split(',')[1], 'base64'),
    })
    await expect(page.getByRole('img', { name: 'Scene object preview' })).toBeVisible()
    await page.getByRole('button', { name: 'Save object' }).click()
    await expect(page.getByText('Scene artwork saved.', { exact: true })).toBeVisible()
    await expect(remote.getByText('Shared red artwork', { exact: true })).toBeVisible()
    await expect(remote.getByLabel('Office floor', { exact: true })).toHaveAttribute(
      'data-scene-ready',
      'true',
    )
    await remote.reload()
    await expect(remote.getByLabel('Office floor', { exact: true })).toHaveAttribute(
      'data-scene-ready',
      'true',
    )
    await openArtWorkshop(remote)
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
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(page.getByText('Team plant', { exact: true })).toHaveCount(0)
    const library = page.getByRole('region', { name: 'Your asset library', exact: true })
    const remove = library.getByRole('button', { name: 'Delete object', exact: true })
    await remove.click()
    await expect(remove).toHaveCount(0)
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
