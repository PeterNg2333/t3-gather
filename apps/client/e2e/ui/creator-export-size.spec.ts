import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { captureVerificationViews } from '#e2e/support/verification.ts'

test('large Creator images keep their source while exports fit 256 KiB and show a warning', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000)
  await signInAs(page, 'dave')
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 640
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is unavailable')
    const pixels = context.createImageData(640, 640)
    let seed = 1729
    for (let index = 0; index < pixels.data.length; index += 4) {
      seed = Math.imul(seed, 1664525) + 1013904223
      pixels.data[index] = seed >>> 24
      pixels.data[index + 1] = seed >>> 16
      pixels.data[index + 2] = seed >>> 8
      pixels.data[index + 3] = 255
    }
    context.putImageData(pixels, 0, 0)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  const original = Buffer.from(encoded, 'base64')
  expect(original.byteLength).toBeGreaterThan(256 * 1024)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
  await page.getByRole('button', { name: 'Open Creator wizard' }).click()
  const wizard = page.getByRole('dialog', { name: 'Creator wizard' })
  await expect(wizard.getByRole('button', { name: 'Add source images' })).toBeEnabled()
  await wizard.getByLabel('Choose source images').setInputFiles({
    name: 'large-original.png',
    mimeType: 'image/png',
    buffer: original,
  })
  await expect(
    wizard.getByRole('status').filter({ hasText: 'losslessly compressed first' }),
  ).toBeVisible()
  const grid = wizard.getByRole('region', { name: 'Grid settings' })
  await grid.getByLabel('Columns').fill('1')
  await grid.getByLabel('Rows').fill('1')
  const applyGrid = wizard.getByRole('button', { name: 'Apply grid' })
  if (await applyGrid.isEnabled()) await applyGrid.click()
  const steps = wizard.getByRole('navigation', { name: 'Creator steps' })
  await steps.getByRole('button', { name: 'Actions', exact: true }).click()
  await wizard.getByRole('button', { name: 'Add cell 1 to timeline' }).click()
  await steps.getByRole('button', { name: 'Preview and use' }).click()
  await expect(wizard.getByRole('note')).toContainText('Saving a third replaces the oldest')
  await wizard.getByText('Export ZIP / official Gallery', { exact: true }).click()
  await wizard.getByRole('button', { name: 'Check package' }).click()
  await expect(wizard.getByRole('button', { name: 'Download ZIP' })).toBeVisible({
    timeout: 90_000,
  })
  const warning = wizard
    .getByRole('status')
    .filter({ hasText: 'Warning: Export frames were resized from 640 × 640' })
  await expect(warning).toContainText('Original images were kept')
  await expect(wizard.getByLabel('Export frame size')).toBeVisible()
  await captureVerificationViews(page, 'Creator resized export warning')
  await page.screenshot({ path: testInfo.outputPath('creator-export-warning-desktop.png') })
  await page.setViewportSize({ width: 640, height: 480 })
  await expect(
    wizard.getByRole('button', { name: 'Use as my personal appearance' }),
  ).toBeInViewport()
  await page.screenshot({ path: testInfo.outputPath('creator-export-warning-compact.png') })
  await wizard.getByRole('button', { name: 'Use as my personal appearance' }).click()
  await expect(wizard.getByText('Personal appearance applied.')).toBeVisible({ timeout: 60_000 })
  await expect(warning).toContainText('Original images were kept')
  await wizard.getByRole('button', { name: 'Close wizard' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
  await page.getByRole('button', { name: 'Open Creator wizard' }).click()
  await wizard.getByRole('button', { name: 'Resume', exact: true }).click()
  await steps.getByRole('button', { name: 'Images', exact: true }).click()
  await expect(
    wizard.getByRole('button', { name: 'large-original.png', exact: true }),
  ).toBeVisible()
  await wizard.getByRole('button', { name: 'large-original.png', exact: true }).click()
  await expect
    .poll(() =>
      wizard
        .getByRole('img', { name: 'Source sheet with selectable cells' })
        .evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight]),
    )
    .toEqual([640, 640])
})
