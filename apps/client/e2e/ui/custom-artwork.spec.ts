import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { displayNameOf, signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { openArtWorkshop } from '#e2e/support/lobby.ts'

const avatarPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWL6n8bwHwAAAP//t07F4gAAAAZJREFUAwAGPAJnX5i+PwAAAABJRU5ErkJggg==',
  'base64',
)

test('uploaded personal appearances reach another player and can be restored', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180000)
  const remoteContext = await browser.newContext({ baseURL })
  const remote = await remoteContext.newPage()
  const owner = `art-owner-${randomUUID().slice(0, 8)}`
  const visitor = `art-visitor-${randomUUID().slice(0, 8)}`
  try {
    await signInAs(page, owner, { email: `${owner}@team.example.com` })
    await signInAs(remote, visitor, { email: `${visitor}@team.example.com` })
    await page.bringToFront()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Profile', exact: true }).click()
    await page.getByRole('button', { name: 'Edit profile', exact: true }).click()
    await expect(page.getByLabel('Choose appearance image', { exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Open Creator wizard' }).click()
    const wizard = page.getByRole('dialog', { name: 'Creator wizard' })
    await expect(wizard.getByRole('button', { name: 'Add source images' })).toBeEnabled()
    const upload = wizard.getByLabel('Choose source images')
    await upload.setInputFiles({
      name: 'unsafe.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      ),
    })
    await expect(wizard.getByRole('alert')).toContainText('PNG, JPEG, or WebP')
    await upload.setInputFiles(
      fileURLToPath(
        new URL(
          '../../src/plugins/skins/default/assets/appearance-avatar-one-down.png',
          import.meta.url,
        ),
      ),
    )
    await wizard.getByLabel('Name', { exact: true }).fill('Alice Creator appearance')
    const steps = wizard.getByRole('navigation', { name: 'Creator steps' })
    await steps.getByRole('button', { name: 'Actions', exact: true }).click()
    await wizard.getByRole('button', { name: 'Add cell 1 to timeline' }).click()
    await steps.getByRole('button', { name: 'Preview and use' }).click()
    await wizard.getByRole('button', { name: 'Use as my personal appearance' }).click()
    await expect(wizard.getByText('Personal appearance applied.')).toBeVisible({ timeout: 60_000 })
    await wizard.getByRole('button', { name: 'Close wizard' }).click()
    await expect(page.getByRole('form', { name: 'Edit profile', exact: true })).toHaveCount(1)
    await page.getByRole('button', { name: 'Save profile' }).click()
    await expect(page.getByRole('alert')).toHaveText([])
    await page.getByRole('button', { name: 'Open appearance gallery' }).click()
    const gallery = page.getByRole('dialog', { name: 'Appearance gallery' })
    await expect(gallery.getByRole('button', { name: 'Preview my appearance' })).toBeVisible()
    await gallery.getByRole('button', { name: 'Preview my appearance' }).click()
    await expect(gallery.getByLabel('Appearance details')).toContainText('Alice Creator appearance')
    await expect(gallery.getByRole('button', { name: 'Apply my appearance' })).toHaveCount(0)
    await gallery.getByRole('button', { name: 'Close gallery' }).click()
    await remote.bringToFront()
    await remote.getByRole('button', { name: 'Settings', exact: true }).click()
    await remote.getByRole('button', { name: 'People', exact: true }).click()
    await expect(remote.getByRole('article', { name: displayNameOf(owner) })).toBeVisible()
    await expect(remote.getByLabel('Office floor', { exact: true })).toHaveAttribute(
      'data-scene-ready',
      'true',
    )
    await expect(remote.getByRole('img', { name: `${displayNameOf(owner)}'s avatar` })).toHaveCount(
      0,
    )
    await page.bringToFront()
    await page.getByRole('button', { name: 'Open appearance gallery' }).click()
    const actionGallery = page.getByRole('dialog', { name: 'Appearance gallery' })
    await expect(
      actionGallery.getByRole('button', { name: 'Preview my appearance' }),
    ).toContainText('Alice Creator appearance')
    await actionGallery.getByRole('button', { name: /^Use (default|original avatar)$/ }).click()
    await expect(actionGallery).not.toBeVisible()
    await page.getByRole('button', { name: 'Close Profile' }).click()
    await remote.getByRole('button', { name: 'Close People' }).click()
  } finally {
    await remoteContext.close()
  }
})

test('uploaded scene artwork reaches another player and can be restored', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180000)
  const remoteContext = await browser.newContext({ baseURL })
  const remote = await remoteContext.newPage()
  const owner = `art-owner-${randomUUID().slice(0, 8)}`
  const visitor = `art-visitor-${randomUUID().slice(0, 8)}`
  const assetName = `scene-artwork-${randomUUID()}`
  const artworkName = `Shared red artwork ${randomUUID()}`
  const plantName = `Team plant ${randomUUID()}`
  try {
    await signInAs(page, owner, { email: `${owner}@team.example.com` })
    await signInAs(remote, visitor, { email: `${visitor}@team.example.com` })
    await openArtWorkshop(page)
    await openArtWorkshop(remote)
    await page.bringToFront()
    const library = page.getByRole('region', { name: 'Your asset library', exact: true })
    await expect(page.getByLabel('Upload furniture', { exact: true })).toBeEnabled()
    const existingAssets = await library.getByRole('listitem').allTextContents()
    const select = page.getByRole('combobox', { name: 'Object', exact: true })
    await select.selectOption({ index: 1 })
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill(artworkName)
    await page.getByLabel('Upload furniture', { exact: true }).setInputFiles({
      name: `${assetName}.png`,
      mimeType: 'image/png',
      buffer: avatarPng,
    })
    await expect(page.getByRole('img', { name: 'Scene object preview' })).toBeVisible()
    await page.getByRole('button', { name: 'Save object' }).click()
    await expect(page.getByText('Scene artwork saved.', { exact: true })).toBeVisible()
    await expect(remote.getByText(artworkName, { exact: true })).toBeVisible()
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
    await expect(remote.getByText(artworkName, { exact: true })).toBeVisible()
    await page.bringToFront()
    await page
      .getByText(artworkName, { exact: true })
      .locator('..')
      .getByRole('button', { name: 'Restore original', exact: true })
      .click()
    await expect(remote.getByText(artworkName, { exact: true })).toHaveCount(0, { timeout: 30_000 })
    await expect(page.getByLabel('Office floor', { exact: true })).toHaveAttribute(
      'data-scene-ready',
      'true',
    )
    await expect(page.getByLabel('Office floor', { exact: true }).locator('canvas')).toHaveCount(1)
    await select.selectOption('')
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill(plantName)
    await page.getByRole('combobox', { name: 'Object type' }).selectOption('plant')
    await page.getByRole('button', { name: 'Save object' }).click()
    await expect(remote.getByText(plantName, { exact: true })).toBeVisible()
    await page
      .getByText(plantName, { exact: true })
      .locator('..')
      .getByRole('button', { name: 'Remove', exact: true })
      .click()
    await expect(page.getByText(plantName, { exact: true })).toHaveCount(0)
    const remove = library.getByRole('button', { name: `Delete ${assetName}`, exact: true })
    await remove.click()
    await expect(remove).toHaveCount(0)
    expect(await library.getByRole('listitem').allTextContents()).toEqual(existingAssets)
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
