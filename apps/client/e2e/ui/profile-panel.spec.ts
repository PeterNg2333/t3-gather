import { randomUUID } from 'node:crypto'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { captureVerificationViews } from '#e2e/support/verification.ts'

test('Profile owns personal settings and appearance tools while People lists teammates', async ({
  page,
}) => {
  await signInAs(page, 'alice')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'People', exact: true }).click()
  const people = page.getByRole('dialog', { name: 'People', exact: true })
  await expect(people.getByRole('article', { name: 'Alice', exact: true })).toContainText(
    'Alice (you)',
  )
  await expect(people.getByRole('button', { name: 'Edit profile' })).toHaveCount(0)
  await expect(people.getByRole('button', { name: 'Open Creator wizard' })).toHaveCount(0)
  await expect(people.getByRole('button', { name: 'Open appearance gallery' })).toHaveCount(0)
  await people.getByRole('button', { name: 'Close People' }).click()

  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
  const profile = page.getByRole('dialog', { name: 'Profile', exact: true })
  const creatorButton = profile.getByRole('button', { name: 'Open Creator wizard' })
  const galleryButton = profile.getByRole('button', { name: 'Open appearance gallery' })
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 900, height: 500 },
    { width: 640, height: 480 },
    { width: 390, height: 320 },
  ]) {
    await page.setViewportSize(viewport)
    await creatorButton.scrollIntoViewIfNeeded()
    await expect(creatorButton).toBeInViewport()
    await galleryButton.scrollIntoViewIfNeeded()
    await expect(galleryButton).toBeInViewport()
    await creatorButton.click()
    const wizard = page.getByRole('dialog', { name: 'Creator wizard' })
    await expect(wizard).toBeVisible()
    const closeWizard = wizard.getByRole('button', { name: 'Close wizard' })
    await expect(closeWizard).toBeInViewport()
    await closeWizard.click()
    await expect(creatorButton).toBeFocused()
    await galleryButton.click()
    const gallery = page.getByRole('dialog', { name: 'Appearance gallery' })
    await expect(gallery).toBeVisible()
    await gallery.getByRole('button', { name: 'Close gallery' }).click()
    await expect(galleryButton).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.screenshot({ path: '../../output/playwright/profile-compact.png' })
})

test('character size starts at 1.5 tiles, stops at 2 tiles and survives reload', async ({
  page,
}) => {
  const account = `size-${randomUUID().slice(0, 8)}`
  await signInAs(page, account, { email: `${account}@team.example.com` })
  const openProfile = async () => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Profile', exact: true }).click()
  }
  const size = page.getByRole('slider', { name: 'Character size' })
  const change = async (key: string, tiles: string) => {
    await size.press(key)
    await expect(size).toHaveAttribute('aria-busy', 'false')
    await expect(size).toHaveValue(tiles)
  }

  await openProfile()
  await expect(size).toHaveValue('1.5')
  await expect(size).toHaveAttribute('aria-valuetext', '1.5 tiles')
  await change('ArrowRight', '1.6')
  await change('Home', '0.5')
  await change('ArrowLeft', '0.5')
  await change('End', '2')
  await change('ArrowRight', '2')
  await captureVerificationViews(page, 'Profile character size')

  await page.reload()
  await openProfile()
  await expect(size).toHaveValue('2')
  for (const viewport of [
    { width: 640, height: 480 },
    { width: 390, height: 320 },
  ]) {
    await page.setViewportSize(viewport)
    await size.scrollIntoViewIfNeeded()
    await expect(size).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})

test('keeps one Profile editor when an edit finishes behind Gallery', async ({ page }) => {
  await signInAs(page, 'alice')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
  await page.getByRole('button', { name: 'Edit profile', exact: true }).click()
  await page.getByRole('button', { name: 'Open appearance gallery' }).click()
  const gallery = page.getByRole('dialog', { name: 'Appearance gallery' })
  await expect(gallery).toBeVisible()
  await page
    .getByRole('button', { name: 'Cancel', exact: true, includeHidden: true })
    .dispatchEvent('click')
  await gallery.getByRole('button', { name: 'Close gallery' }).click()
  await page.getByRole('button', { name: 'Edit profile', exact: true }).click()
  await expect(page.getByRole('form', { name: 'Edit profile', exact: true })).toHaveCount(1)
  await expect(page.getByRole('combobox', { name: 'Avatar', exact: true })).toHaveCount(1)
})
