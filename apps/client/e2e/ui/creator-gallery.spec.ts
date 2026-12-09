import { fileURLToPath } from 'node:url'
import type { Locator, Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

type Action = 'idle' | 'walk'
type Facing = 'down' | 'right' | 'up'

const sheets = {
  down: 'appearance-avatar-one-down.png',
  right: 'appearance-avatar-one-right.png',
  up: 'appearance-avatar-one-up.png',
} as const
const sourcePaths = Object.values(sheets).map((name) =>
  fileURLToPath(new URL(`../../src/plugins/skins/default/assets/${name}`, import.meta.url)),
)

const openProfile = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
}

const selectDirection = async (wizard: Locator, facing: Facing | 'left'): Promise<void> => {
  await wizard
    .getByRole('group', { name: 'Direction' })
    .getByRole('button', { name: new RegExp(`^${facing} direction`) })
    .click()
}

const assignClip = async (wizard: Locator, action: Action, facing: Facing): Promise<void> => {
  await wizard.getByRole('combobox', { name: 'Action', exact: true }).selectOption(action)
  await selectDirection(wizard, facing)
  await wizard.getByRole('button', { name: sheets[facing], exact: true }).click()
  for (let cell = 1; cell <= 3; cell += 1) {
    await wizard.getByRole('button', { name: `Add cell ${cell} to timeline` }).click()
  }
  await wizard.getByRole('button', { name: 'Add cell 1 to timeline' }).click()
  await expect(
    wizard.getByRole('group', { name: 'Direction' }).getByRole('button', {
      name: `${facing} direction, assigned`,
    }),
  ).toBeVisible()
}

const assignRequiredClips = async (wizard: Locator): Promise<void> => {
  for (const action of ['idle', 'walk'] as const) {
    for (const facing of ['down', 'right', 'up'] as const) {
      await assignClip(wizard, action, facing)
    }
    await selectDirection(wizard, 'left')
    await wizard.getByRole('button', { name: 'Mirror right frames' }).click()
    await expect(
      wizard.getByRole('group', { name: 'Direction' }).getByRole('button', {
        name: 'left direction, assigned',
      }),
    ).toBeVisible()
  }
}

const openGallery = async (page: Page): Promise<Locator> => {
  await page.getByRole('button', { name: 'Open appearance gallery' }).click()
  const gallery = page.getByRole('dialog', { name: 'Appearance gallery' })
  await expect(gallery).toBeVisible()
  await expect(gallery.getByRole('button', { name: 'Preview my appearance' })).toBeVisible()
  await gallery.getByRole('button', { name: 'Preview my appearance' }).click()
  await expect(gallery.getByLabel('Appearance details')).toContainText('e2e-dave-avatar · v1')
  await expect
    .poll(() =>
      gallery.getByLabel('idle facing down preview').evaluate((element) => {
        if (!(element instanceof HTMLCanvasElement)) return false
        const context = element.getContext('2d')
        return (
          context
            ?.getImageData(0, 0, element.width, element.height)
            .data.some((value, index) => index % 4 === 3 && value > 0) ?? false
        )
      }),
    )
    .toBe(true)
  return gallery
}

test('Creator upload publishes a personal appearance to Gallery and survives reload', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await signInAs(page, 'dave')
  await openProfile(page)
  await page.getByRole('button', { name: 'Open Creator wizard' }).click()
  const wizard = page.getByRole('dialog', { name: 'Creator wizard' })
  await expect(wizard).toBeVisible()
  await wizard.getByLabel('Name', { exact: true }).fill('Dave browser appearance')
  await wizard.getByLabel('Package ID', { exact: true }).fill('e2e-dave-avatar')
  await wizard.getByLabel('Version', { exact: true }).fill('v1')
  await wizard.getByLabel('Choose source images').setInputFiles(sourcePaths)
  for (const name of Object.values(sheets)) {
    await wizard.getByRole('button', { name, exact: true }).click()
    const grid = wizard.getByRole('region', { name: 'Grid settings' })
    await grid.getByLabel('Columns').fill('3')
    await wizard.getByRole('button', { name: 'Apply grid' }).click()
    await expect(grid.getByLabel('Columns')).toHaveValue('3')
    await expect(wizard.getByRole('button', { name: 'Add cell 4 to timeline' })).toHaveCount(0)
  }

  const steps = wizard.getByRole('navigation', { name: 'Creator steps' })
  await steps.getByRole('button', { name: 'Check and export' }).click()
  await expect(wizard.getByText('Fix before export')).toBeVisible()
  await expect(wizard.getByRole('button', { name: 'Check package' })).toBeDisabled()
  await expect(wizard.getByRole('button', { name: 'Use as my personal appearance' })).toHaveCount(0)

  await steps.getByRole('button', { name: 'Assign' }).click()
  await assignRequiredClips(wizard)
  await wizard.getByRole('button', { name: 'Save draft' }).click()
  await expect(wizard.getByText('Draft saved on this device.')).toBeVisible()
  await steps.getByRole('button', { name: 'Check and export' }).click()
  await expect(wizard.getByText('Fix before export')).toHaveCount(0)
  await wizard.getByRole('button', { name: 'Check package' }).click()
  await expect(wizard.getByRole('button', { name: 'Download ZIP' })).toBeVisible({
    timeout: 60_000,
  })
  await wizard.getByRole('button', { name: 'Use as my personal appearance' }).click()
  await expect(wizard.getByText('Personal appearance applied.')).toBeVisible({
    timeout: 60_000,
  })
  await wizard.getByRole('button', { name: 'Close wizard' }).click()
  await expect(wizard).not.toBeVisible()

  let gallery = await openGallery(page)
  const thumbnail = gallery.getByRole('button', { name: 'Preview my appearance' }).locator('img')
  await expect(thumbnail).toHaveAttribute('src', /^blob:/, { timeout: 30_000 })
  await expect
    .poll(() =>
      thumbnail.evaluate((image) => (image instanceof HTMLImageElement ? image.naturalWidth : 0)),
    )
    .toBeGreaterThan(0)
  await expect(gallery.getByRole('button', { name: 'Apply my appearance' })).toHaveCount(0)
  await gallery.getByRole('button', { name: /^Use (default|original avatar)$/ }).click()
  await expect(gallery).not.toBeVisible()

  await page.reload()
  await page.setViewportSize({ width: 640, height: 480 })
  await openProfile(page)
  gallery = await openGallery(page)
  await expect(gallery.getByRole('button', { name: 'Apply my appearance' })).toBeInViewport()
  await gallery.getByRole('button', { name: 'Apply my appearance' }).click()
  await expect(gallery).not.toBeVisible()
  gallery = await openGallery(page)
  await expect(gallery.getByRole('button', { name: 'Apply my appearance' })).toHaveCount(0)
  await gallery.getByRole('button', { name: /^Use (default|original avatar)$/ }).click()
  await openGallery(page)
})
